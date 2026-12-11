-- «¿Cuánto Falta?» — Esquema, trigger, RLS/grants, Realtime y semilla
-- Orden estricto: tablas -> trigger -> RLS/grants -> publicación -> semilla -> drivers (comentado)

-- =============================================================================
-- 1. TABLAS
-- =============================================================================

create table public.routes (
  id smallint primary key,
  name text not null,
  direction text not null,
  -- path = [[lat,lng],...] en el orden del sentido
  path jsonb not null
);

create table public.stops (
  id smallint primary key,
  route_id smallint not null references public.routes (id),
  seq smallint not null,
  name text not null,
  lat float8 not null,
  lng float8 not null,
  unique (route_id, seq)
);

create table public.destinations (
  id smallint primary key,
  name text not null,
  lat float8 not null,
  lng float8 not null
);

create table public.vehicles (
  id smallint primary key,
  route_id smallint not null references public.routes (id),
  -- «Micro 1», sin placa
  public_label text not null
);

create table public.vehicle_status (
  vehicle_id smallint primary key references public.vehicles (id),
  lat float8 null,
  lng float8 null,
  source text not null default 'gps' check (source in ('gps', 'sim')),
  is_active boolean not null default false,
  updated_at timestamptz not null default now()
);

create table public.drivers (
  user_id uuid primary key references auth.users (id) on delete cascade,
  display_name text not null,
  vehicle_id smallint not null unique references public.vehicles (id)
);

-- =============================================================================
-- 2. TRIGGER
-- =============================================================================

create or replace function public.set_vehicle_status_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := pg_catalog.now();
  return new;
end;
$$;

create trigger trg_vehicle_status_updated_at
before update on public.vehicle_status
for each row
execute function public.set_vehicle_status_updated_at();

-- =============================================================================
-- 3. RLS Y PERMISOS
-- =============================================================================

alter table public.routes enable row level security;
alter table public.stops enable row level security;
alter table public.destinations enable row level security;
alter table public.vehicles enable row level security;
alter table public.vehicle_status enable row level security;
alter table public.drivers enable row level security;

create policy routes_select_public
  on public.routes
  for select
  to anon, authenticated
  using (true);

create policy stops_select_public
  on public.stops
  for select
  to anon, authenticated
  using (true);

create policy destinations_select_public
  on public.destinations
  for select
  to anon, authenticated
  using (true);

create policy vehicles_select_public
  on public.vehicles
  for select
  to anon, authenticated
  using (true);

create policy vehicle_status_select_public
  on public.vehicle_status
  for select
  to anon, authenticated
  using (true);

create policy drivers_select_own
  on public.drivers
  for select
  to authenticated
  using (user_id = (select auth.uid()));

create policy vehicle_status_update_assigned_driver
  on public.vehicle_status
  for update
  to authenticated
  using (
    vehicle_id in (
      select d.vehicle_id
      from public.drivers d
      where d.user_id = (select auth.uid())
    )
  )
  with check (
    vehicle_id in (
      select d.vehicle_id
      from public.drivers d
      where d.user_id = (select auth.uid())
    )
  );

revoke insert, update, delete, truncate on all tables in schema public from anon, authenticated;

grant select on public.routes, public.stops, public.destinations, public.vehicles, public.vehicle_status
  to anon, authenticated;
grant select on public.drivers to authenticated;
grant update (lat, lng, source, is_active) on public.vehicle_status to authenticated;

-- =============================================================================
-- 4. PUBLICACIÓN REALTIME
-- =============================================================================

alter publication supabase_realtime add table public.vehicle_status;

-- =============================================================================
-- 5. SEMILLA
-- =============================================================================
-- TODO (REEMPLAZAR ANTES DE PRODUCCIÓN):
-- Las siguientes coordenadas y nombres de paradas/destinos son marcadores DEMO
-- aproximados en San Salvador (~3.8 km en eje oeste-este). NO representan una
-- ruta real verificada de transporte colectivo; reemplazar con trazado, paradas
-- y destinos verificados en campo.

insert into public.routes (id, name, direction, path)
values (
  1,
  'Ruta demo',
  'Hacia el centro',
  '[
    [13.7010, -89.2400],
    [13.7008, -89.2365],
    [13.7005, -89.2330],
    [13.7002, -89.2295],
    [13.7000, -89.2260],
    [13.6998, -89.2225],
    [13.6995, -89.2190],
    [13.6992, -89.2155],
    [13.6990, -89.2120],
    [13.6987, -89.2085],
    [13.6985, -89.2050]
  ]'::jsonb
);

insert into public.stops (id, route_id, seq, name, lat, lng)
values
  (1, 1, 1, 'Parada 1 (TODO: nombre real)', 13.7010, -89.2400),
  (2, 1, 2, 'Parada 2 (TODO: nombre real)', 13.7005, -89.2330),
  (3, 1, 3, 'Parada 3 (TODO: nombre real)', 13.7000, -89.2260),
  (4, 1, 4, 'Parada 4 (TODO: nombre real)', 13.6995, -89.2190),
  (5, 1, 5, 'Parada 5 (TODO: nombre real)', 13.6990, -89.2120),
  (6, 1, 6, 'Parada 6 (TODO: nombre real)', 13.6985, -89.2050);

insert into public.destinations (id, name, lat, lng)
values
  -- Destino 1 cerca de Parada 6 (combinación válida)
  (1, 'Destino 1 cerca Parada 6 (TODO: nombre real)', 13.6988, -89.2055),
  -- Destino 2 cerca de Parada 1 (prueba el caso sin combinación válida)
  (2, 'Destino 2 cerca Parada 1 (TODO: nombre real)', 13.7012, -89.2396);

insert into public.vehicles (id, route_id, public_label)
values (1, 1, 'Micro 1');

insert into public.vehicle_status (vehicle_id, lat, lng, source, is_active, updated_at)
values (1, null, null, 'gps', false, now());

-- =============================================================================
-- 6. MOTORISTA DE PRUEBA (manual, aparte)
-- =============================================================================
-- TODO (manual):
-- 1. En Supabase Dashboard > Authentication > Providers / Settings:
--    desactivar "Allow new users to sign up".
-- 2. En Supabase Dashboard > Authentication > Users:
--    crear el usuario motorista manualmente (no guardar contraseñas en el repo).
-- 3. Copiar su UUID y ejecutar este INSERT en SQL Editor:
--
-- insert into public.drivers (user_id, display_name, vehicle_id)
-- values ('<UUID_DEL_USUARIO>', 'Motorista Demo', 1);
