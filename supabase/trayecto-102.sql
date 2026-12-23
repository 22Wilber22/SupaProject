-- «¿Cuánto Falta?» — Trayecto del motorista + Ruta 102 para motorista2
--
-- Qué hace (todo en una transacción; si algo falla no queda nada a medias):
--   1. Tabla public.vehicle_trail: guarda cada punto GPS que manda el motorista mientras
--      comparte ubicación, para después sacar las paradas (scripts/paradas).
--      * Solo el motorista asignado a un vehículo puede insertar puntos de ESE vehículo.
--      * Nadie lee por la API (ni anon ni motoristas). Se lee en el SQL Editor, o un admin
--        si existe public.is_admin() (admin-panel.sql).
--      * Coordenadas dentro de El Salvador, precisión y velocidad con topes, hora del punto
--        entre hace 1 día y dentro de 10 minutos.
--   2. Ruta 102 como ruta nueva (id 2) con su trazado y 8 paradas (ids 7..14), copiados de
--      seed-ruta-102.sql. NO toca la ruta 1, sus paradas ni los destinos.
--   3. Pasa el vehículo 2 («Micro 2 (prueba)», de motorista2@demo.sv) a la ruta 102.
--
-- Se puede correr más de una vez. Aplicar en el SQL Editor de Supabase.
-- Detener el GPS del vehículo 2 antes de aplicar.
-- Deshacer: ver el bloque comentado al final.

begin;

-- =============================================================================
-- 0. CHEQUEOS PREVIOS
-- =============================================================================

do $check$
begin
  if not exists (select 1 from public.vehicles where id = 2) then
    raise exception 'Falta el vehículo 2';
  end if;
  if not exists (
    select 1
    from public.drivers d
    join auth.users u on u.id = d.user_id
    where u.email = 'motorista2@demo.sv' and d.vehicle_id = 2
  ) then
    raise exception 'motorista2@demo.sv no está asignado al vehículo 2';
  end if;
  if exists (select 1 from public.routes where id = 2 and name <> 'Ruta 102') then
    raise exception 'El id de ruta 2 ya lo usa otra ruta';
  end if;
  if exists (select 1 from public.stops where id between 7 and 14 and route_id <> 2) then
    raise exception 'Los ids de parada 7..14 ya los usa otra ruta';
  end if;
end;
$check$;

-- =============================================================================
-- 1. TRAYECTO DEL MOTORISTA
-- =============================================================================

create table if not exists public.vehicle_trail (
  id bigint generated always as identity primary key,
  vehicle_id smallint not null references public.vehicles (id) on delete cascade,
  lat float8 not null,
  lng float8 not null,
  accuracy_m real null,
  speed_mps real null,
  -- Hora en que el celular tomó el punto (puede llegar tarde si no había señal).
  recorded_at timestamptz not null,
  -- Hora en que llegó al servidor y quién lo mandó: los pone la base, no el celular.
  received_at timestamptz not null default now(),
  recorded_by uuid not null default auth.uid() references auth.users (id) on delete cascade,
  constraint vehicle_trail_lat_sv check (lat between 13.0 and 14.6),
  constraint vehicle_trail_lng_sv check (lng between -90.3 and -87.5),
  constraint vehicle_trail_accuracy check (accuracy_m is null or accuracy_m between 0 and 10000),
  constraint vehicle_trail_speed check (speed_mps is null or speed_mps between 0 and 70)
);

create index if not exists vehicle_trail_vehicle_recorded_idx
  on public.vehicle_trail (vehicle_id, recorded_at);

alter table public.vehicle_trail enable row level security;

drop policy if exists vehicle_trail_insert_assigned_driver on public.vehicle_trail;
create policy vehicle_trail_insert_assigned_driver
  on public.vehicle_trail
  for insert
  to authenticated
  with check (
    vehicle_id in (
      select d.vehicle_id
      from public.drivers d
      where d.user_id = (select auth.uid())
    )
    and recorded_by = (select auth.uid())
    and recorded_at > now() - interval '1 day'
    and recorded_at < now() + interval '10 minutes'
  );

revoke all on public.vehicle_trail from anon, authenticated;
-- Sin recorded_by ni received_at: esas columnas solo las llena la base.
grant insert (vehicle_id, lat, lng, accuracy_m, speed_mps, recorded_at)
  on public.vehicle_trail to authenticated;

