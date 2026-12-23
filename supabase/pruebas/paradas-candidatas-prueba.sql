-- Solo LOCAL: prueba de paradas candidatas. Correr después de trayecto-102.sql y paradas-candidatas.sql.
\set ON_ERROR_STOP 1
create or replace function pg_temp.try(sql text) returns text language plpgsql as $f$
begin execute sql; return 'OK'; exception when others then return 'DENIED: '||sqlerrm; end $f$;
-- Candidatas de la ruta 2 cargadas en desorden (La Ceiba, Cementerio, Terminal, semáforo).
insert into public.stop_candidates (route_id, lat, lng, visits, avg_seconds, kind) values
  (2, 13.682290, -89.242270, 1, 420, 'terminal'),
  (2, 13.695238, -89.200547, 1, 45, 'parada'),
  (2, 13.692990, -89.219309, 2, 30, 'parada'),
  (2, 13.691730, -89.211902, 1, 18, 'parada');
select 'nombre obligatorio' t, pg_temp.try($q$update public.stop_candidates set status='confirmada' where id = 1$q$);
update public.stop_candidates set status='confirmada', name='La Ceiba de Guadalupe' where lng = -89.242270;
update public.stop_candidates set status='confirmada', name='Cementerio de Los Ilustres' where lng = -89.200547;
update public.stop_candidates set status='confirmada', name='  Terminal de Occidente ' where lng = -89.219309;
update public.stop_candidates set status='descartada' where lng = -89.211902;
select 'estado inválido' t, pg_temp.try($q$update public.stop_candidates set status='otro' where id = 1$q$);
select 'fuera del país' t, pg_temp.try($q$insert into public.stop_candidates (route_id, lat, lng) values (2, 40, -89.2)$q$);
set role authenticated;
select 'app lee' t, pg_temp.try($q$select * from public.stop_candidates$q$);
select 'app carga' t, pg_temp.try($q$select public.cargar_paradas_confirmadas(2::smallint)$q$);
reset role;
set role anon;
select 'anon lee' t, pg_temp.try($q$select * from public.stop_candidates$q$);
reset role;
select 'cargadas' t, public.cargar_paradas_confirmadas(2::smallint)::text;
select 'otra vez' t, public.cargar_paradas_confirmadas(2::smallint)::text;
select 'paradas ruta 2' t, string_agg(seq || ':' || name, ' | ' order by seq) from public.stops where route_id = 2;
select 'paradas ruta 1 intactas' t, string_agg(seq || ':' || id, ' ' order by seq) from public.stops where route_id = 1;
select 'candidatas' t, string_agg(status || coalesce('->' || stop_id, ''), ' ' order by id) from public.stop_candidates;
-- Una candidata nueva en medio de la ruta 1 se ordena entre sus paradas.
insert into public.stop_candidates (route_id, lat, lng, status, name) values (1, 13.69975, -89.2225, 'confirmada', 'Entre 3 y 4');
select 'cargada ruta 1' t, public.cargar_paradas_confirmadas(1::smallint)::text;
select 'paradas ruta 1' t, string_agg(seq || ':' || id, ' ' order by seq) from public.stops where route_id = 1;
