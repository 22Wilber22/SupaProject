# Panel de flota

Panel para el dueño de una empresa de buses. Se abre en `/flota` (por ejemplo
https://cuantofalta-seven.vercel.app/flota) con una cuenta de empresa.

## Qué muestra
- **En vivo:** mapa con los buses de la empresa y su motorista, a partir del GPS que ya
  mandan los motoristas. Cada bus sale como En ruta, En terminal, Fuera del recorrido
  (a más de 300 m del trazado), Sin señal (más de 35 s sin posición) o Sin transmitir.
- **Vueltas de hoy:** vueltas completas por bus, con la hora de salida de cada una, el
  promedio de duración y la meta de 8 por día.

## Cómo se cuentan las vueltas
El servidor (trigger en `vehicle_status`) anota una **llegada** cuando el bus queda a
100 m o menos de la primera o la última parada de su ruta, y una **salida** cuando se
aleja más de 150 m de esa terminal. Una vuelta es ida y regreso: sale de una terminal,
llega a la otra y vuelve. El día se cuenta desde la medianoche de El Salvador.

Si el GPS salta más rápido que 120 km/h desde la última posición creíble, el servidor no
anota nada: así un GPS falso no puede «teletransportar» el bus a la terminal. Un GPS falso
que se mueve a velocidad normal no se puede detectar desde el servidor; el evento guarda la
fuente (`gps` o `sim`) y el nombre del motorista para revisarlo.

## Seguridad
- Un dueño solo lee su empresa, sus buses, sus llegadas y salidas y el nombre de sus
  motoristas (RLS en Supabase). Cambiar un id en el navegador no muestra otra empresa.
- Nadie escribe estas tablas desde la app; las llegadas y salidas las anota el servidor.
- Nombres y paradas se muestran como texto, nunca como HTML.

## Poner en marcha
1. Correr `supabase/panel-flota.sql` en el SQL Editor (después de `schema.sql`).
2. Opcional: correr `supabase/panel-flota-verify.sql`; termina en ROLLBACK y no deja nada.
3. Dar de alta la empresa, su dueño y sus buses con el paso 6 del final de `panel-flota.sql`.

## Plan de pago (apagado)
Prueba gratis y después un precio al mes por escalón, según los buses activos de la empresa. Por
encima del escalón más grande el precio es a convenir. Se cobra por transferencia; no hay pasarela de pago ni datos de tarjetas.

Hay dos interruptores, los dos apagados de fábrica:

| Interruptor | Dónde | Qué hace |
| --- | --- | --- |
| `VITE_PLAN_PAGO_FLOTA=true` | Vercel o `.env.local`, y volver a desplegar | El dueño ve su plan, su prueba y el monto del mes |
| `enforce_limits = true` | `fleet_plan_settings`, en el SQL Editor | Una empresa vencida deja de recibir sus buses, vueltas y motoristas |

La variable solo muestra u oculta: el código del navegador lo puede leer cualquiera. El corte de
verdad lo hace el RLS. La posición de los buses en `vehicle_status` sigue siendo pública, como
para los pasajeros.

### Encenderlo
1. Aplicar `supabase/panel-flota.sql` y luego `supabase/plan-flota.sql`. Opcional:
   `supabase/plan-flota-verify.sql`, que termina en ROLLBACK.
2. Revisar los precios en `fleet_plan_tiers` y la prueba en `fleet_plan_settings`. Los valores
   iniciales son **provisionales**: $25 hasta 5 buses y $50 hasta 20; prueba de 30 días con hasta
   3 buses.
3. Empezar la prueba de cada empresa: `select public.fleet_iniciar_prueba(<id>);`.
4. Poner `VITE_PLAN_PAGO_FLOTA=true` en Vercel y volver a desplegar.
5. Solo cuando se quiera cortar a las vencidas: `enforce_limits = true`. Hacerlo después del
   paso 4; si no, una empresa vencida vería el tablero vacío sin saber por qué.

Para apagarlo: `enforce_limits = false` y quitar la variable (o ponerla en `false`).

### Reglas
- **Marcar un pago:** `select public.fleet_marcar_pagado(<id>);` al recibir la transferencia. Un
  segundo valor son los meses. Si queda prueba o mes pagado, el mes nuevo cuenta desde que termine.
- **Bus activo:** transmitió al menos una vez en los últimos 30 días (`active_days`). También
  cuenta si usó el simulador.
- **Escalón:** el más chico donde caben los buses activos; cambia solo si cambia esa cuenta. Un
  precio acordado con una empresa (`agreed_monthly_cents`) manda sobre el escalón.
- **Sin prueba iniciada:** la empresa ve todo; no se corta hasta que se le venza una prueba o un pago.
- **El tope de buses de la prueba es informativo:** los buses los asigna a mano quien administra.
- Los demás comandos (cambiar precios, precio acordado con una empresa, corregir un pago) están al
  final de `supabase/plan-flota.sql`.
