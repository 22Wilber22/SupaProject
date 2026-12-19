-- «¿Cuánto Falta?» — Aviso en vivo por Realtime Broadcast (canal privado por bus)
--
-- Qué hace:
--   El motorista manda su posición al canal privado `vehiculo:<id>` y los pasajeros escuchan
--   ese canal. Supabase reenvía cada mensaje a todos los que escuchan, sin consultar la base
--   por cada pasajero (como hacía postgres_changes).
--
-- Quién puede qué (Realtime Authorization = RLS sobre realtime.messages):
--   * Escuchar: cualquiera (anon o con sesión), solo en temas `vehiculo:<número>` de Broadcast.
--   * Publicar: solo un motorista con sesión, y solo en el tema de SU vehículo (tabla drivers).
--     Un anónimo, o un motorista en el tema de otro bus, no puede publicar.
--
-- No cambia tablas, datos ni la publicación `supabase_realtime`: vehicle_status se sigue
-- guardando (cada 6 s) para la carga inicial, las vueltas y el panel de flota.
--
-- Aplicar en el SQL Editor de Supabase. Se puede correr más de una vez.
-- Para deshacer: drop policy de las dos políticas de abajo.

begin;

drop policy if exists aviso_en_vivo_escuchar on realtime.messages;
drop policy if exists aviso_en_vivo_publicar on realtime.messages;

create policy aviso_en_vivo_escuchar
  on realtime.messages
  for select
  to anon, authenticated
  using (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) ~ '^vehiculo:[0-9]{1,5}$'
  );

create policy aviso_en_vivo_publicar
  on realtime.messages
  for insert
  to authenticated
  with check (
    realtime.messages.extension = 'broadcast'
    and (select realtime.topic()) = (
      select 'vehiculo:' || d.vehicle_id::text
      from public.drivers d
      where d.user_id = (select auth.uid())
    )
  );

commit;
