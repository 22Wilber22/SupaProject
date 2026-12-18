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

Ninguna de estas corridas tuvo errores. Inicio de sesión de 1000 motoristas: p50 ≈ 100 ms, p99 ≈ 190 ms (en las corridas de Broadcast dio p50 ≈ 660 ms con el mismo código de login; no se investigó la diferencia).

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

## Con Broadcast (18-12-2026, después del cambio)

Misma máquina (4 núcleos, 16 GB), Supabase local (Realtime v2.191.0, PostgreSQL 17), `supabase/schema.sql` + `supabase/aviso-en-vivo.sql`. Buses mandando GPS cada 3 s, rampa de 30 s y 60 s medidos con todos conectados. Topes de Realtime subidos a 5000 conexiones y 10 000 mensajes/s salvo donde dice "topes Free". **No se corrió contra producción.**

Ahora el motorista publica la posición por REST en el canal privado `vehiculo:<id>` y la guarda en `vehicle_status` cada 6 s; el pasajero escucha ese canal.

| Corrida | Posiciones que llegan | GPS → pasajero (p50 / p95 / p99 ms) | Envío GPS (ms) | Guardado en tabla | Carga inicial pasajero (ms) | Errores |
| --- | --- | --- | --- | --- | --- | --- |
| Antes (`postgres_changes`), 1000 buses / 1000 pasajeros, medido hoy en la misma máquina | **8 %** | 1045 / 2990 / 4511 | 4 / 12 / 27 | 334 updates/s | 199 / 787 / 1109 | 0 |
| **Broadcast, 1000 / 1000** | **100 %** | **6 / 16 / 35** | 6 / 17 / 36 | 130 updates/s | 35 / 328 / 430 | 0 |
| Broadcast, 1000 / 1000, todos al mismo bus | 100 % | 29 / 48 / 53 | 6 / 21 / 39 | 132 updates/s | 90 / 418 / 553 | 0 |
| Broadcast, 30 buses / 200 pasajeros, topes Free | 100 % | 5 / 7 / 8 | 6 / 8 / 9 | 4 updates/s | 7 / 12 / 26 | 1 envío rechazado (429) |
| Broadcast, 100 / 200, topes Free | 100 % | 5 / 7 / 10 | 5 / 8 / 12 | 13 updates/s | 7 / 12 / 21 | 0 |
| Broadcast, 280 / 200, topes Free | 100 % | 4 / 6 / 9 | 4 / 7 / 9 | 36 updates/s | 8 / 17 / 37 | 0 |
| Broadcast, 330 / 200, topes Free | 100 % de lo aceptado | 4 / 6 / 8 | 4 / 6 / 9 | 42 updates/s | 8 / 15 / 22 | 2312 envíos rechazados (429): pasan 77 de 110 GPS/s |
| Broadcast, 1000 / 1000, topes Free | 0 % | – | – | 129 updates/s | 56 / 349 / 521 | todos los envíos rechazados (26 874 × 429); 507 pasajeros sin conexión |

"Antes" se repitió hoy con `CARGA_AVISO=postgres` para comparar en la misma máquina: da lo mismo que la tabla de arriba (8 % frente a 10 %).

### Qué cambió

1. **Llegan todas las posiciones, en milisegundos.** Con 1000 pasajeros pasó de 8 % a 100 %, y el atraso de 1 a 3 s a 6 ms (p50). Ya no depende de cuántos pasajeros escuchan: Realtime reenvía el mensaje sin consultar la base por cada uno.
2. **La base trabaja menos.** Los updates a `vehicle_status` bajan de 334 a 130 por segundo con 1000 buses, porque se guarda cada 6 s en vez de cada 3 s. La carga inicial del pasajero también mejoró (p99 de 1,1 s a 0,4 s) al no tener a Realtime revisando cada cambio contra cada suscriptor.
3. **Los motoristas no ocupan conexiones en vivo.** Publican por REST, así que las 200 conexiones del plan Free quedan para pasajeros.
4. **Permisos probados** con `npm run carga:permisos` (7 casos): un anónimo escucha pero no publica; un motorista publica solo en el canal de su bus; un canal público con el mismo nombre no se mezcla con el privado.

### Lo que no cambia: los topes del plan

- **Free: 200 conexiones en vivo.** Igual que antes, solo 200 pasajeros pueden escuchar a la vez; los demás no se conectan.
- **Free: 100 mensajes por segundo.** En local el tope contó los envíos de los motoristas: hasta unos 280 buses (93 GPS/s) todo bien; con 330 pasaron 77 de 110 GPS por segundo (se rechazó cerca del 30 %); con 1000 se rechazaron todos y nadie recibió nada. La documentación de Supabase cuenta como mensaje tanto lo que entra como lo que sale hacia cada cliente, así que en la nube el margen puede ser bastante menor; hay que medirlo allá antes de confiar en el número. Si algún día hay cientos de buses, hace falta plan Pro (10 000 conexiones, 2500 mensajes/s) o mandar GPS con menos frecuencia.
- Los topes, la máquina y la red de producción no se miden en local; lo que sí se traslada es el código, la RLS y el patrón (Broadcast no depende de cuántos escuchan).

## Qué haría después (no está en este PR)

- ~~Cambiar el aviso en vivo a **Broadcast**~~: hecho, resultados arriba.
- Mientras tanto, la app puede seguir recargando la posición por consulta normal si el canal falla, que según esta prueba aguanta de sobra.
- Repetir esta prueba contra un proyecto de Supabase de pruebas en la nube (no el de producción) para medir con la red y la máquina reales.
