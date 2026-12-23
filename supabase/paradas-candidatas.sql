-- «¿Cuánto Falta?» — Paradas candidatas (tabla de prueba) antes de la tabla real de paradas
--
-- Flujo:
--   1. `npm run paradas -- trayecto.csv --sql 2` saca las paradas del trayecto grabado y
--      escribe un INSERT para public.stop_candidates (pegarlo en el SQL Editor).
--   2. Revisarlas en el mapa: la consulta MAPA de abajo da un GeoJSON para https://geojson.io.
--   3. Marcar cada una: confirmada (con nombre) o descartada.
--   4. `select public.cargar_paradas_confirmadas(2);` pasa las confirmadas de la ruta 2 a
--      public.stops, ordenadas según el trazado de la ruta, y las marca como cargadas.
--
-- Seguridad:
--   * stop_candidates tiene RLS y nadie la ve desde la app (ni anon ni motoristas). Se trabaja
--     en el SQL Editor; si existe public.is_admin() (admin-panel.sql), un admin puede leerla y
--     cambiar solo el estado y el nombre.
--   * cargar_paradas_confirmadas no se puede llamar desde la app: solo desde el SQL Editor.
--   * Coordenadas dentro de El Salvador, nombre de 1 a 120 caracteres, estados cerrados.
--
-- Requiere la app con el filtro de paradas por ruta (PR de este archivo): sin ese filtro, las
-- paradas de la ruta 2 se mezclarían con las de la ruta 1 en la vista del pasajero.
--
-- Se puede correr más de una vez. Deshacer: bloque comentado al final.

begin;

-- =============================================================================
-- 1. TABLA DE PRUEBA
-- =============================================================================

create table if not exists public.stop_candidates (
  id bigint generated always as identity primary key,
  route_id smallint not null references public.routes (id) on delete cascade,
  lat float8 not null,
  lng float8 not null,
  visits integer not null default 1,
  avg_seconds integer not null default 0,
  first_seen_at timestamptz null,
  kind text not null default 'parada',
  status text not null default 'pendiente',
  name text null,
  source text not null default 'trayecto',
  stop_id smallint null references public.stops (id) on delete set null,
  created_at timestamptz not null default now(),
  reviewed_at timestamptz null,
  constraint stop_candidates_lat_sv check (lat between 13.0 and 14.6),
  constraint stop_candidates_lng_sv check (lng between -90.3 and -87.5),
  constraint stop_candidates_visits check (visits between 1 and 10000),
  constraint stop_candidates_avg_seconds check (avg_seconds between 0 and 86400),
  constraint stop_candidates_kind check (kind in ('parada', 'terminal')),
  constraint stop_candidates_status check (status in ('pendiente', 'confirmada', 'descartada', 'cargada')),
  constraint stop_candidates_name check (name is null or char_length(btrim(name)) between 1 and 120),
  constraint stop_candidates_source check (source in ('trayecto', 'gpx')),
  -- Para pasar a la tabla real hace falta nombre.
  constraint stop_candidates_confirmed_named check (status not in ('confirmada', 'cargada') or name is not null)
);

create index if not exists stop_candidates_route_status_idx
  on public.stop_candidates (route_id, status);

alter table public.stop_candidates enable row level security;
revoke all on public.stop_candidates from anon, authenticated;

-- Revisión desde la app solo para admins, y solo si ya existe is_admin().
drop policy if exists stop_candidates_select_admin on public.stop_candidates;
drop policy if exists stop_candidates_update_admin on public.stop_candidates;
do $admin$
begin
  if to_regprocedure('public.is_admin()') is not null then
    execute 'create policy stop_candidates_select_admin on public.stop_candidates '
         || 'for select to authenticated using ((select public.is_admin()))';
    execute 'create policy stop_candidates_update_admin on public.stop_candidates '
         || 'for update to authenticated using ((select public.is_admin())) '
         || 'with check ((select public.is_admin()) and status in (''pendiente'', ''confirmada'', ''descartada''))';
    execute 'grant select on public.stop_candidates to authenticated';
    execute 'grant update (status, name, reviewed_at) on public.stop_candidates to authenticated';
  end if;
end;
$admin$;

-- =============================================================================
-- 2. POSICIÓN DE UN PUNTO A LO LARGO DEL TRAZADO
-- =============================================================================
-- Devuelve i + t: el tramo i del trazado (0 = primer tramo) más la fracción t (0..1) donde cae
-- la proyección del punto. Sirve para ordenar paradas en el sentido de la ruta.
-- Plano local (longitud escalada por cos(lat)): suficiente a escala de ciudad.

create or replace function public.posicion_en_trazado(p_path jsonb, p_lat float8, p_lng float8)
returns float8
language plpgsql
immutable
set search_path = ''
as $$
declare
  n integer := coalesce(pg_catalog.jsonb_array_length(p_path), 0);
  k float8 := pg_catalog.cos(pg_catalog.radians(p_lat));
  i integer;
  ax float8; ay float8; bx float8; by_ float8;
  dx float8; dy float8; len2 float8; t float8; px float8; py float8; d2 float8;
  best_d2 float8 := null;
  best float8 := null;
