create extension if not exists pgcrypto;

create or replace function public.es_atu()
returns boolean
language sql
stable
as $$
  select coalesce(auth.jwt() -> 'app_metadata' ->> 'role' = 'atu', false);
$$;

create table if not exists public.usuarios (
  id uuid primary key references auth.users(id) on delete cascade,
  nombres text not null default '',
  apellidos text not null default '',
  email text not null unique,
  tipo_pasajero text not null default 'Regular'
    check (tipo_pasajero in ('Regular', 'Medio Pasaje', 'CONADIS Azul', 'CONADIS Amarillo')),
  created_at timestamptz not null default now()
);

create table if not exists public.tarjetas_rfid (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  uid_hash text not null unique,
  estado text not null default 'activa' check (estado in ('activa', 'bloqueada', 'desvinculada')),
  vinculada_en timestamptz not null default now(),
  created_at timestamptz not null default now()
);

create table if not exists public.buses (
  id uuid primary key default gen_random_uuid(),
  placa text not null unique,
  empresa text not null,
  ruta text,
  activo boolean not null default false,
  latitud double precision check (latitud between -90 and 90),
  longitud double precision check (longitud between -180 and 180),
  actualizado_en timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists public.rutas_paraderos (
  id uuid primary key default gen_random_uuid(),
  ruta text not null,
  secuencia integer not null check (secuencia >= 0),
  nombre_paradero text not null,
  latitud double precision not null check (latitud between -90 and 90),
  longitud double precision not null check (longitud between -180 and 180),
  created_at timestamptz not null default now(),
  unique (ruta, secuencia)
);

create table if not exists public.transacciones (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid references public.usuarios(id) on delete set null,
  tarjeta_id uuid references public.tarjetas_rfid(id) on delete set null,
  bus_id uuid references public.buses(id) on delete set null,
  idempotency_key text not null unique,
  monto_centimos integer not null check (monto_centimos >= 0),
  tipo_tarifa text not null,
  estado text not null check (estado in ('aprobada', 'rechazada', 'pendiente')),
  empresa text,
  ruta text,
  created_at timestamptz not null default now()
);

create table if not exists public.recargas (
  id uuid primary key default gen_random_uuid(),
  usuario_id uuid not null references public.usuarios(id) on delete cascade,
  monto_centimos integer not null check (monto_centimos > 0),
  proveedor text not null,
  referencia_pago text,
  estado text not null check (estado in ('aprobada', 'rechazada', 'pendiente')),
  created_at timestamptz not null default now()
);

create index if not exists tarjetas_rfid_usuario_idx on public.tarjetas_rfid(usuario_id);
create index if not exists transacciones_usuario_fecha_idx on public.transacciones(usuario_id, created_at desc);
create index if not exists transacciones_fecha_estado_idx on public.transacciones(created_at desc, estado);
create index if not exists recargas_usuario_fecha_idx on public.recargas(usuario_id, created_at desc);
create index if not exists buses_activos_idx on public.buses(activo) where activo;
create index if not exists rutas_paraderos_orden_idx on public.rutas_paraderos(ruta, secuencia);

create or replace function public.crear_perfil_usuario()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.usuarios (id, nombres, apellidos, email)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nombres'), ''), 'Usuario'),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'apellidos'), ''), ''),
    new.email
  )
  on conflict (id) do update set email = excluded.email;
  return new;
end;
$$;

drop trigger if exists sire_usuario_creado on auth.users;
create trigger sire_usuario_creado
  after insert on auth.users
  for each row execute function public.crear_perfil_usuario();

alter table public.usuarios enable row level security;
alter table public.tarjetas_rfid enable row level security;
alter table public.buses enable row level security;
alter table public.rutas_paraderos enable row level security;
alter table public.transacciones enable row level security;
alter table public.recargas enable row level security;

drop policy if exists usuarios_leer_propio on public.usuarios;
create policy usuarios_leer_propio on public.usuarios
  for select to authenticated using (id = (select auth.uid()) or (select public.es_atu()));
drop policy if exists usuarios_editar_propio on public.usuarios;
create policy usuarios_editar_propio on public.usuarios
  for update to authenticated using (id = (select auth.uid())) with check (id = (select auth.uid()));

drop policy if exists tarjetas_leer_propio_o_atu on public.tarjetas_rfid;
create policy tarjetas_leer_propio_o_atu on public.tarjetas_rfid
  for select to authenticated using (usuario_id = (select auth.uid()) or (select public.es_atu()));

drop policy if exists buses_leer_autenticado on public.buses;
create policy buses_leer_autenticado on public.buses
  for select to authenticated using (true);
drop policy if exists buses_gestionar_atu on public.buses;
create policy buses_gestionar_atu on public.buses
  for all to authenticated using ((select public.es_atu())) with check ((select public.es_atu()));

drop policy if exists paraderos_leer_autenticado on public.rutas_paraderos;
create policy paraderos_leer_autenticado on public.rutas_paraderos
  for select to authenticated using (true);
drop policy if exists paraderos_gestionar_atu on public.rutas_paraderos;
create policy paraderos_gestionar_atu on public.rutas_paraderos
  for all to authenticated using ((select public.es_atu())) with check ((select public.es_atu()));

drop policy if exists transacciones_leer_propio_o_atu on public.transacciones;
create policy transacciones_leer_propio_o_atu on public.transacciones
  for select to authenticated using (usuario_id = (select auth.uid()) or (select public.es_atu()));

drop policy if exists recargas_leer_propio_o_atu on public.recargas;
create policy recargas_leer_propio_o_atu on public.recargas
  for select to authenticated using (usuario_id = (select auth.uid()) or (select public.es_atu()));

grant usage on schema public to authenticated;
revoke all on public.usuarios, public.tarjetas_rfid, public.buses,
  public.rutas_paraderos, public.transacciones, public.recargas from anon, authenticated;
grant select on public.usuarios, public.tarjetas_rfid, public.buses,
  public.rutas_paraderos, public.transacciones, public.recargas to authenticated;
grant update (nombres, apellidos) on public.usuarios to authenticated;
grant insert, update, delete on public.buses, public.rutas_paraderos to authenticated;

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    begin
      alter publication supabase_realtime add table public.buses;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.transacciones;
    exception when duplicate_object then null;
    end;
    begin
      alter publication supabase_realtime add table public.recargas;
    exception when duplicate_object then null;
    end;
  end if;
end;
$$;
