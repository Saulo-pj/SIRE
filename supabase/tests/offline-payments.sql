begin;

-- Use an isolated database. These fixtures are rolled back.
do $$
declare
  owner_id uuid := gen_random_uuid();
  card_id uuid := gen_random_uuid();
  terminal_a uuid := gen_random_uuid();
  terminal_b uuid := gen_random_uuid();
  reservation public.offline_reserves;
  tx uuid := gen_random_uuid();
  later_tx uuid := gen_random_uuid();
  event_at timestamptz;
  result jsonb;
  wallet_at timestamptz;
  sig text := repeat('a',128);
begin
  insert into auth.users(id) values(owner_id);
  insert into public.users(id,balance) values(owner_id,2000);
  insert into public.cards(id,user_id,kind) values(card_id,owner_id,'physical');
  insert into public.payment_terminals(id,public_key) values(terminal_a,'fixture-a'),(terminal_b,'fixture-b');
  reservation := public.reserve_offline_balance(card_id,terminal_a,500,now()+interval '1 hour');
  event_at := clock_timestamp();
  assert (select balance=1500 from public.users where id=owner_id), 'El saldo no se reservó';
  result := public.process_and_sync_transaction(later_tx,card_id,terminal_a,reservation.id,100,2,event_at,sig);
  assert result->>'sync_status'='PENDING_SYNC', 'Se aceptó un salto de contador';
  result := public.process_and_sync_transaction(tx,card_id,terminal_a,reservation.id,150,1,event_at,sig);
  assert result->>'sync_status'='VALIDATED' and result->>'reserve_remaining'='350', 'Saldo offline incorrecto';
  assert result=public.process_and_sync_transaction(tx,card_id,terminal_a,reservation.id,150,1,event_at,sig), 'Reintento no idempotente';
  result := public.process_and_sync_transaction(gen_random_uuid(),card_id,terminal_a,reservation.id,150,1,event_at,sig);
  assert result->>'reason'='DUPLICATE_NONCE', 'Se aceptó el contador duplicado';
  result := public.process_and_sync_transaction(gen_random_uuid(),card_id,terminal_b,reservation.id,100,2,event_at,sig);
  assert result->>'reason'='INVALID_RESERVE', 'Otro terminal usó la reserva';
  result := public.process_and_sync_transaction(later_tx,card_id,terminal_a,reservation.id,100,2,event_at,sig);
  assert result->>'reserve_remaining'='250', 'El débito en espera no se recuperó';
  result := public.process_and_sync_transaction(gen_random_uuid(),card_id,terminal_a,reservation.id,251,3,event_at,sig);
  assert result->>'reason'='INSUFFICIENT_RESERVE', 'Se aceptó un saldo offline negativo';
  assert public.close_offline_reserve(reservation.id,terminal_a,2)=250, 'El cierre no devolvió el remanente';
  assert public.close_offline_reserve(reservation.id,terminal_a,2)=0, 'El cierre devolvió fondos dos veces';
  result := public.process_and_sync_transaction(gen_random_uuid(),card_id,terminal_a,null,200,1,event_at,sig);
  assert result->>'reason'='REFRESH_WALLET' and result->>'balance_after'='1750', 'El online no detectó la versión obsoleta';
  select last_updated_at into wallet_at from public.users where id=owner_id;
  result := public.process_and_sync_transaction(gen_random_uuid(),card_id,terminal_a,null,200,1,event_at,sig,wallet_at);
  assert result->>'sync_status'='VALIDATED' and result->>'balance_after'='1550', 'No se consumió el saldo online correcto';
  assert not has_function_privilege('authenticated','public.process_and_sync_transaction(uuid,uuid,uuid,uuid,bigint,bigint,timestamptz,text,timestamptz)','EXECUTE'), 'El RPC quedó público';
end $$;

rollback;
