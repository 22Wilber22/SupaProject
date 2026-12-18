-- «¿Cuánto Falta?» — Endurecimiento de seguridad (auditoría del 2026-12-18)
-- NO APLICADO. Correr en el SQL Editor de Supabase solo con el visto bueno del dueño.
-- Va después de schema.sql. Corre en una transacción y se puede correr más de una vez.
--
-- Qué hace:
--   1. vehicle_status: la posición solo puede ser un número real dentro de El Salvador
--      (o null). Un motorista con la app modificada ya no puede guardar coordenadas
--      absurdas, NaN o Infinity que rompan el mapa de los pasajeros.
--      La fila actual (13.70065, -89.234748) cumple, así que se valida de una vez.
--   2. Quita a anon y authenticated los permisos TRIGGER y REFERENCES sobre las tablas
--      públicas. La app no los usa; menos permisos, menos superficie.
--
-- No cambia datos, políticas RLS ni lo que pasajeros y motoristas pueden hacer hoy.

begin;

-- =============================================================================
-- 1. POSICIÓN VÁLIDA EN vehicle_status
-- =============================================================================

alter table public.vehicle_status drop constraint if exists vehicle_status_coords_sv;

-- Los dos null (sin posición) o los dos dentro de El Salvador con margen.
-- El «is not null» explícito evita que pase una posición a medias (lat sin lng),
-- porque en un CHECK un resultado null cuenta como válido.
-- Los rangos con BETWEEN ya dejan fuera NaN e Infinity.
alter table public.vehicle_status
  add constraint vehicle_status_coords_sv check (
    (lat is null and lng is null)
    or (
      lat is not null and lng is not null
      and lat between 13.0 and 14.6 and lng between -90.3 and -87.5
    )
  ) not valid;

-- Revisa también las filas que ya existen (hoy hay una y cumple).
alter table public.vehicle_status validate constraint vehicle_status_coords_sv;

-- =============================================================================
-- 2. PERMISOS QUE SOBRAN
-- =============================================================================

revoke trigger, references
  on public.routes, public.stops, public.destinations,
     public.vehicles, public.vehicle_status, public.drivers
  from anon, authenticated;

commit;

-- =============================================================================
-- 3. CHEQUEO (solo lectura)
-- =============================================================================
-- select conname, convalidated from pg_constraint
-- where conname = 'vehicle_status_coords_sv';
-- -> 1 fila, convalidated = true
--
-- select table_name, grantee, privilege_type
-- from information_schema.role_table_grants
-- where table_schema = 'public' and grantee in ('anon', 'authenticated')
--   and privilege_type in ('TRIGGER', 'REFERENCES');
-- -> 0 filas

-- =============================================================================
-- 4. PARA DESHACER (manual, solo si hace falta)
-- =============================================================================
-- begin;
-- alter table public.vehicle_status drop constraint if exists vehicle_status_coords_sv;
-- grant trigger, references
--   on public.routes, public.stops, public.destinations,
--      public.vehicles, public.vehicle_status, public.drivers
--   to anon, authenticated;
-- commit;
