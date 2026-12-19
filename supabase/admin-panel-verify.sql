-- «¿Cuánto Falta?» — Verificación del panel admin (admin-panel.sql)
-- Corre todo dentro de una transacción y al final hace ROLLBACK:
-- no deja usuarios, rutas ni paradas de prueba.
-- Si algo falla, se detiene con un error que dice qué prueba falló.

begin;

-- Fixture: un admin y un usuario normal (se revierten al final).
insert into auth.users (id, instance_id, aud, role, email) values
  ('aaaaaaaa-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'admin-verify@example.invalid'),
  ('bbbbbbbb-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'normal-verify@example.invalid');
insert into public.admins (user_id) values ('aaaaaaaa-0000-4000-8000-000000000001');

create temp table _ids (k text primary key, v smallint);
grant all on _ids to authenticated, anon;

-- 1. anon no puede escribir rutas.
set local role anon;
do $t$ begin
  begin
    insert into public.routes (name, direction, path) values ('x', 'y', '[[0,0],[1,1]]');
    raise exception 'FALLÓ 1: anon pudo insertar una ruta';
  exception when insufficient_privilege then null;
  end;
end $t$;
reset role;

-- 2. Usuario normal: is_admin() = false, no puede insertar ni usar la función.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-000000000002","role":"authenticated"}', true);
do $t$ begin
  if public.is_admin() then raise exception 'FALLÓ 2a: usuario normal es admin'; end if;
  begin
    insert into public.routes (name, direction, path) values ('x', 'y', '[[0,0],[1,1]]');
    raise exception 'FALLÓ 2b: usuario normal pudo insertar una ruta';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.admin_guardar_ruta('{"name":"x","direction":"y","path":[[0,0],[1,1]]}', '[]');
    raise exception 'FALLÓ 2c: usuario normal pudo usar admin_guardar_ruta';
  exception when insufficient_privilege then null;
  end;
  update public.stops set name = 'hackeada';
  if exists (select 1 from public.stops where name = 'hackeada') then
    raise exception 'FALLÓ 2d: usuario normal pudo editar paradas';
  end if;
end $t$;
reset role;

-- 3. Admin: crea una ruta nueva con 3 paradas.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-000000000001","role":"authenticated"}', true);
do $t$
declare v_id smallint; v_count int;
begin
  if not public.is_admin() then raise exception 'FALLÓ 3a: el admin no es admin'; end if;
  v_id := public.admin_guardar_ruta(
    '{"name":"Ruta verificación","direction":"Ida","path":[[13.70,-89.20],[13.71,-89.21]]}',
    '[{"name":"A","lat":13.70,"lng":-89.20},{"name":"B","lat":13.705,"lng":-89.205},{"name":"C","lat":13.71,"lng":-89.21}]'
  );
  insert into _ids values ('ruta', v_id);
  select count(*) into v_count from public.stops where route_id = v_id;
  if v_count <> 3 then raise exception 'FALLÓ 3b: esperaba 3 paradas, hay %', v_count; end if;
end $t$;

-- 4. Admin: invierte el orden, renombra y quita B. Los ids de A y C se conservan.
do $t$
declare v_id smallint := (select v from _ids where k = 'ruta');
        v_a smallint; v_c smallint; v_names text;
begin
  select id into v_a from public.stops where route_id = v_id and name = 'A';
  select id into v_c from public.stops where route_id = v_id and name = 'C';
  perform public.admin_guardar_ruta(
    jsonb_build_object('id', v_id, 'name', 'Ruta verificación', 'direction', 'Vuelta',
                       'path', '[[13.71,-89.21],[13.70,-89.20]]'::jsonb),
    jsonb_build_array(
      jsonb_build_object('id', v_c, 'name', 'C2', 'lat', 13.71, 'lng', -89.21),
      jsonb_build_object('id', v_a, 'name', 'A2', 'lat', 13.70, 'lng', -89.20)
    )
  );
  select string_agg(id::text || ':' || seq || ':' || name, ',' order by seq) into v_names
  from public.stops where route_id = v_id;
  if v_names <> v_c || ':1:C2,' || v_a || ':2:A2' then
    raise exception 'FALLÓ 4: orden o ids incorrectos: %', v_names;
  end if;
end $t$;

-- 5. Entradas raras: se rechazan con 22023 y no se guarda nada.
do $t$
declare
  v_ok constant text := '[[13.70,-89.20],[13.71,-89.21]]';
  v_casos text[][] := array[
    -- [qué prueba, p_route, p_stops]
    ['5a ruta sin nombre', '{"name":" ","direction":"y","path":' || v_ok || '}', '[]'],
    ['5b trazado de un punto', '{"name":"x","direction":"y","path":[[13.7,-89.2]]}', '[]'],
    ['5c nombre de 81 letras', '{"name":"' || repeat('a', 81) || '","direction":"y","path":' || v_ok || '}', '[]'],
    ['5d punto fuera de El Salvador', '{"name":"x","direction":"y","path":[[0,0],[1,1]]}', '[]'],
    ['5e coordenada como texto', '{"name":"x","direction":"y","path":[["13.7",-89.2],[13.71,-89.21]]}', '[]'],
    ['5f punto con 3 valores', '{"name":"x","direction":"y","path":[[13.7,-89.2,1],[13.71,-89.21]]}', '[]'],
    ['5g trazado que no es lista', '{"name":"x","direction":"y","path":"[[13.7,-89.2]]"}', '[]'],
    ['5h id de ruta como texto', '{"id":"1; drop table public.routes","name":"x","direction":"y","path":' || v_ok || '}', '[]'],
    ['5i parada sin nombre', '{"name":"x","direction":"y","path":' || v_ok || '}', '[{"name":"","lat":13.7,"lng":-89.2}]'],
    ['5j parada fuera del país', '{"name":"x","direction":"y","path":' || v_ok || '}', '[{"name":"p","lat":40.4,"lng":-3.7}]'],
    ['5k parada con lat NaN', '{"name":"x","direction":"y","path":' || v_ok || '}', '[{"name":"p","lat":"NaN","lng":-89.2}]'],
    ['5l parada con id texto', '{"name":"x","direction":"y","path":' || v_ok || '}', '[{"id":"abc","name":"p","lat":13.7,"lng":-89.2}]'],
    ['5m paradas que no son lista', '{"name":"x","direction":"y","path":' || v_ok || '}', '{"name":"p"}'],
    ['5n parada que no es objeto', '{"name":"x","direction":"y","path":' || v_ok || '}', '["p"]']
  ];
  v_antes int := (select count(*) from public.routes);
  i int;
begin
  for i in 1 .. array_length(v_casos, 1) loop
    begin
      perform public.admin_guardar_ruta(v_casos[i][2]::jsonb, v_casos[i][3]::jsonb);
      raise exception 'FALLÓ %: se guardó', v_casos[i][1];
    exception when invalid_parameter_value then null;
    end;
  end loop;
  if (select count(*) from public.routes) <> v_antes then
    raise exception 'FALLÓ 5: quedó una ruta a medias';
  end if;
end $t$;

-- 5z. Un nombre con comillas y SQL se guarda tal cual, como texto.
do $t$
declare v_id smallint; v_nombre constant text := $n$'); drop table public.routes; --<script>alert(1)</script>$n$;
begin
  v_id := public.admin_guardar_ruta(
    jsonb_build_object('name', v_nombre, 'direction', 'Ida',
                       'path', '[[13.70,-89.20],[13.71,-89.21]]'::jsonb),
    jsonb_build_array(jsonb_build_object('name', v_nombre, 'lat', 13.70, 'lng', -89.20))
  );
  if (select name from public.routes where id = v_id) <> v_nombre
     or (select name from public.stops where route_id = v_id) <> v_nombre then
    raise exception 'FALLÓ 5z: el nombre no se guardó tal cual';
  end if;
  perform public.admin_borrar_ruta(v_id);
end $t$;

-- 6. No deja borrar una ruta con micros; sí la nueva.
do $t$
declare v_id smallint := (select v from _ids where k = 'ruta');
begin
  begin
    perform public.admin_borrar_ruta((select route_id from public.vehicles order by id limit 1));
    raise exception 'FALLÓ 6a: borró una ruta con micros';
  exception when foreign_key_violation then null;
  end;
  perform public.admin_borrar_ruta(v_id);
  if exists (select 1 from public.routes where id = v_id)
     or exists (select 1 from public.stops where route_id = v_id) then
    raise exception 'FALLÓ 6b: la ruta o sus paradas siguen ahí';
  end if;
end $t$;
reset role;

select 'Panel admin: todas las pruebas pasaron' as resultado;

rollback;
