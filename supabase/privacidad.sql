-- «¿Cuánto Falta?» — Permiso de ubicación, borrar cuenta y plazo de los recorridos
--
-- Qué hace (no cambia ni borra ningún dato que ya exista):
--   1. location_consents: guarda qué motorista aceptó el aviso de ubicación, qué versión y
--      cuándo. Cada quien ve, agrega y retira solo lo suyo.
--   2. eliminar_mi_cuenta(): el usuario con sesión borra SU cuenta y nada más. No recibe
--      ningún dato: la cuenta sale de la sesión. Exige haber puesto la contraseña hace menos
--      de 5 minutos. Los recorridos, la asignación al bus y el permiso se van en cascada.
--   3. borrar_recorridos_viejos(dias): borra recorridos pasados de plazo. Solo la corre la base.
--
-- Aplicar en el SQL Editor ANTES de publicar la app que lo usa: sin la tabla, la app no deja
-- compartir con GPS. La app anterior sigue funcionando igual con esto aplicado.
-- Se puede correr más de una vez. Necesita schema.sql y trayecto-102.sql.
-- Deshacer: ver el bloque comentado al final.

begin;

-- =============================================================================
-- 1. PERMISO DE UBICACIÓN
-- =============================================================================

create table if not exists public.location_consents (
  user_id uuid not null default auth.uid() references auth.users (id) on delete cascade,
  notice_version text not null check (notice_version ~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$'),
  accepted_at timestamptz not null default now(),
  primary key (user_id, notice_version)
);

alter table public.location_consents enable row level security;

drop policy if exists location_consents_select_own on public.location_consents;
create policy location_consents_select_own on public.location_consents
  for select to authenticated using (user_id = (select auth.uid()));

drop policy if exists location_consents_insert_own on public.location_consents;
create policy location_consents_insert_own on public.location_consents
  for insert to authenticated with check (user_id = (select auth.uid()));

drop policy if exists location_consents_delete_own on public.location_consents;
create policy location_consents_delete_own on public.location_consents
  for delete to authenticated using (user_id = (select auth.uid()));

revoke all on public.location_consents from anon, authenticated;
-- user_id y accepted_at los pone la base, no el celular.
grant select, delete on public.location_consents to authenticated;
grant insert (notice_version) on public.location_consents to authenticated;

-- =============================================================================
-- 2. BORRAR MI CUENTA
-- =============================================================================

create or replace function public.eliminar_mi_cuenta()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := auth.uid();
  v_login timestamptz;
  v_vehicle smallint;
  v_name text;
begin
  if v_user is null then
    raise exception 'sin_sesion' using errcode = '28000';
  end if;

  -- amr = cómo y cuándo inició sesión (lo firma Supabase, el celular no lo puede cambiar).
  -- Así un celular prestado con la sesión abierta no alcanza para borrar la cuenta.
  select to_timestamp(max((m ->> 'timestamp')::bigint)) into v_login
  from jsonb_array_elements(
    case when jsonb_typeof(auth.jwt() -> 'amr') = 'array' then auth.jwt() -> 'amr' else '[]'::jsonb end
  ) m
  where jsonb_typeof(m) = 'object' and m ->> 'method' = 'password';

  if v_login is null or v_login < now() - interval '5 minutes' then
    raise exception 'pedir_contrasena' using errcode = '28000';
  end if;

  select d.vehicle_id, d.display_name into v_vehicle, v_name
  from public.drivers d
  where d.user_id = v_user;

  if v_vehicle is not null then
    -- La última posición del bus también es del motorista: se quita del mapa.
    update public.vehicle_status
    set lat = null, lng = null, is_active = false
    where vehicle_id = v_vehicle;

    -- Panel de flota (panel-flota.sql), si está aplicado: guarda una copia del nombre y la
    -- última posición. Las vueltas se quedan, sin nombre.
    if to_regclass('public.fleet_terminal_events') is not null then
      execute 'update public.fleet_terminal_events set driver_name = null
               where vehicle_id = $1 and driver_name = $2'
        using v_vehicle, v_name;
    end if;
    if to_regclass('public.fleet_last_position') is not null then
      execute 'delete from public.fleet_last_position where vehicle_id = $1' using v_vehicle;
    end if;
  end if;

  -- En cascada: drivers, vehicle_trail, location_consents y las sesiones abiertas.
  delete from auth.users where id = v_user;
end;
$$;

revoke all on function public.eliminar_mi_cuenta() from public, anon;
grant execute on function public.eliminar_mi_cuenta() to authenticated;

-- =============================================================================
-- 3. PLAZO DE LOS RECORRIDOS
-- =============================================================================

create or replace function public.borrar_recorridos_viejos(p_dias integer)
returns bigint
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_borrados bigint;
begin
  if p_dias is null or p_dias < 1 then
    raise exception 'Los días tienen que ser 1 o más';
  end if;
  delete from public.vehicle_trail where recorded_at < now() - make_interval(days => p_dias);
  get diagnostics v_borrados = row_count;
  return v_borrados;
end;
$$;

revoke all on function public.borrar_recorridos_viejos(integer) from public, anon, authenticated;

commit;

-- =============================================================================
-- BORRADO AUTOMÁTICO (correr aparte, cuando el dueño defina los días)
-- =============================================================================
-- Cambiar DIAS por el mismo número de `diasRecorrido` en src/legal/responsable.ts.
-- Corre todos los días a las 3:00 a. m. de El Salvador (09:00 UTC).
/*
create extension if not exists pg_cron;
select cron.schedule(
  'borrar-recorridos-viejos',
  '0 9 * * *',
  'select public.borrar_recorridos_viejos(DIAS)'
);
*/

-- =============================================================================
-- DESHACER (correr aparte, solo si hace falta)
-- =============================================================================
/*
begin;
drop function if exists public.eliminar_mi_cuenta();
drop function if exists public.borrar_recorridos_viejos(integer);
drop table if exists public.location_consents;
commit;
-- Si se programó el borrado automático:
-- select cron.unschedule('borrar-recorridos-viejos');
*/
