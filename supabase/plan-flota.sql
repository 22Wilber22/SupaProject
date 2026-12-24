-- «¿Cuánto Falta?» — Plan de pago del panel de flota: prueba gratis, escalones de precio y límites
-- NO APLICADO. Correr en el SQL Editor de Supabase solo con el visto bueno del dueño.
-- Va después de panel-flota.sql. Corre en una transacción y se puede correr dos veces.
--
-- Qué hace:
--   1. fleet_plan_tiers: escalones de precio (nombre, máximo de buses, precio al mes).
--      fleet_plan_settings: una sola fila con los días de prueba y los límites.
--      Los valores son PROVISIONALES: se cambian con un update (paso 6), sin tocar código.
--   2. fleet_plans: hasta cuándo dura la prueba de cada empresa y hasta cuándo pagó.
--   3. fleet_my_plan(): lo que el dueño ve de su plan en el panel.
--   4. Límite: con enforce_limits = true, una empresa vencida deja de recibir sus buses,
--      vueltas y motoristas. Viene en false: al aplicar este archivo nadie pierde acceso.
--   5. fleet_iniciar_prueba() y fleet_marcar_pagado(): se corren a mano en el SQL Editor
--      cuando llega la transferencia. No hay pasarela de pago ni datos de tarjetas.
--
-- Seguridad: sin SQL dinámico; las funciones security definer tienen search_path vacío.
-- Desde la app no se puede leer ni escribir ninguna de estas tablas, ni marcarse como pagado.

begin;

-- =============================================================================
-- 1. ESCALONES DE PRECIO Y AJUSTES
-- =============================================================================

-- A cada empresa le toca el escalón más chico donde caben sus buses activos.
-- Si tiene más buses que el escalón más grande, el precio es «a convenir».
create table if not exists public.fleet_plan_tiers (
  max_buses integer primary key check (max_buses between 1 and 1000),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  monthly_cents integer not null check (monthly_cents between 0 and 1000000)
);

-- Solo si está vacía: volver a correr el archivo no revive un escalón borrado ni pisa precios.
insert into public.fleet_plan_tiers (max_buses, name, monthly_cents)
select v.max_buses, v.name, v.monthly_cents
from (values (5, 'Básico', 2500), (20, 'Completo', 5000))
  as v (max_buses, name, monthly_cents)
where not exists (select 1 from public.fleet_plan_tiers);

-- Una sola fila.
create table if not exists public.fleet_plan_settings (
  id boolean primary key default true check (id),
  -- false = se puede mostrar el plan, pero nadie pierde acceso por vencerse.
  enforce_limits boolean not null default false,
  trial_days integer not null default 30 check (trial_days between 1 and 365),
  -- Informativo: los buses de una empresa los asigna a mano quien administra la app.
  trial_max_buses integer not null default 3 check (trial_max_buses between 1 and 1000),
  -- Un bus cuenta como activo si transmitió en los últimos N días.
  active_days integer not null default 30 check (active_days between 1 and 365)
);

insert into public.fleet_plan_settings (id) values (true) on conflict (id) do nothing;

-- =============================================================================
-- 2. PLAN DE CADA EMPRESA
-- =============================================================================

-- El estado no se guarda: sale de las fechas, así no hace falta una tarea que lo actualice.
-- Una empresa sin fila todavía no empezó su prueba.
create table if not exists public.fleet_plans (
  company_id bigint primary key references public.fleet_companies (id) on delete cascade,
  -- Último día incluido, en fecha de El Salvador.
  trial_ends_on date null,
  paid_until date null,
  -- Precio al mes acordado con esta empresa; vacío = el de su escalón.
  agreed_monthly_cents integer null check (agreed_monthly_cents between 0 and 1000000)
);

-- =============================================================================
-- 3. ESTADO DEL PLAN
-- =============================================================================

create or replace function public.fleet_today()
returns date
language sql
stable
set search_path = ''
as $$
  select (pg_catalog.now() at time zone 'America/El_Salvador')::date;
$$;

