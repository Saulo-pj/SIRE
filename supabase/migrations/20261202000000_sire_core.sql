create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  dni text unique check (dni is null or dni ~ '^[0-9]{8}$'),
  first_name text not null,
  last_name text not null,
  phone text,
  district text,
  requested_fare_type text not null default 'regular'
    check (requested_fare_type in ('regular', 'universitario', 'escolar', 'conadis_azul', 'conadis_amarillo')),
  verified_fare_type text not null default 'regular'
    check (verified_fare_type in ('regular', 'universitario', 'escolar', 'conadis_azul', 'conadis_amarillo')),
  verification_status text not null default 'not_required'
    check (verification_status in ('not_required', 'pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wallets (
  user_id uuid primary key references auth.users (id) on delete cascade,
  balance_cents bigint not null default 0 check (balance_cents >= 0),
  currency char(3) not null default 'PEN' check (currency = 'PEN'),
  updated_at timestamptz not null default now()
);

create table if not exists public.transport_cards (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('virtual', 'physical')),
  public_number text not null unique,
  credential_fingerprint text unique,
  status text not null default 'active' check (status in ('active', 'blocked', 'pending')),
  created_at timestamptz not null default now()
);

create table if not exists public.fare_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  fare_type text not null
    check (fare_type in ('universitario', 'escolar', 'conadis_azul', 'conadis_amarillo')),
  document_object_path text not null,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  reviewed_at timestamptz,
  review_note text,
  created_at timestamptz not null default now()
);

create table if not exists public.wallet_transactions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  idempotency_key text not null unique,
  kind text not null check (kind in ('payment', 'recharge', 'adjustment')),
  operator text,
  route_name text,
  amount_cents bigint not null check (amount_cents >= 0),
  balance_after_cents bigint not null check (balance_after_cents >= 0),
  status text not null default 'approved' check (status in ('pending', 'approved', 'declined', 'reversed')),
  occurred_at timestamptz not null default now()
);

create index if not exists wallet_transactions_user_time
  on public.wallet_transactions (user_id, occurred_at desc);
create index if not exists fare_applications_user_time
  on public.fare_applications (user_id, created_at desc);

create table if not exists public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  title text not null,
  body text not null,
  transaction_id uuid references public.wallet_transactions (id) on delete set null,
  read_at timestamptz,
  created_at timestamptz not null default now()
);

create or replace function public.create_sire_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, first_name, last_name)
  values (
    new.id,
    coalesce(new.raw_user_meta_data ->> 'first_name', ''),
    coalesce(new.raw_user_meta_data ->> 'last_name', '')
  )
  on conflict (id) do nothing;
  insert into public.wallets (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;
revoke all on function public.create_sire_profile() from public, anon, authenticated;

drop trigger if exists sire_auth_user_created on auth.users;
create trigger sire_auth_user_created
  after insert on auth.users
  for each row execute procedure public.create_sire_profile();

alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.transport_cards enable row level security;
alter table public.fare_applications enable row level security;
alter table public.wallet_transactions enable row level security;
alter table public.notifications enable row level security;

drop policy if exists "profiles_read_own" on public.profiles;
create policy "profiles_read_own" on public.profiles for select using (auth.uid() = id);
drop policy if exists "profiles_insert_own" on public.profiles;
drop policy if exists "profiles_update_own" on public.profiles;
create policy "profiles_update_own" on public.profiles for update using (auth.uid() = id)
  with check (auth.uid() = id and verification_status in ('not_required', 'pending'));
revoke insert, update on public.profiles from authenticated;
grant select on public.profiles to authenticated;
grant update (dni, first_name, last_name, phone, district, requested_fare_type, verification_status) on public.profiles to authenticated;

drop policy if exists "wallets_read_own" on public.wallets;
create policy "wallets_read_own" on public.wallets for select using (auth.uid() = user_id);
drop policy if exists "cards_read_own" on public.transport_cards;
create policy "cards_read_own" on public.transport_cards for select using (auth.uid() = user_id);

drop policy if exists "fare_applications_read_own" on public.fare_applications;
create policy "fare_applications_read_own" on public.fare_applications for select using (auth.uid() = user_id);
drop policy if exists "fare_applications_submit_own" on public.fare_applications;
create policy "fare_applications_submit_own" on public.fare_applications for insert
  with check (auth.uid() = user_id and status = 'pending' and reviewed_at is null);
grant select on public.wallets, public.transport_cards, public.fare_applications,
  public.wallet_transactions, public.notifications to authenticated;
grant insert on public.fare_applications to authenticated;

drop policy if exists "transactions_read_own" on public.wallet_transactions;
create policy "transactions_read_own" on public.wallet_transactions for select using (auth.uid() = user_id);
drop policy if exists "notifications_read_own" on public.notifications;
create policy "notifications_read_own" on public.notifications for select using (auth.uid() = user_id);
drop policy if exists "notifications_mark_own" on public.notifications;
create policy "notifications_mark_own" on public.notifications for update using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sire-benefit-documents', 'sire-benefit-documents', false, 8388608, array['image/jpeg', 'image/png'])
on conflict (id) do update set public = false, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg', 'image/png'];

drop policy if exists "sire_documents_read_own" on storage.objects;
create policy "sire_documents_read_own" on storage.objects for select
  using (bucket_id = 'sire-benefit-documents' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "sire_documents_upload_own" on storage.objects;
create policy "sire_documents_upload_own" on storage.objects for insert
  with check (bucket_id = 'sire-benefit-documents' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "sire_documents_update_own" on storage.objects;
create policy "sire_documents_update_own" on storage.objects for update
  using (bucket_id = 'sire-benefit-documents' and (storage.foldername(name))[1] = auth.uid()::text)
  with check (bucket_id = 'sire-benefit-documents' and (storage.foldername(name))[1] = auth.uid()::text);
drop policy if exists "sire_documents_delete_own" on storage.objects;
create policy "sire_documents_delete_own" on storage.objects for delete
  using (bucket_id = 'sire-benefit-documents' and (storage.foldername(name))[1] = auth.uid()::text);