-- Lectura para admins solo si ya existe is_admin() (admin-panel.sql aplicado).
drop policy if exists vehicle_trail_select_admin on public.vehicle_trail;
do $admin$
begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'create policy vehicle_trail_select_admin on public.vehicle_trail '
         || 'for select to authenticated using ((select public.is_admin()))';
    execute 'grant select on public.vehicle_trail to authenticated';
  end if;
end;
$admin$;

-- =============================================================================
-- 2. RUTA 102 (ruta nueva, id 2)
-- =============================================================================
-- Trazado y paradas INFERIDOS, sin validación de campo: ver fuentes en seed-ruta-102.sql.
-- El trayecto que grabe el motorista sirve justamente para corregirlos.

insert into public.routes (id, name, direction, path)
values (
  2,
  'Ruta 102',
  'Hacia La Libertad',
  '[
    [13.695238,-89.200547],
    [13.695869,-89.200355],
    [13.695226,-89.207208],
    [13.694074,-89.207313],
    [13.692348,-89.207467],
    [13.692077,-89.207634],
    [13.691716,-89.209682],
    [13.691730,-89.211902],
    [13.691533,-89.215774],
    [13.691937,-89.217803],
    [13.692894,-89.219339],
    [13.693576,-89.222306],
    [13.694118,-89.225531],
    [13.692562,-89.228812],
    [13.692378,-89.229308],
    [13.692454,-89.230325],
    [13.690303,-89.231726],
    [13.686456,-89.236957],
    [13.684242,-89.239968],
    [13.682297,-89.242180]
  ]'::jsonb
)
on conflict (id) do nothing;

insert into public.stops (id, route_id, seq, name, lat, lng) values
  (7, 2, 1, 'Cementerio de Los Ilustres', 13.695238, -89.200547),
  (8, 2, 2, '29 Avenida Sur y 12 Calle Poniente', 13.694071, -89.207276),
  (9, 2, 3, 'Bulevar Venezuela y 41 Avenida Sur', 13.691840, -89.211906),
  (10, 2, 4, 'Terminal de Occidente', 13.692990, -89.219309),
  (11, 2, 5, 'Instituto Técnico Industrial', 13.693613, -89.222297),
  (12, 2, 6, 'Alameda Araujo y Bulevar Venezuela', 13.692526, -89.228794),
  (13, 2, 7, 'Feria Internacional', 13.686448, -89.236951),
  (14, 2, 8, 'La Ceiba de Guadalupe', 13.682290, -89.242270)
on conflict (id) do nothing;

-- Si admin-panel.sql ya puso ids automáticos, que la secuencia arranque después de estos.
do $ids$
declare
  seq_name text;
begin
  seq_name := pg_get_serial_sequence('public.routes', 'id');
  if seq_name is not null then
    perform setval(seq_name, greatest((select max(id) from public.routes), 1));
  end if;
  seq_name := pg_get_serial_sequence('public.stops', 'id');
  if seq_name is not null then
    perform setval(seq_name, greatest((select max(id) from public.stops), 1));
  end if;
end;
$ids$;

-- =============================================================================
-- 3. MICRO 2 (motorista2) A LA RUTA 102
-- =============================================================================

update public.vehicles set route_id = 2 where id = 2;
update public.vehicle_status
set lat = null, lng = null, source = 'gps', is_active = false
where vehicle_id = 2;

commit;

-- =============================================================================
-- VERIFICAR (correr aparte)
-- =============================================================================
/*
select v.id, v.public_label, r.name, (select count(*) from public.stops s where s.route_id = r.id) as paradas
from public.vehicles v join public.routes r on r.id = v.route_id order by v.id;

select polname, polcmd, polroles::regrole[] from pg_policy
where polrelid = 'public.vehicle_trail'::regclass;
*/

-- =============================================================================
-- EXPORTAR EL TRAYECTO PARA SACAR PARADAS (correr aparte, descargar como CSV)
-- =============================================================================
/*
select lat, lng, accuracy_m, speed_mps, recorded_at
from public.vehicle_trail
where vehicle_id = 2
  and recorded_at >= '2026-12-23 00:00-06'
order by recorded_at;
-- Luego: node scripts/paradas/sacar-paradas.mjs trayecto.csv
*/

-- =============================================================================
-- DESHACER (correr aparte, solo si hace falta)
-- =============================================================================
/*
begin;
update public.vehicles set route_id = 1 where id = 2;
delete from public.stops where route_id = 2;
delete from public.routes where id = 2;
drop table if exists public.vehicle_trail;
commit;
*/
