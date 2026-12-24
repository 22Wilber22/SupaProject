-- Solo LOCAL: prueba de privacidad.sql con motoristas ficticios. Correr después de
-- schema.sql, datos-motoristas.sql, trayecto-102.sql y privacidad.sql.
-- Se detiene en el primer fallo; si llega al final imprime «TODO OK». Deshace todo al terminar.
\set ON_ERROR_STOP 1
begin;

create function pg_temp.entrar(p_user uuid, p_hace interval) returns void language plpgsql as $$
begin
  perform set_config('request.jwt.claim.sub', p_user::text, true);
  perform set_config('request.jwt.claims', case when p_hace is null then '' else
    jsonb_build_object('sub', p_user, 'amr', jsonb_build_array(jsonb_build_object(
      'method', 'password', 'timestamp', extract(epoch from now() - p_hace)::bigint)))::text end, true);
end $$;
create function pg_temp.debe_fallar(p_sql text, p_error text) returns void language plpgsql as $$
begin
  begin
    execute p_sql;
  exception when others then
    if sqlerrm !~ p_error then raise exception 'Falló distinto: % -> %', p_sql, sqlerrm; end if;
    return;
  end;
  raise exception 'Tenía que fallar: %', p_sql;
end $$;
create function pg_temp.igual(p_que text, p_real anyelement, p_esperado anyelement) returns void language plpgsql as $$
begin
  if p_real is distinct from p_esperado then
    raise exception '%: salió %, se esperaba %', p_que, p_real, p_esperado;
  end if;
end $$;
grant execute on all functions in schema pg_temp to anon, authenticated;

\set ana '\'11111111-1111-1111-1111-111111111111\''
\set beto '\'22222222-2222-2222-2222-222222222222\''
\set sinbus '\'33333333-3333-3333-3333-333333333333\''

insert into public.vehicle_trail (vehicle_id, lat, lng, recorded_at, recorded_by) values
  (1, 13.69, -89.21, now(), :ana), (1, 13.70, -89.21, now() - interval '40 days', :ana),
  (2, 13.69, -89.21, now(), :beto), (2, 13.70, -89.21, now() - interval '40 days', :beto);
update public.vehicle_status set lat = 13.69, lng = -89.21, is_active = true where vehicle_id in (1, 2);

-- Permiso de ubicación: cada quien lo suyo.
select pg_temp.entrar(:ana, '1 minute');
set local role authenticated;
insert into public.location_consents (notice_version) values ('2026-12-24');
insert into public.location_consents (notice_version) values ('2026-12-24') on conflict do nothing;
select pg_temp.debe_fallar($$insert into public.location_consents (notice_version, user_id) values ('2026-12-25', '22222222-2222-2222-2222-222222222222')$$, 'permission denied');
select pg_temp.debe_fallar($$insert into public.location_consents (notice_version, accepted_at) values ('2026-12-25', '2020-01-01')$$, 'permission denied');
select pg_temp.debe_fallar($$insert into public.location_consents (notice_version) values ('<script>')$$, 'check constraint');
select pg_temp.debe_fallar($$update public.location_consents set accepted_at = now()$$, 'permission denied');
reset role;
select pg_temp.entrar(:beto, '1 minute');
set local role authenticated;
select pg_temp.igual('beto no ve permisos ajenos', (select count(*) from public.location_consents), 0::bigint);
delete from public.location_consents;
insert into public.location_consents (notice_version) values ('2026-12-24');
reset role;
select pg_temp.igual('beto no borró el de ana', (select count(*) from public.location_consents), 2::bigint);
set local role anon;
select pg_temp.debe_fallar('select * from public.location_consents', 'permission denied');

-- Borrar cuenta: quién no puede.
select pg_temp.debe_fallar('select public.eliminar_mi_cuenta()', 'permission denied');
reset role;
select pg_temp.entrar(:ana, '6 minutes');
set local role authenticated;
select pg_temp.debe_fallar('select public.eliminar_mi_cuenta()', 'pedir_contrasena');
reset role;
select pg_temp.entrar(:ana, null);
set local role authenticated;
select pg_temp.debe_fallar('select public.eliminar_mi_cuenta()', 'pedir_contrasena');
select pg_temp.debe_fallar('select public.borrar_recorridos_viejos(1)', 'permission denied');
select pg_temp.debe_fallar($$delete from auth.users$$, 'permission denied');
reset role;
select set_config('request.jwt.claim.sub', '', true);
set local role authenticated;
select pg_temp.debe_fallar('select public.eliminar_mi_cuenta()', 'sin_sesion');
reset role;
select pg_temp.igual('nadie se borró', (select count(*) from auth.users), 3::bigint);

-- Ana borra su cuenta: se va lo suyo y nada de Beto.
select pg_temp.entrar(:ana, '1 minute');
set local role authenticated;
select public.eliminar_mi_cuenta();
reset role;
select pg_temp.igual('cuenta de ana', (select count(*) from auth.users where id = :ana), 0::bigint);
select pg_temp.igual('motorista ana', (select count(*) from public.drivers where user_id = :ana), 0::bigint);
select pg_temp.igual('recorridos de ana', (select count(*) from public.vehicle_trail where recorded_by = :ana), 0::bigint);
select pg_temp.igual('permiso de ana', (select count(*) from public.location_consents where user_id = :ana), 0::bigint);
select pg_temp.igual('última posición de ana', (select lat is null and lng is null and not is_active from public.vehicle_status where vehicle_id = 1), true);
select pg_temp.igual('el bus queda', (select count(*) from public.vehicles where id = 1), 1::bigint);
select pg_temp.igual('beto sigue', (select count(*) from public.drivers where user_id = :beto), 1::bigint);
select pg_temp.igual('recorridos de beto', (select count(*) from public.vehicle_trail where recorded_by = :beto), 2::bigint);
select pg_temp.igual('posición de beto', (select lat from public.vehicle_status where vehicle_id = 2), 13.69::float8);

-- Con el token viejo de Ana ya no se puede guardar nada.
set local role authenticated;
select pg_temp.debe_fallar($$insert into public.vehicle_trail (vehicle_id, lat, lng, recorded_at) values (1, 13.69, -89.21, now())$$, 'row-level security');
select pg_temp.debe_fallar($$insert into public.location_consents (notice_version) values ('2026-12-24')$$, 'foreign key');
reset role;

-- Cuenta sin bus asignado: también se puede borrar.
select pg_temp.entrar(:sinbus, '1 minute');
set local role authenticated;
select public.eliminar_mi_cuenta();
reset role;
select pg_temp.igual('cuenta sin bus', (select count(*) from auth.users where id = :sinbus), 0::bigint);

-- Plazo de los recorridos.
select pg_temp.debe_fallar('select public.borrar_recorridos_viejos(0)', '1 o más');
select pg_temp.debe_fallar('select public.borrar_recorridos_viejos(null)', '1 o más');
select pg_temp.igual('borrados a 30 días', public.borrar_recorridos_viejos(30), 1::bigint);
select pg_temp.igual('quedan recientes', (select count(*) from public.vehicle_trail), 1::bigint);

\echo TODO OK
rollback;
