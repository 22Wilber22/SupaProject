# Prueba de carga: 1000 buses y 1000 pasajeros

Medido el 18-12-2026 contra **Supabase local** (CLI 3.7.0, PostgreSQL 17, PostgREST v16.8) en una máquina de 4 núcleos y 16 GB, con `supabase/schema.sql` de main (a25acf9). **No se corrió contra producción.** El generador de carga corrió en la misma máquina y nunca fue el cuello de botella (retraso de su event loop p99 ≈ 24 ms).

Cómo se corre: [`scripts/carga/README.md`](../scripts/carga/README.md).

## En una frase

Mandar GPS y cargar rutas aguanta 1000 buses y 1000 pasajeros sin errores; lo que no aguanta es el **aviso en vivo** (`postgres_changes`): con 1000 pasajeros escuchando, cada uno recibe solo 1 de cada 4 a 10 posiciones, con 1,5 a 3 s de retraso.

## Resultados

Buses mandando GPS cada 3 s, 60 s medidos con todos conectados (rampa de 30 s). Topes de Realtime subidos a 5000 conexiones y 10 000 mensajes/s para medir la app y no el plan. Latencias en ms como p50 / p95 / p99.

| Buses | Pasajeros | GPS/s logrados | `update` GPS | Carga inicial pasajero | Posiciones que llegan | GPS → pasajero |
| --- | --- | --- | --- | --- | --- | --- |
| 1000 | 0 | 333 de 333 | 3 / 7 / 10 | – | – | – |
| 1000 | 50 | 334 de 333 | 4 / 11 / 27 | 44 / 166 / 290 | 100 % | 496 / 2583 / 2899 |
| 1000 | 100 | 334 de 333 | 4 / 10 / 19 | 48 / 457 / 581 | 63 % | 1475 / 2908 / 3173 |
| 1000 | 200 | 334 de 333 | 4 / 9 / 22 | 43 / 325 / 492 | 45 % | 1580 / 2916 / 3143 |
| 1000 | 500 | 334 de 333 | 4 / 10 / 24 | 53 / 409 / 585 | 20 % | 1354 / 2902 / 3000 |
| **1000** | **1000** | **334 de 333** | **4 / 9 / 20** | **107 / 702 / 872** | **10 %** | **1514 / 2855 / 2975** |
| 1000 | 1000 (todos al mismo bus) | 333 de 333 | 4 / 11 / 25 | 171 / 1002 / 1225 | 20 % | 1106 / 2931 / 2942 |
| 300 | 1000 | 100 de 100 | 4 / 7 / 10 | 10 / 19 / 25 | 28 % | 1468 / 2893 / 3123 |
| 100 | 1000 | 33 de 33 | 4 / 7 / 11 | 8 / 15 / 22 | 10 % | 1611 / 2828 / 3479 |
| 50 | 1000 | 17 de 17 | 5 / 8 / 12 | 8 / 14 / 21 | 9 % | 1545 / 2943 / 3281 |

Ninguna de estas corridas tuvo errores. Inicio de sesión de 1000 motoristas: p50 ≈ 100 ms, p99 ≈ 190 ms.

"Posiciones que llegan" es lo que recibieron los pasajeros dividido entre lo que debían recibir (cada GPS guardado × pasajeros siguiendo ese bus). "GPS → pasajero" se mide solo sobre las que llegaron.

## Qué se rompe y por qué

1. **El aviso en vivo depende de cuántos pasajeros escuchan, no de cuántos buses hay.** Con 50 buses y 1000 pasajeros llega el 9 %; con 1000 buses y 50 pasajeros llega el 100 %. La consulta interna de Realtime que revisa cada cambio contra cada suscriptor (`realtime.list_changes`) pasó de 0,2 s por vuelta con 50 pasajeros a 2,8 s con 1000, y ocupa un núcleo entero de la base. Supabase lo documenta: los cambios de `postgres_changes` se procesan en un solo hilo para no desordenarlos, y cada cambio se verifica contra la RLS de cada suscriptor (un update con 100 suscriptores son 100 lecturas). Por eso [recomiendan Broadcast](https://supabase.com/docs/guides/realtime/subscribing-to-database-changes) para escalar, y dicen que subir de máquina [ayuda poco](https://supabase.com/docs/guides/realtime/benchmarks) en este caso.
2. **Con los topes del plan Free, solo 200 pasajeros pueden escuchar en vivo.** En la primera corrida, con los topes por defecto (los mismos del plan Free), 800 de 1000 pasajeros recibieron `CHANNEL_ERROR` ("Too many connected users"). Con esos 200 llegó el 47 % de las posiciones.
3. **Mandar GPS y cargar los datos aguanta bien.** 333 updates por segundo con p99 de 20 a 27 ms, y la carga inicial de 1000 pasajeros con p99 por debajo de 1,3 s.
4. **PostgREST local se fue poniendo lento después de varias rondas** de mil inicios de sesión (pasó de 3 ms a 7 s por update, con la CPU al 200 %) y se arregló al reiniciarlo. No pude confirmar si pasa igual en Supabase en la nube; por eso cada corrida de la tabla arranca con PostgREST recién reiniciado. Vale la pena vigilarlo si algún día hay cientos de motoristas renovando sesión.

## Qué se traslada a producción y qué no

Se traslada (es igual en local y en la nube):

- El código, las consultas, los índices, la RLS y la forma en que la app usa Realtime.
- El comportamiento de `postgres_changes`: un solo hilo y una verificación por suscriptor. El techo exacto cambia con la máquina, pero el patrón (más pasajeros escuchando = menos posiciones entregadas) es el mismo.

No se traslada:

- **Los topes del plan.** Free: 200 conexiones de Realtime y 100 mensajes/s. Pro: 10 000 conexiones y 2500 mensajes/s ([límites de Realtime](https://supabase.com/docs/guides/realtime/limits)). 1000 pasajeros en vivo no caben en Free.
- **La máquina.** La base de producción depende del tamaño de cómputo del proyecto; aquí fueron 4 núcleos compartidos entre todos los servicios.
- **La red.** Aquí todo fue dentro de la misma máquina; desde un celular en San Salvador hay que sumar el viaje a la región del proyecto.
- **El tope de inicios de sesión** (30 cada 5 min por IP). Lo subí en local porque los 1000 motoristas salían de una sola máquina; en la calle cada celular tiene su propia IP.

## Qué haría después (no está en este PR)

- Cambiar el aviso en vivo a **Broadcast** (por ejemplo con un trigger que use `realtime.broadcast_changes` en `vehicle_status`, o que el motorista transmita por un canal de su ruta). Supabase midió 10 000 mensajes/s con 80 000 usuarios así.
- Mientras tanto, la app puede seguir recargando la posición por consulta normal si el canal falla, que según esta prueba aguanta de sobra.
- Repetir esta prueba contra un proyecto de Supabase de pruebas en la nube (no el de producción) para medir con la red y la máquina reales.
