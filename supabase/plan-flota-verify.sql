-- «¿Cuánto Falta?» — Verificación del plan de pago (plan-flota.sql)
-- Corre todo dentro de una transacción y al final hace ROLLBACK: no deja nada.
-- Si algo falla, se detiene con un error que dice qué prueba falló.
-- Necesita schema.sql, panel-flota.sql y plan-flota.sql. Usa la ruta 1.

begin;

insert into auth.users (id, email) values
  ('aaaaaaaa-0000-4000-8000-00000000001a', 'duenio-a-plan@example.invalid'),
  ('bbbbbbbb-0000-4000-8000-00000000001b', 'duenio-b-plan@example.invalid'),
  ('dddddddd-0000-4000-8000-00000000001d', 'motorista-plan@example.invalid');

insert into public.vehicles (id, route_id, public_label)
select 32100 + n, 1, 'Verificación plan ' || n from generate_series(1, 5) n;
insert into public.drivers (user_id, display_name, vehicle_id)
values ('dddddddd-0000-4000-8000-00000000001d', 'Motorista Plan', 32101);

create temp table _p (k text primary key, v bigint);
grant all on _p to authenticated, anon;
with a as (insert into public.fleet_companies (name) values ('Empresa A plan') returning id)
insert into _p select 'a', id from a;
with b as (insert into public.fleet_companies (name) values ('Empresa B plan') returning id)
insert into _p select 'b', id from b;

insert into public.fleet_members (company_id, user_id) values
  ((select v from _p where k = 'a'), 'aaaaaaaa-0000-4000-8000-00000000001a'),
  ((select v from _p where k = 'b'), 'bbbbbbbb-0000-4000-8000-00000000001b');
insert into public.fleet_vehicles (vehicle_id, company_id)
select 32100 + n, (select v from _p where k = 'a') from generate_series(1, 5) n;
insert into public.fleet_terminal_events (vehicle_id, stop_id, kind, source)
values (32101, (select min(id) from public.stops where route_id = 1), 'llegada', 'gps');

-- Cuatro buses transmitieron hace poco; el quinto, hace 40 días (no cuenta como activo).
insert into public.fleet_last_position (vehicle_id, lat, lng, seen_at)
select 32100 + n, 13.7, -89.2, now() - case when n = 5 then interval '40 days' else interval '1 hour' end
from generate_series(1, 5) n;

-- Valores conocidos, por si alguien ya cambió los ajustes (se deshace al final).
update public.fleet_plan_settings set trial_days = 30, active_days = 30;
delete from public.fleet_plan_tiers;
insert into public.fleet_plan_tiers (max_buses, name, monthly_cents)
values (3, 'Básico', 2500), (10, 'Mediano', 6000), (20, 'Grande', 10000);

-- 1. De fábrica los límites están apagados.
do $t$ begin
  if (select column_default from information_schema.columns
      where table_schema = 'public' and table_name = 'fleet_plan_settings'
        and column_name = 'enforce_limits') is distinct from 'false' then
    raise exception 'FALLÓ 1: enforce_limits no viene apagado';
  end if;
end $t$;
update public.fleet_plan_settings set enforce_limits = false;

-- 2. anon no puede leer el plan ni usar las funciones.
set local role anon;
do $t$ begin
  begin
    perform * from public.fleet_my_plan(1);
    raise exception 'FALLÓ 2a: anon pudo pedir un plan';
  exception when insufficient_privilege then null;
  end;
  begin
    perform 1 from public.fleet_plans;
    raise exception 'FALLÓ 2b: anon pudo leer fleet_plans';
  exception when insufficient_privilege then null;
  end;
end $t$;
reset role;