create or replace function public.fleet_plan_state(p_trial_ends_on date, p_paid_until date)
returns text
language sql
stable
set search_path = ''
as $$
  select case
    when p_paid_until >= public.fleet_today() then 'pagado'
    when p_trial_ends_on >= public.fleet_today() then 'prueba'
    when p_paid_until is null and p_trial_ends_on is null then 'sin_empezar'
    else 'vencido'
  end;
$$;

revoke execute on function public.fleet_today() from public, anon, authenticated;
revoke execute on function public.fleet_plan_state(date, date) from public, anon, authenticated;

-- ¿La cuenta que llama puede ver los datos de esta empresa? Con los límites apagados, siempre
-- sí (el RLS de panel-flota.sql sigue filtrando por empresa). Con los límites encendidos, solo
-- si la empresa es suya y no está vencida; así tampoco sirve para averiguar si otra debe.
create or replace function public.fleet_plan_allows(p_company_id bigint)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select not (select s.enforce_limits from public.fleet_plan_settings s)
    or (
      p_company_id in (select public.fleet_my_company_ids())
      and not exists (
        select 1 from public.fleet_plans p
        where p.company_id = p_company_id
          and public.fleet_plan_state(p.trial_ends_on, p.paid_until) = 'vencido'
      )
    );
$$;

revoke execute on function public.fleet_plan_allows(bigint) from public, anon;
grant execute on function public.fleet_plan_allows(bigint) to authenticated;

-- El plan de una empresa de la cuenta que llama. Si la empresa no es suya, no devuelve nada.
create or replace function public.fleet_my_plan(p_company_id bigint)
returns table (
  state text,
  blocked boolean,
  trial_ends_on date,
  paid_until date,
  days_left integer,
  active_buses integer,
  -- Vacíos si el precio es acordado o a convenir.
  tier_name text,
  tier_max_buses integer,
  -- Vacío = a convenir.
  monthly_cents integer,
  trial_days integer,
  trial_max_buses integer,
  active_days integer
)
language sql
stable
security definer
set search_path = ''
as $$
  select
    x.state,
    x.state = 'vencido' and s.enforce_limits,
    p.trial_ends_on,
    p.paid_until,
    case x.state
      when 'pagado' then p.paid_until - public.fleet_today() + 1
      when 'prueba' then p.trial_ends_on - public.fleet_today() + 1
      else 0
    end,
    b.active_buses,
    t.name,
    t.max_buses,
    coalesce(p.agreed_monthly_cents, t.monthly_cents),
    s.trial_days,
    s.trial_max_buses,
    s.active_days
  from public.fleet_companies c
  cross join public.fleet_plan_settings s
  left join public.fleet_plans p on p.company_id = c.id
  cross join lateral (
    select public.fleet_plan_state(p.trial_ends_on, p.paid_until) as state
  ) x
  cross join lateral (
    select count(*)::integer as active_buses
    from public.fleet_vehicles fv
    join public.fleet_last_position lp on lp.vehicle_id = fv.vehicle_id
    where fv.company_id = c.id
      and lp.seen_at >= pg_catalog.now() - pg_catalog.make_interval(days => s.active_days)
  ) b
  left join lateral (
    select ft.name, ft.max_buses, ft.monthly_cents
    from public.fleet_plan_tiers ft
    where ft.max_buses >= b.active_buses
      and p.agreed_monthly_cents is null
    order by ft.max_buses
    limit 1
  ) t on true
  where c.id = p_company_id
    and c.id in (select public.fleet_my_company_ids());
$$;

revoke execute on function public.fleet_my_plan(bigint) from public, anon;
grant execute on function public.fleet_my_plan(bigint) to authenticated;

-- =============================================================================
-- 4. RLS Y PERMISOS
-- =============================================================================

-- Sin políticas: nadie las lee ni las escribe desde la app.
alter table public.fleet_plan_tiers enable row level security;
alter table public.fleet_plan_settings enable row level security;
alter table public.fleet_plans enable row level security;
revoke all on public.fleet_plan_tiers, public.fleet_plan_settings, public.fleet_plans
  from anon, authenticated;

-- Política restrictiva: se suma a las de panel-flota.sql, no las reemplaza. Las vueltas y los
-- motoristas se leen a través de fleet_vehicles, así que este límite los cubre también.
drop policy if exists fleet_vehicles_plan_vigente on public.fleet_vehicles;
create policy fleet_vehicles_plan_vigente
  on public.fleet_vehicles
  as restrictive
  for select
  to authenticated
  using (public.fleet_plan_allows(company_id));

