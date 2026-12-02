begin;

create table public.users (
  id uuid primary key references auth.users(id),
  balance bigint not null default 0 check (balance between 0 and 2147483647),
  last_updated_at timestamptz not null default now()
);

create table public.cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id),
  kind text not null check (kind in ('physical','virtual')),
  active boolean not null default true,
  last_tx_nonce bigint not null default 0 check (last_tx_nonce >= 0),
  card_last_synced_at timestamptz
);

create table public.payment_terminals (
  id uuid primary key default gen_random_uuid(),
  public_key text not null,
  active boolean not null default true
);

-- Funds are removed from the available online balance when a reserve is issued.
create table public.offline_reserves (
  id uuid primary key default gen_random_uuid(),
  card_id uuid not null references public.cards(id),
  terminal_id uuid not null references public.payment_terminals(id),
  remaining bigint not null check (remaining between 0 and 2147483647),
  last_tx_nonce bigint not null default 0 check (last_tx_nonce >= 0),
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  closed_at timestamptz
);
create unique index offline_reserve_active_card on public.offline_reserves(card_id) where closed_at is null;

create table public.transactions (
  id uuid primary key,
  user_id uuid not null references public.users(id),
  card_id uuid not null references public.cards(id),
  terminal_id uuid not null references public.payment_terminals(id),
  reserve_id uuid references public.offline_reserves(id),
  amount bigint not null check (amount between 1 and 2147483647),
  nonce bigint not null check (nonce > 0),
  occurred_at timestamptz not null,
  signature text not null,
  sync_status text not null check (sync_status in ('PENDING_SYNC','VALIDATED','CONFLICT_REJECTED')),
  reason text,
  balance_after bigint,
  reserve_remaining bigint,
  last_updated_at timestamptz not null default now()
);
create unique index offline_accepted_nonce on public.transactions(reserve_id,nonce)
  where reserve_id is not null and sync_status='VALIDATED';
create index sire_transaction_owner on public.transactions(user_id,last_updated_at desc);

create table public.offline_sync_logs (
  id bigint generated always as identity primary key,
  transaction_id uuid not null references public.transactions(id),
  sync_status text not null check (sync_status in ('VALIDATED','CONFLICT_REJECTED')),
  reason text,
  recorded_at timestamptz not null default now()
);

alter table public.users enable row level security;
alter table public.cards enable row level security;
alter table public.transactions enable row level security;
alter table public.offline_sync_logs enable row level security;
alter table public.offline_reserves enable row level security;
alter table public.payment_terminals enable row level security;
revoke all on public.users,public.cards,public.transactions,public.offline_reserves,
  public.payment_terminals,public.offline_sync_logs from anon,authenticated;
grant select on public.users,public.cards,public.transactions to authenticated;
grant select on public.payment_terminals to service_role;
grant select, insert, update on public.users,public.cards,public.payment_terminals to service_role;
create policy payment_owner on public.users for select to authenticated using (id=(select auth.uid()));
create policy payment_card_owner on public.cards for select to authenticated using (user_id=(select auth.uid()));
create policy payment_transaction_owner on public.transactions for select to authenticated using (user_id=(select auth.uid()));

create function public.reserve_offline_balance(p_card uuid,p_terminal uuid,p_amount bigint,p_expires_at timestamptz)
returns public.offline_reserves language plpgsql security definer set search_path='' as $$
declare c public.cards; reserve public.offline_reserves;
begin
  if p_amount is null or p_amount not between 1 and 2147483647 or p_expires_at is null
    or p_expires_at<=now() or p_expires_at>now()+interval '24 hours' then
    raise exception 'Reserva inválida';
  end if;
  select * into strict c from public.cards where id=p_card for update;
  if not c.active or not exists(select 1 from public.payment_terminals where id=p_terminal and active) then
    raise exception 'Medio o terminal inactivo';
  end if;
  update public.users set balance=balance-p_amount,last_updated_at=clock_timestamp()
    where id=c.user_id and balance>=p_amount;
  if not found then raise exception 'Saldo insuficiente'; end if;
  insert into public.offline_reserves(card_id,terminal_id,remaining,expires_at)
    values(p_card,p_terminal,p_amount,p_expires_at) returning * into reserve;
  return reserve;
end;
$$;

-- The Edge gateway verifies the terminal signature before invoking this RPC.
create function public.process_and_sync_transaction(
  p_id uuid,p_card uuid,p_terminal uuid,p_reserve uuid,p_amount bigint,
  p_nonce bigint,p_occurred_at timestamptz,p_signature text,p_expected_wallet_at timestamptz default null
) returns jsonb language plpgsql security definer set search_path='' as $$
declare
  c public.cards; u public.users; r public.offline_reserves; previous public.transactions;
  effective_status text := 'VALIDATED'; failure text; event_time timestamptz := clock_timestamp();