-- 3. Sin plan: la prueba no ha empezado. Con 4 buses activos cae en el escalón de hasta 10. Y el dueño no puede
--    leer las tablas, cambiar precios, encender límites ni marcarse como pagado.
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-00000000001a","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-00000000001a', true);
do $t$
declare r record; v_a bigint := (select v from _p where k = 'a');
begin
  select * into r from public.fleet_my_plan(v_a);
  if r.state is distinct from 'sin_empezar' or r.blocked is distinct from false
     or r.active_buses is distinct from 4 or r.tier_name is distinct from 'Mediano'
     or r.tier_max_buses is distinct from 10 or r.monthly_cents is distinct from 6000 then
    raise exception 'FALLÓ 3a: plan inesperado %', r;
  end if;
  if exists (select 1 from public.fleet_my_plan((select v from _p where k = 'b'))) then
    raise exception 'FALLÓ 3b: dueño A ve el plan de la empresa B';
  end if;
  begin
    perform 1 from public.fleet_plan_settings;
    raise exception 'FALLÓ 3c: el dueño leyó los ajustes';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.fleet_plan_tiers set monthly_cents = 0;
    raise exception 'FALLÓ 3h: el dueño cambió los precios';
  exception when insufficient_privilege then null;
  end;
  begin
    insert into public.fleet_plans (company_id, paid_until) values (v_a, '2099-01-01');
    raise exception 'FALLÓ 3d: el dueño se marcó como pagado';
  exception when insufficient_privilege then null;
  end;
  begin
    update public.fleet_plan_settings set enforce_limits = false;
    raise exception 'FALLÓ 3e: el dueño cambió los ajustes';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.fleet_marcar_pagado(v_a);
    raise exception 'FALLÓ 3f: el dueño usó fleet_marcar_pagado';
  exception when insufficient_privilege then null;
  end;
  begin
    perform public.fleet_iniciar_prueba(v_a);
    raise exception 'FALLÓ 3g: el dueño usó fleet_iniciar_prueba';
  exception when insufficient_privilege then null;
  end;
end $t$;
reset role;

-- 4. Escalones: justo en el máximo, sin buses activos, por encima del más grande y precio acordado.
do $t$
declare r record; v_a bigint := (select v from _p where k = 'a');
begin
  update public.fleet_plan_tiers set max_buses = 4 where max_buses = 3;
  select * into r from public.fleet_my_plan(v_a);
  if r.monthly_cents is distinct from 2500 then raise exception 'FALLÓ 4a: 4 buses en un escalón de 4 dio %', r; end if;

  update public.fleet_last_position set seen_at = seen_at - interval '60 days' where vehicle_id between 32101 and 32105;
  select * into r from public.fleet_my_plan(v_a);
  if r.active_buses <> 0 or r.monthly_cents is distinct from 2500 then raise exception 'FALLÓ 4b: sin buses activos dio %', r; end if;
  update public.fleet_last_position set seen_at = seen_at + interval '60 days' where vehicle_id between 32101 and 32105;

  update public.fleet_plan_tiers set max_buses = 2 where max_buses = 4;
  delete from public.fleet_plan_tiers where max_buses > 2;
  select * into r from public.fleet_my_plan(v_a);
  if r.state is null or r.monthly_cents is not null or r.tier_name is not null then
    raise exception 'FALLÓ 4c: por encima del escalón más grande dio %', r;
  end if;

  insert into public.fleet_plans (company_id, agreed_monthly_cents) values (v_a, 15000);
  select * into r from public.fleet_my_plan(v_a);
  if r.monthly_cents is distinct from 15000 or r.tier_name is not null then
    raise exception 'FALLÓ 4d: el precio acordado dio %', r;
  end if;
  delete from public.fleet_plans where company_id = v_a;
end $t$;

-- 5. Prueba y pago sin pasarela.
do $t$
declare r record; v_a bigint := (select v from _p where k = 'a'); v_hoy date := public.fleet_today();
begin
  if public.fleet_iniciar_prueba(v_a) <> v_hoy + 29 then raise exception 'FALLÓ 5a: la prueba no dura 30 días'; end if;
  select * into r from public.fleet_my_plan(v_a);
  if r.state <> 'prueba' or r.days_left <> 30 then raise exception 'FALLÓ 5b: %', r; end if;

  -- Pagar durante la prueba no le quita días: el mes cuenta desde que termina.
  if public.fleet_marcar_pagado(v_a) <> (v_hoy + 29 + interval '1 month')::date then
    raise exception 'FALLÓ 5c: el pago se comió días de prueba';
  end if;
  select * into r from public.fleet_my_plan(v_a);
  if r.state <> 'pagado' then raise exception 'FALLÓ 5d: %', r; end if;

  -- Último día de prueba: todavía cuenta. Al día siguiente, vencido.
  update public.fleet_plans set paid_until = null, trial_ends_on = v_hoy where company_id = v_a;
  select * into r from public.fleet_my_plan(v_a);
  if r.state <> 'prueba' or r.days_left <> 1 then raise exception 'FALLÓ 5e: %', r; end if;
  update public.fleet_plans set trial_ends_on = v_hoy - 1 where company_id = v_a;
  select * into r from public.fleet_my_plan(v_a);
  if r.state <> 'vencido' or r.blocked then raise exception 'FALLÓ 5f: %', r; end if;

  -- Vencido hace rato: el mes nuevo cuenta desde hoy.
  update public.fleet_plans set trial_ends_on = v_hoy - 90, paid_until = v_hoy - 60 where company_id = v_a;
  if public.fleet_marcar_pagado(v_a) <> (v_hoy - 1 + interval '1 month')::date then
    raise exception 'FALLÓ 5g: el pago tardío no cuenta desde hoy';
  end if;
  update public.fleet_plans set paid_until = v_hoy - 60 where company_id = v_a;

  begin
    perform public.fleet_marcar_pagado(v_a, 0);
    raise exception 'FALLÓ 5h: se aceptaron 0 meses';
  exception when raise_exception then
    if sqlerrm like 'FALLÓ%' then raise; end if;
  end;