begin
  if n = 0 then
    return null;
  end if;
  if n = 1 then
    return 0;
  end if;
  for i in 0 .. n - 2 loop
    ay := (p_path -> i ->> 0)::float8;
    ax := (p_path -> i ->> 1)::float8 * k;
    by_ := (p_path -> (i + 1) ->> 0)::float8;
    bx := (p_path -> (i + 1) ->> 1)::float8 * k;
    dx := bx - ax;
    dy := by_ - ay;
    len2 := dx * dx + dy * dy;
    if len2 = 0 then
      t := 0;
    else
      t := ((p_lng * k - ax) * dx + (p_lat - ay) * dy) / len2;
      t := greatest(0, least(1, t));
    end if;
    px := ax + t * dx;
    py := ay + t * dy;
    d2 := (p_lng * k - px) ^ 2 + (p_lat - py) ^ 2;
    if best_d2 is null or d2 < best_d2 then
      best_d2 := d2;
      best := i + t;
    end if;
  end loop;
  return best;
end;
$$;

revoke execute on function public.posicion_en_trazado(jsonb, float8, float8) from public, anon, authenticated;

-- =============================================================================
-- 3. PASAR LAS CONFIRMADAS A LA TABLA REAL
-- =============================================================================
-- Inserta las candidatas confirmadas de la ruta en public.stops, renumera el orden (seq) de
-- TODAS las paradas de esa ruta según el trazado y marca las candidatas como cargadas.
-- Devuelve cuántas paradas se cargaron. Todo o nada.

create or replace function public.cargar_paradas_confirmadas(p_route_id smallint)
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_path jsonb;
  v_has_identity boolean;
  v_next_id integer;
  v_count integer := 0;
  c record;
begin
  select r.path into v_path from public.routes r where r.id = p_route_id;
  if v_path is null then
    raise exception 'No existe la ruta %', p_route_id;
  end if;

  -- Nadie más agrega paradas mientras tanto (los ids se calculan acá si no hay identity).
  lock table public.stops in share row exclusive mode;

  v_has_identity := pg_catalog.pg_get_serial_sequence('public.stops', 'id') is not null;
  select coalesce(max(s.id), 0) into v_next_id from public.stops s;

  for c in
    select sc.id, sc.lat, sc.lng, pg_catalog.btrim(sc.name) as name
    from public.stop_candidates sc
    where sc.route_id = p_route_id and sc.status = 'confirmada'
    order by public.posicion_en_trazado(v_path, sc.lat, sc.lng), sc.id
    for update
  loop
    v_next_id := v_next_id + 1;
    if v_next_id > 32767 then
      raise exception 'No quedan ids de parada';
    end if;
    if v_has_identity then
      insert into public.stops (route_id, seq, name, lat, lng)
      values (p_route_id, 30000 + v_count, c.name, c.lat, c.lng)
      returning id into v_next_id;
    else
      insert into public.stops (id, route_id, seq, name, lat, lng)
      values (v_next_id, p_route_id, 30000 + v_count, c.name, c.lat, c.lng);
    end if;
    update public.stop_candidates
    set status = 'cargada', stop_id = v_next_id, reviewed_at = coalesce(reviewed_at, now())
    where id = c.id;
    v_count := v_count + 1;
  end loop;

  if v_count > 0 then
    -- Renumerar en dos pasos para no chocar con unique (route_id, seq).
    update public.stops s set seq = s.seq + 20000 where s.route_id = p_route_id and s.seq < 20000;
    with orden as (
      select s.id,
             row_number() over (order by public.posicion_en_trazado(v_path, s.lat, s.lng), s.seq) as n
      from public.stops s
      where s.route_id = p_route_id
    )
    update public.stops s set seq = orden.n from orden where s.id = orden.id;

    if v_has_identity then
      perform pg_catalog.setval(pg_catalog.pg_get_serial_sequence('public.stops', 'id'),
                                (select max(s.id) from public.stops s));
    end if;
  end if;

  return v_count;
end;
$$;

revoke execute on function public.cargar_paradas_confirmadas(smallint) from public, anon, authenticated;

commit;

-- =============================================================================
-- MAPA: GeoJSON de las candidatas de la ruta 2 (pegar el resultado en https://geojson.io)
-- =============================================================================
/*
select json_build_object(
  'type', 'FeatureCollection',
  'features', coalesce(json_agg(json_build_object(
    'type', 'Feature',
    'geometry', json_build_object('type', 'Point', 'coordinates', json_build_array(lng, lat)),
    'properties', json_build_object('id', id, 'estado', status, 'tipo', kind, 'veces', visits,
                                    'segundos', avg_seconds, 'nombre', name)
  ) order by id), '[]'::json)
)
from public.stop_candidates
where route_id = 2 and status <> 'descartada';
*/

-- =============================================================================
-- REVISAR (un update por candidata, con su id del mapa)
-- =============================================================================
/*
update public.stop_candidates
set status = 'confirmada', name = 'Terminal de Occidente', reviewed_at = now()
where id = 1 and status = 'pendiente';

update public.stop_candidates
set status = 'descartada', reviewed_at = now()
where id = 2 and status = 'pendiente';
*/

-- =============================================================================
-- CARGAR LAS CONFIRMADAS A LA TABLA REAL
-- =============================================================================
/*
select public.cargar_paradas_confirmadas(2::smallint);
select seq, name, lat, lng from public.stops where route_id = 2 order by seq;
*/

-- =============================================================================
-- DESHACER (correr aparte, solo si hace falta; no borra paradas ya cargadas)
-- =============================================================================
/*
begin;
drop function if exists public.cargar_paradas_confirmadas(smallint);
drop function if exists public.posicion_en_trazado(jsonb, float8, float8);
drop table if exists public.stop_candidates;
commit;
*/
