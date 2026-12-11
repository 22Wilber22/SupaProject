-- «¿Cuánto Falta?» — Script de verificación RLS, grants y trigger
-- Ejecuta todas las pruebas dentro de una subtransacción con rollback automático
-- para no dejar usuarios ni cambios de prueba persistidos.

create temp table if not exists _verify_results (
  test_no integer primary key,
  check_name text not null,
  passed boolean not null,
  detail text not null
);

truncate table _verify_results;

do $$
declare
  v_driver_id uuid := '11111111-1111-4111-8111-111111111111';
  v_other_id  uuid := '22222222-2222-4222-8222-222222222222';
  v_results   jsonb := '[]'::jsonb;
  v_count     integer;
  v_rows      integer;
  v_old_ts    timestamptz := '2020-01-01T00:00:00Z';
  v_new_ts    timestamptz;
  v_sqlstate  text;
  v_sqlerrm   text;
  v_item      jsonb;
begin
  begin
    -- Fixture temporal (se revierte al salir de este bloque)
    insert into auth.users (id, instance_id, aud, role, email)
    values (
      v_driver_id,
      '00000000-0000-0000-0000-000000000000',
      'authenticated',
      'authenticated',
      'driver-verify@example.invalid'
    );

    insert into public.drivers (user_id, display_name, vehicle_id)
    values (v_driver_id, 'Motorista Verificación', 1);

    -- Forzar timestamp antiguo deshabilitando momentáneamente el trigger
    alter table public.vehicle_status disable trigger trg_vehicle_status_updated_at;
    update public.vehicle_status
      set updated_at = v_old_ts, is_active = false, lat = null, lng = null, source = 'gps'
      where vehicle_id = 1;
    alter table public.vehicle_status enable trigger trg_vehicle_status_updated_at;

    -- 1a. anon puede leer vehicle_status
    perform set_config('request.jwt.claims', '{"role":"anon"}', true);
    set local role anon;
    select count(*) into v_count from public.vehicle_status;
    reset role;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'test_no', 1,
      'check_name', 'anon lee vehicle_status',
      'passed', v_count = 1,
      'detail', format('filas=%s', v_count)
    ));

    -- 1b. anon NO puede actualizar vehicle_status (0 filas o error 42501)
    begin
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      set local role anon;
      update public.vehicle_status set is_active = true where vehicle_id = 1;
      get diagnostics v_rows = row_count;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 2,
        'check_name', 'anon no actualiza vehicle_status',
        'passed', v_rows = 0,
        'detail', format('filas_actualizadas=%s', v_rows)
      ));
    exception when insufficient_privilege then
      v_sqlstate := sqlstate;
      v_sqlerrm := sqlerrm;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 2,
        'check_name', 'anon no actualiza vehicle_status',
        'passed', true,
        'detail', format('bloqueado [%s]: %s', v_sqlstate, v_sqlerrm)
      ));
    end;

    -- 2. anon no ve filas de drivers (incluso con 1 fila real en la tabla)
    begin
      perform set_config('request.jwt.claims', '{"role":"anon"}', true);
      set local role anon;
      select count(*) into v_count from public.drivers;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 3,
        'check_name', 'anon no ve filas de drivers',
        'passed', v_count = 0,
        'detail', format('filas=%s', v_count)
      ));
    exception when insufficient_privilege then
      v_sqlstate := sqlstate;
      v_sqlerrm := sqlerrm;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 3,
        'check_name', 'anon no ve filas de drivers',
        'passed', true,
        'detail', format('bloqueado [%s]: %s', v_sqlstate, v_sqlerrm)
      ));
    end;

    -- 3. authenticated sin fila en drivers actualiza 0 filas
    perform set_config(
      'request.jwt.claims',
      json_build_object('role', 'authenticated', 'sub', v_other_id::text)::text,
      true
    );
    set local role authenticated;
    update public.vehicle_status set is_active = true where vehicle_id = 1;
    get diagnostics v_rows = row_count;
    reset role;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'test_no', 4,
      'check_name', 'authenticated sin fila en drivers actualiza 0 filas',
      'passed', v_rows = 0,
      'detail', format('filas_actualizadas=%s', v_rows)
    ));

    -- 4. motorista asignado actualiza su fila y updated_at cambia a la hora del servidor
    perform set_config(
      'request.jwt.claims',
      json_build_object('role', 'authenticated', 'sub', v_driver_id::text)::text,
      true
    );
    set local role authenticated;
    update public.vehicle_status
      set lat = 13.7005, lng = -89.2330, source = 'sim', is_active = true
      where vehicle_id = 1
      returning updated_at into v_new_ts;
    get diagnostics v_rows = row_count;
    reset role;
    v_results := v_results || jsonb_build_array(jsonb_build_object(
      'test_no', 5,
      'check_name', 'motorista asignado actualiza y trigger fuerza updated_at=now()',
      'passed', (v_rows = 1 and v_new_ts > v_old_ts and v_new_ts >= now() - interval '1 minute'),
      'detail', format('filas=%s, old=%s, new=%s', v_rows, v_old_ts, v_new_ts)
    ));

    -- 5a. motorista NO puede modificar updated_at explícitamente
    begin
      perform set_config(
        'request.jwt.claims',
        json_build_object('role', 'authenticated', 'sub', v_driver_id::text)::text,
        true
      );
      set local role authenticated;
      update public.vehicle_status set updated_at = '2000-01-01T00:00:00Z' where vehicle_id = 1;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 6,
        'check_name', 'motorista no puede cambiar updated_at',
        'passed', false,
        'detail', 'update sobre updated_at no falló como se esperaba'
      ));
    exception when insufficient_privilege then
      v_sqlstate := sqlstate;
      v_sqlerrm := sqlerrm;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 6,
        'check_name', 'motorista no puede cambiar updated_at',
        'passed', true,
        'detail', format('bloqueado [%s]: %s', v_sqlstate, v_sqlerrm)
      ));
    end;

    -- 5b. motorista NO puede modificar vehicle_id
    begin
      perform set_config(
        'request.jwt.claims',
        json_build_object('role', 'authenticated', 'sub', v_driver_id::text)::text,
        true
      );
      set local role authenticated;
      update public.vehicle_status set vehicle_id = 2 where vehicle_id = 1;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 7,
        'check_name', 'motorista no puede cambiar vehicle_id',
        'passed', false,
        'detail', 'update sobre vehicle_id no falló como se esperaba'
      ));
    exception when insufficient_privilege then
      v_sqlstate := sqlstate;
      v_sqlerrm := sqlerrm;
      reset role;
      v_results := v_results || jsonb_build_array(jsonb_build_object(
        'test_no', 7,
        'check_name', 'motorista no puede cambiar vehicle_id',
        'passed', true,
        'detail', format('bloqueado [%s]: %s', v_sqlstate, v_sqlerrm)
      ));
    end;

    -- Revertir todo el fixture y cambios de prueba
    raise exception using errcode = 'P0001', message = '__verify_rollback__';
  exception
    when sqlstate 'P0001' then
      if sqlerrm <> '__verify_rollback__' then
        raise;
      end if;
  end;

  for v_item in select * from jsonb_array_elements(v_results) loop
    insert into _verify_results (test_no, check_name, passed, detail)
    values (
      (v_item->>'test_no')::integer,
      v_item->>'check_name',
      (v_item->>'passed')::boolean,
      v_item->>'detail'
    );
  end loop;
end
$$;

select test_no, check_name, passed, detail
from _verify_results
order by test_no;
