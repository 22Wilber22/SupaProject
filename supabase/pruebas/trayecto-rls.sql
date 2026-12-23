-- Solo LOCAL: prueba de permisos de vehicle_trail. Correr después de trayecto-102.sql.
-- Esperado: 3 = OK y todo lo demás DENIED.
\set ON_ERROR_STOP 0
-- helper
create or replace function pg_temp.try(sql text) returns text language plpgsql as $$
begin execute sql; return 'OK'; exception when others then return 'DENIED: '||sqlerrm; end $$;
set role anon;
select '1 anon insert' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,recorded_at) values (2,13.69,-89.21,now())$$);
select '2 anon select' t, pg_temp.try($$select * from vehicle_trail$$);
reset role;
set request.jwt.claim.sub = '22222222-2222-2222-2222-222222222222';
set role authenticated;
select '3 m2 own vehicle (expect OK)' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,accuracy_m,speed_mps,recorded_at) values (2,13.69,-89.21,8,4.2,now()), (2,13.691,-89.211,null,null,now()-interval '5 min')$$);
select '4 m2 other vehicle' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,recorded_at) values (1,13.69,-89.21,now())$$);
select '5 m2 out of SV' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,recorded_at) values (2,40.0,-89.21,now())$$);
select '6 m2 old time' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,recorded_at) values (2,13.69,-89.21,now()-interval '2 days')$$);
select '7 m2 future time' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,recorded_at) values (2,13.69,-89.21,now()+interval '1 hour')$$);
select '8 m2 spoof recorded_by' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,recorded_at,recorded_by) values (2,13.69,-89.21,now(),'11111111-1111-1111-1111-111111111111')$$);
select '9 m2 select' t, pg_temp.try($$select * from vehicle_trail$$);
select '10 m2 update' t, pg_temp.try($$update vehicle_trail set lat=13.7$$);
select '11 m2 delete' t, pg_temp.try($$delete from vehicle_trail$$);
select '12 m2 bad speed' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,speed_mps,recorded_at) values (2,13.69,-89.21,500,now())$$);
reset role;
set request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';
set role authenticated;
select '13 non-driver' t, pg_temp.try($$insert into vehicle_trail(vehicle_id,lat,lng,recorded_at) values (2,13.69,-89.21,now())$$);
reset role;
select '14 rows stored' t, count(*)::text, string_agg(distinct recorded_by::text, ',') from vehicle_trail;