begin
  if p_id is null or p_card is null or p_terminal is null or p_amount is null
    or p_amount not between 1 and 2147483647 or p_nonce is null or p_nonce<1
    or p_occurred_at is null or not isfinite(p_occurred_at)
    or p_signature is null or p_signature !~ '^[0-9a-f]{128}$' then
    raise exception 'Transacción inválida';
  end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(p_id::text,0));
  select * into previous from public.transactions where id=p_id;
  if found then
    if row(previous.card_id,previous.terminal_id,previous.reserve_id,previous.amount,previous.nonce,previous.occurred_at,previous.signature)
        is distinct from row(p_card,p_terminal,p_reserve,p_amount,p_nonce,p_occurred_at,p_signature) then
      return jsonb_build_object('id',p_id,'sync_status','CONFLICT_REJECTED','reason','ID_REUSED');
    end if;
    return to_jsonb(previous);
  end if;
  select * into strict c from public.cards where id=p_card for update;
  select * into strict u from public.users where id=c.user_id for update;
  if not c.active or not exists(select 1 from public.payment_terminals where id=p_terminal and active) then
    failure := 'INACTIVE_CARD_OR_TERMINAL';
  elsif p_occurred_at>event_time+interval '5 minutes' then
    failure := 'INVALID_CLOCK';
  elsif p_reserve is null then
    if exists(select 1 from public.offline_reserves where card_id=c.id and closed_at is null) then
      failure := 'OFFLINE_RESERVE_OPEN';
    elsif p_expected_wallet_at is distinct from u.last_updated_at then
      return jsonb_build_object('id',p_id,'sync_status','PENDING_SYNC','reason','REFRESH_WALLET',
        'balance_after',u.balance,'last_updated_at',u.last_updated_at,'last_tx_nonce',c.last_tx_nonce);
    elsif p_nonce<>c.last_tx_nonce+1 then failure := 'STALE_NONCE';
    elsif u.balance<p_amount then failure := 'INSUFFICIENT_BALANCE';
    else
      update public.users set balance=balance-p_amount,last_updated_at=event_time where id=u.id returning * into u;
      update public.cards set last_tx_nonce=p_nonce,card_last_synced_at=event_time where id=c.id;
    end if;
  else
    select * into r from public.offline_reserves where id=p_reserve for update;
    if not found then
      return jsonb_build_object('id',p_id,'sync_status','CONFLICT_REJECTED','reason','RESERVE_UNKNOWN');
    elsif r.card_id<>c.id or r.terminal_id<>p_terminal or r.closed_at is not null
      or p_occurred_at<r.issued_at or p_occurred_at>r.expires_at then
      failure := 'INVALID_RESERVE';
    elsif p_nonce>r.last_tx_nonce+1 then
      return jsonb_build_object('id',p_id,'sync_status','PENDING_SYNC','reason','MISSING_PREDECESSOR');
    elsif p_nonce<=r.last_tx_nonce then failure := 'DUPLICATE_NONCE';
    elsif r.remaining<p_amount then failure := 'INSUFFICIENT_RESERVE';
    else
      update public.offline_reserves set remaining=remaining-p_amount,last_tx_nonce=p_nonce where id=r.id returning * into r;
      update public.cards set card_last_synced_at=event_time where id=c.id;
    end if;
  end if;
  if failure is not null then effective_status := 'CONFLICT_REJECTED'; end if;
  if p_reserve is not null and not exists(select 1 from public.offline_reserves where id=p_reserve and card_id=c.id) then
    return jsonb_build_object('id',p_id,'sync_status','CONFLICT_REJECTED','reason','INVALID_RESERVE');
  end if;
  insert into public.transactions(id,user_id,card_id,terminal_id,reserve_id,amount,nonce,occurred_at,signature,sync_status,reason,balance_after,reserve_remaining,last_updated_at)
    values(p_id,u.id,c.id,p_terminal,p_reserve,p_amount,p_nonce,p_occurred_at,p_signature,effective_status,failure,u.balance,r.remaining,event_time)
    returning * into previous;
  insert into public.offline_sync_logs(transaction_id,sync_status,reason) values(p_id,effective_status,failure);
  return to_jsonb(previous);
end;
$$;

revoke all on function public.reserve_offline_balance(uuid,uuid,bigint,timestamptz) from public,anon,authenticated;
revoke all on function public.process_and_sync_transaction(uuid,uuid,uuid,uuid,bigint,bigint,timestamptz,text,timestamptz) from public,anon,authenticated;
grant execute on function public.reserve_offline_balance(uuid,uuid,bigint,timestamptz) to service_role;
grant execute on function public.process_and_sync_transaction(uuid,uuid,uuid,uuid,bigint,bigint,timestamptz,text,timestamptz) to service_role;

-- Only invoke after the terminal has durably retired this reserve and uploaded
-- every signed debit. Expiry alone is not proof that its queue is empty.
create function public.close_offline_reserve(p_reserve uuid,p_terminal uuid,p_final_nonce bigint)
returns bigint language plpgsql security definer set search_path='' as $$
declare r public.offline_reserves; owner uuid;
begin
  select user_id into strict owner from public.cards where id=(
    select card_id from public.offline_reserves where id=p_reserve
  ) for update;
  perform 1 from public.users where id=owner for update;
  select * into strict r from public.offline_reserves where id=p_reserve for update;
  if r.terminal_id is distinct from p_terminal or r.last_tx_nonce is distinct from p_final_nonce then
    raise exception 'Reserva o secuencia final incorrecta';
  end if;
  if r.closed_at is not null then return 0; end if;
  update public.users set balance=balance+r.remaining,last_updated_at=clock_timestamp() where id=owner;
  update public.offline_reserves set closed_at=clock_timestamp(),remaining=0 where id=r.id;
  return r.remaining;
end;
$$;
revoke all on function public.close_offline_reserve(uuid,uuid,bigint) from public,anon,authenticated;
grant execute on function public.close_offline_reserve(uuid,uuid,bigint) to service_role;
commit;