-- =============================================================================
-- 5. MARCAR UNA EMPRESA EN PRUEBA O PAGADA (solo desde el SQL Editor)
-- =============================================================================

-- Empieza (o vuelve a empezar) la prueba hoy. Devuelve el último día de prueba.
create or replace function public.fleet_iniciar_prueba(p_company_id bigint, p_dias integer default null)
returns date
language plpgsql
set search_path = ''
as $$
declare
  v_dias integer := coalesce(p_dias, (select s.trial_days from public.fleet_plan_settings s));
  v_fin date;
begin
  if v_dias not between 1 and 365 then
    raise exception 'Los días de prueba van de 1 a 365.';
  end if;
  insert into public.fleet_plans as p (company_id, trial_ends_on)
  values (p_company_id, public.fleet_today() + v_dias - 1)
  on conflict (company_id) do update set trial_ends_on = excluded.trial_ends_on
  returning p.trial_ends_on into v_fin;
  return v_fin;
end;
$$;

-- Suma meses pagados. Si todavía le queda prueba o mes pagado, cuenta desde que terminen;
-- si ya venció, cuenta desde hoy. Devuelve el último día pagado.
create or replace function public.fleet_marcar_pagado(p_company_id bigint, p_meses integer default 1)
returns date
language plpgsql
set search_path = ''
as $$
declare
  v_fin date;
begin
  if p_meses is null or p_meses not between 1 and 24 then
    raise exception 'Los meses pagados van de 1 a 24.';
  end if;
  insert into public.fleet_plans (company_id) values (p_company_id)
  on conflict (company_id) do nothing;
  update public.fleet_plans p
  set paid_until = (
    greatest(p.paid_until, p.trial_ends_on, public.fleet_today() - 1)
    + pg_catalog.make_interval(months => p_meses)
  )::date
  where p.company_id = p_company_id
  returning p.paid_until into v_fin;
  return v_fin;
end;
$$;

revoke execute on function public.fleet_iniciar_prueba(bigint, integer) from public, anon, authenticated;
revoke execute on function public.fleet_marcar_pagado(bigint, integer) from public, anon, authenticated;

commit;

-- =============================================================================
-- 6. USO DIARIO (manual, aparte)
-- =============================================================================
-- Ver las empresas y su plan:
--   select c.id, c.name, p.trial_ends_on, p.paid_until,
--          public.fleet_plan_state(p.trial_ends_on, p.paid_until) as estado
--   from public.fleet_companies c left join public.fleet_plans p on p.company_id = c.id;
--
-- Empezar la prueba de la empresa 1:            select public.fleet_iniciar_prueba(1);
-- Llegó la transferencia de un mes:             select public.fleet_marcar_pagado(1);
-- Pagó tres meses:                              select public.fleet_marcar_pagado(1, 3);
-- Corregir un pago marcado por error:
--   update public.fleet_plans set paid_until = null where company_id = 1;
--
-- Los precios van en centavos.
-- Ver los escalones:
--   select * from public.fleet_plan_tiers order by max_buses;
-- Cambiar el precio del escalón de hasta 20 buses a $60:
--   update public.fleet_plan_tiers set monthly_cents = 6000 where max_buses = 20;
-- Que el primer escalón llegue a 8 buses en vez de 5:
--   update public.fleet_plan_tiers set max_buses = 8 where max_buses = 5;
-- Agregar un escalón de hasta 40 buses a $90:
--   insert into public.fleet_plan_tiers (max_buses, name, monthly_cents) values (40, 'Extra', 9000);
-- Precio acordado solo con la empresa 1 (empezar antes su prueba o su pago), p. ej. $75:
--   update public.fleet_plans set agreed_monthly_cents = 7500 where company_id = 1;
-- Cambiar la prueba a 15 días y 5 buses:
--   update public.fleet_plan_settings set trial_days = 15, trial_max_buses = 5;
--
-- Encender el corte a empresas vencidas (apagarlo: poner false):
--   update public.fleet_plan_settings set enforce_limits = true;
