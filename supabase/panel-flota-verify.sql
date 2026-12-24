-- «¿Cuánto Falta?» — Verificación del panel de flota (panel-flota.sql)
-- Corre todo dentro de una transacción y al final hace ROLLBACK:
-- no deja empresas, usuarios ni eventos de prueba.
-- Si algo falla, se detiene con un error que dice qué prueba falló.
-- Usa la ruta 1 y el vehículo 1 de schema.sql (6 paradas; terminales = parada 1 y parada 6).

begin;

-- Fixture: dueño A, dueño B, motorista del vehículo 1 y un vehículo 2 sin empresa.
insert into auth.users (id, instance_id, aud, role, email) values
  ('aaaaaaaa-0000-4000-8000-00000000000a', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'duenio-a-verify@example.invalid'),
  ('bbbbbbbb-0000-4000-8000-00000000000b', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'duenio-b-verify@example.invalid'),
  ('dddddddd-0000-4000-8000-00000000000d', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'motorista-verify@example.invalid');

insert into public.vehicles (id, route_id, public_label) values (32001, 1, 'Verificación sin empresa');
insert into public.vehicle_status (vehicle_id, is_active) values (32001, false);

create temp table _f (k text primary key, v bigint);
grant all on _f to authenticated, anon;

with a as (insert into public.fleet_companies (name) values ('Empresa A verificación') returning id)
insert into _f select 'a', id from a;
with b as (insert into public.fleet_companies (name) values ('Empresa B verificación') returning id)
insert into _f select 'b', id from b;

insert into public.fleet_members (company_id, user_id) values
  ((select v from _f where k = 'a'), 'aaaaaaaa-0000-4000-8000-00000000000a'),
  ((select v from _f where k = 'b'), 'bbbbbbbb-0000-4000-8000-00000000000b');
insert into public.fleet_vehicles (vehicle_id, company_id) values (1, (select v from _f where k = 'a'));

-- El motorista de prueba maneja el vehículo 1 (si ya hay uno, se cambia solo dentro de la transacción).
delete from public.drivers where vehicle_id = 1;
insert into public.drivers (user_id, display_name, vehicle_id)
values ('dddddddd-0000-4000-8000-00000000000d', 'Motorista Verificación', 1);
update public.vehicle_status set lat = null, lng = null, is_active = false where vehicle_id = 1;
delete from public.fleet_terminal_events where vehicle_id in (1, 32001);
delete from public.fleet_last_position where vehicle_id in (1, 32001);

-- 1. anon no ve ni escribe nada de flota.
set local role anon;
do $t$ begin
  begin
    perform 1 from public.fleet_companies;
    raise exception 'FALLÓ 1a: anon pudo leer fleet_companies';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.fleet_terminal_events;
    raise exception 'FALLÓ 1b: anon pudo leer fleet_terminal_events';
  exception when insufficient_privilege then null;
  end;
end $t$;
reset role;

-- 2. El motorista manda su GPS: el servidor anota llegadas y salidas de terminal.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-00000000000d","role":"authenticated"}', true);
-- 2a. Enciende cerca de la parada 1 (terminal) -> llegada.
update public.vehicle_status set lat = 13.70102, lng = -89.24003, source = 'gps', is_active = true where vehicle_id = 1;
reset role;
update public.fleet_last_position set seen_at = seen_at - interval '10 minutes';  -- simula el paso del tiempo
set local role authenticated;
-- 2b. Se mueve 120 m (dentro de 150 m) -> nada.
update public.vehicle_status set lat = 13.70100, lng = -89.23893 where vehicle_id = 1;
reset role;
update public.fleet_last_position set seen_at = seen_at - interval '10 minutes';  -- simula el paso del tiempo
set local role authenticated;
-- 2c. Sale a la parada 3 -> salida.
update public.vehicle_status set lat = 13.7000, lng = -89.2260 where vehicle_id = 1;
reset role;
update public.fleet_last_position set seen_at = seen_at - interval '10 minutes';  -- simula el paso del tiempo
set local role authenticated;
-- 2d. Pasa por la parada 3 de nuevo (no es terminal) -> nada.
update public.vehicle_status set lat = 13.6999, lng = -89.2250 where vehicle_id = 1;
reset role;
update public.fleet_last_position set seen_at = seen_at - interval '10 minutes';  -- simula el paso del tiempo
set local role authenticated;
-- 2e. Llega a la parada 6 (terminal) -> llegada.
update public.vehicle_status set lat = 13.6985, lng = -89.2051 where vehicle_id = 1;
reset role;
update public.fleet_last_position set seen_at = seen_at - interval '10 minutes';  -- simula el paso del tiempo
set local role authenticated;
-- 2f. Regresa: salida de la 6 y llegada a la 1.
update public.vehicle_status set lat = 13.6995, lng = -89.2190 where vehicle_id = 1;
reset role;
update public.fleet_last_position set seen_at = seen_at - interval '10 minutes';  -- simula el paso del tiempo
set local role authenticated;
update public.vehicle_status set lat = 13.7010, lng = -89.2400 where vehicle_id = 1;
-- 2i. GPS falso: salta al instante de la terminal 1 a la 6 y se queda ahí -> nada
--     (ni salida de la 1 ni llegada a la 6), y la referencia sigue en la terminal 1.
update public.vehicle_status set lat = 13.6985, lng = -89.2051 where vehicle_id = 1;
update public.vehicle_status set lat = 13.6985, lng = -89.2051 where vehicle_id = 1;
-- 2g. El motorista no puede leer los eventos (no es dueño).
do $t$ begin
  if exists (select 1 from public.fleet_terminal_events) then
    raise exception 'FALLÓ 2g: el motorista ve eventos de flota';
  end if;