end $t$;

-- 6. Empresa vencida con los límites APAGADOS: ve todo igual que antes.
set local role authenticated;
do $t$ begin
  if (select count(*) from public.fleet_vehicles) <> 5 then raise exception 'FALLÓ 6a: perdió buses con límites apagados'; end if;
  if (select count(*) from public.fleet_terminal_events) <> 1 then raise exception 'FALLÓ 6b: perdió vueltas'; end if;
  if (select count(*) from public.drivers) <> 1 then raise exception 'FALLÓ 6c: perdió motoristas'; end if;
end $t$;
reset role;

-- 7. Límites ENCENDIDOS: la vencida no recibe buses, vueltas ni motoristas, pero sí su plan.
update public.fleet_plan_settings set enforce_limits = true;
set local role authenticated;
do $t$
declare r record;
begin
  if exists (select 1 from public.fleet_vehicles) then raise exception 'FALLÓ 7a: la vencida ve buses'; end if;
  if exists (select 1 from public.fleet_terminal_events) then raise exception 'FALLÓ 7b: la vencida ve vueltas'; end if;
  if exists (select 1 from public.drivers) then raise exception 'FALLÓ 7c: la vencida ve motoristas'; end if;
  if not exists (select 1 from public.fleet_companies) then raise exception 'FALLÓ 7d: no ve ni su empresa'; end if;
  select * into r from public.fleet_my_plan((select v from _p where k = 'a'));
  if r.blocked is distinct from true then raise exception 'FALLÓ 7e: %', r; end if;
end $t$;
-- 7f. El motorista sigue viendo su propia fila.
select set_config('request.jwt.claims', '{"sub":"dddddddd-0000-4000-8000-00000000001d","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'dddddddd-0000-4000-8000-00000000001d', true);
do $t$ begin
  if (select count(*) from public.drivers) <> 1 then raise exception 'FALLÓ 7f: el motorista perdió su fila'; end if;
end $t$;
-- 7g. Otra empresa no puede averiguar si la A debe.
select set_config('request.jwt.claims', '{"sub":"bbbbbbbb-0000-4000-8000-00000000001b","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'bbbbbbbb-0000-4000-8000-00000000001b', true);
do $t$ begin
  if public.fleet_plan_allows((select v from _p where k = 'a')) then raise exception 'FALLÓ 7g'; end if;
  if exists (select 1 from public.fleet_vehicles) then raise exception 'FALLÓ 7h: dueño B ve buses de A'; end if;
end $t$;
reset role;

-- 8. Al marcar el pago, el dueño recupera todo al momento.
select public.fleet_marcar_pagado((select v from _p where k = 'a'));
set local role authenticated;
select set_config('request.jwt.claims', '{"sub":"aaaaaaaa-0000-4000-8000-00000000001a","role":"authenticated"}', true);
select set_config('request.jwt.claim.sub', 'aaaaaaaa-0000-4000-8000-00000000001a', true);
do $t$ begin
  if (select count(*) from public.fleet_vehicles) <> 5 then raise exception 'FALLÓ 8a: pagó y no ve sus buses'; end if;
  if (select count(*) from public.fleet_terminal_events) <> 1 then raise exception 'FALLÓ 8b: pagó y no ve sus vueltas'; end if;
end $t$;
reset role;

-- 9. Una empresa que todavía no empieza su prueba no queda cortada.
delete from public.fleet_plans where company_id = (select v from _p where k = 'a');
set local role authenticated;
do $t$ begin
  if (select count(*) from public.fleet_vehicles) <> 5 then raise exception 'FALLÓ 9: sin prueba iniciada quedó cortada'; end if;
end $t$;
reset role;

select 'OK: todas las pruebas del plan de pago pasaron' as resultado;

rollback;