end $t$;
reset role;

do $t$
declare v_seq text;
begin
  select string_agg(kind || ':' || stop_id, ' ' order by id) into v_seq
  from public.fleet_terminal_events where vehicle_id = 1;
  if v_seq is distinct from 'llegada:1 salida:1 llegada:6 salida:6 llegada:1' then
    raise exception 'FALLÓ 2: eventos esperados llegada:1 salida:1 llegada:6 salida:6 llegada:1, hubo %', v_seq;
  end if;
  if exists (select 1 from public.fleet_terminal_events where vehicle_id = 1
             and driver_name is distinct from 'Motorista Verificación') then
    raise exception 'FALLÓ 2h: el evento no guardó el nombre del motorista';
  end if;
  if not exists (select 1 from public.fleet_last_position
                 where vehicle_id = 1 and lat = 13.7010 and lng = -89.2400) then
    raise exception 'FALLÓ 2i: el salto imposible movió la referencia de posición';
  end if;
end $t$;

-- 3. Un bus sin empresa no genera eventos.
update public.vehicle_status set lat = 13.7010, lng = -89.2400, is_active = true where vehicle_id = 32001;
do $t$ begin
  if exists (select 1 from public.fleet_terminal_events where vehicle_id = 32001) then
    raise exception 'FALLÓ 3: un bus sin empresa generó eventos';
  end if;
end $t$;

-- 4. Dueño A ve su empresa, su bus, sus eventos y su motorista; nada más.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-00000000000a","role":"authenticated"}', true);
do $t$
declare v_n int;
begin
  select count(*) into v_n from public.fleet_companies;
  if v_n <> 1 then raise exception 'FALLÓ 4a: dueño A ve % empresas', v_n; end if;
  if not exists (select 1 from public.fleet_companies where name = 'Empresa A verificación') then
    raise exception 'FALLÓ 4b: dueño A no ve su empresa';
  end if;
  select count(*) into v_n from public.fleet_vehicles;
  if v_n <> 1 then raise exception 'FALLÓ 4c: dueño A ve % buses', v_n; end if;
  select count(*) into v_n from public.fleet_terminal_events;
  if v_n <> 5 then raise exception 'FALLÓ 4d: dueño A ve % eventos', v_n; end if;
  select count(*) into v_n from public.drivers;
  if v_n <> 1 then raise exception 'FALLÓ 4e: dueño A ve % motoristas', v_n; end if;
  -- 4f. No puede escribir nada de flota ni cambiar el GPS.
  begin
    insert into public.fleet_vehicles (vehicle_id, company_id) values (32001, 1);
    raise exception 'FALLÓ 4f: dueño A pudo agregarse un bus';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.fleet_terminal_events (vehicle_id, stop_id, kind, source) values (1, 1, 'llegada', 'gps');
    raise exception 'FALLÓ 4g: dueño A pudo inventar una vuelta';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.fleet_members (company_id, user_id)
    values ((select v from _f where k = 'b'), 'aaaaaaaa-0000-4000-8000-00000000000a');
    raise exception 'FALLÓ 4h: dueño A pudo unirse a otra empresa';
  exception when insufficient_privilege then null;
  end;
  update public.vehicle_status set lat = 0, lng = 0 where vehicle_id = 1;
  if exists (select 1 from public.vehicle_status where vehicle_id = 1 and lat = 0) then
    raise exception 'FALLÓ 4i: dueño A pudo mover el bus';
  end if;
end $t$;
reset role;

-- 5. Dueño B no ve nada de la empresa A.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-00000000000b","role":"authenticated"}', true);
do $t$ begin
  if exists (select 1 from public.fleet_companies where name = 'Empresa A verificación') then
    raise exception 'FALLÓ 5a: dueño B ve la empresa A';
  end if;
  if exists (select 1 from public.fleet_vehicles) then raise exception 'FALLÓ 5b: dueño B ve buses'; end if;
  if exists (select 1 from public.fleet_terminal_events) then raise exception 'FALLÓ 5c: dueño B ve eventos'; end if;
  if exists (select 1 from public.drivers) then raise exception 'FALLÓ 5d: dueño B ve motoristas'; end if;
end $t$;
reset role;

-- 6. Un nombre con comillas se guarda tal cual (sin SQL dinámico) y el tope de 80 se cumple.
do $t$ begin
  insert into public.fleet_companies (name) values ('x''); drop table public.stops; --');
  if not exists (select 1 from public.fleet_companies where name = 'x''); drop table public.stops; --') then
    raise exception 'FALLÓ 6a: el nombre no se guardó tal cual';
  end if;
  begin
    insert into public.fleet_companies (name) values (repeat('a', 81));
    raise exception 'FALLÓ 6b: se aceptó un nombre de 81 letras';
  exception when check_violation then null;
  end;
end $t$;

select 'OK: todas las pruebas del panel de flota pasaron' as resultado;

rollback;
