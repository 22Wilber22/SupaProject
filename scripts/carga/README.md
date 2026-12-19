# Prueba de carga de ¿Cuánto Falta?

Simula buses mandando GPS y pasajeros usando la app, para ver cuánto aguanta el backend de Supabase.

- **Bus:** inicia sesión como motorista, lee su fila en `drivers` y cada 3 s hace lo mismo que `DriverView`: publica la posición por REST en el canal privado `vehiculo:<id>` (Broadcast) y, cada 6 s, la guarda en `vehicle_status`.
- **Pasajero:** hace las 5 consultas iniciales de `useTransitData` (routes, stops, destinations, vehicles, vehicle_status) y escucha el canal privado de un bus, igual que la app.
- Con `CARGA_AVISO=postgres` se mide la forma anterior (update en cada GPS y pasajeros con `postgres_changes`) para comparar.
- Cada bus y cada pasajero es un cliente aparte (su propia sesión y su propio websocket), como un celular.

Resultados medidos y qué significan: [`docs/prueba-carga.md`](../../docs/prueba-carga.md).

## Seguridad

- **Nunca apunta a producción por defecto.** No lee `VITE_*` ni `.env.local`. Todo sale de variables `CARGA_*` que hay que definir a mano.
- Si la URL no es `localhost`/`127.0.0.1`, se niega a correr salvo que definas `CARGA_PERMITIR_REMOTO=si-<ref-del-proyecto>` con el ref exacto.
- La `service_role` solo la usan `preparar.mjs` y `limpiar.mjs`. `correr.mjs` usa solo la clave anon, como la app.
- Todo lo que crea está marcado y en un rango reservado: ruta `32001`, vehículos `30001` en adelante, cuentas `motorista-NNNN@carga.invalid` (`.invalid` nunca es un dominio real). `limpiar.mjs` borra solo eso.
- Las consultas van por supabase-js/PostgREST (parametrizadas); no se arma SQL con texto.
- Los reportes se guardan en `scripts/carga/resultados/`, que está en `.gitignore`.

## Cómo correrla contra Supabase local (recomendado)

Necesitás Docker y la CLI de Supabase.

```bash
# 1. Levantar Supabase local en una carpeta aparte (no en este repo)
mkdir -p ~/cf-carga && cd ~/cf-carga
npx supabase init
npx supabase start -x studio,imgproxy,storage-api,edge-runtime,logflare,vector,mailpit,postgres-meta,supavisor

# 2. Cargar el esquema de la app y los permisos del aviso en vivo
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f <ruta-al-repo>/supabase/schema.sql
psql postgresql://postgres:postgres@127.0.0.1:54322/postgres -f <ruta-al-repo>/supabase/aviso-en-vivo.sql
```

Si la CLI no puede bajar imágenes de `ghcr.io`, se puede usar Docker Hub: `SUPABASE_INTERNAL_IMAGE_REGISTRY=docker.io npx supabase start ...`.

Dos ajustes del entorno local, porque si no la prueba mide los topes y no la app:

- **Inicios de sesión:** Supabase permite 30 inicios de sesión cada 5 min por IP. Mil motoristas desde una sola máquina chocan con eso (en la vida real cada celular tiene su IP). En `supabase/config.jsonc` (o `config.toml`) subí `auth.rate_limit.sign_in_sign_ups` y `token_refresh` (por ejemplo a 100000) y reiniciá con `supabase stop && supabase start ...`.
- **Topes de Realtime:** el Realtime local trae los mismos topes del plan Free (200 conexiones, 100 mensajes/s). Para medir más allá:
  ```bash
  docker exec supabase_db_cf-carga psql -U supabase_admin -d postgres -c \
    "update _realtime.tenants set max_concurrent_users=5000, max_events_per_second=10000, max_joins_per_second=1000, max_bytes_per_second=100000000 where external_id='realtime-dev'"
  ```
  No reinicies el contenedor de Realtime después: al arrancar vuelve a poner los topes por defecto.

```bash
# 3. Variables (salen de `npx supabase status`). No las guardes en el repo.
export CARGA_SUPABASE_URL=http://127.0.0.1:54321
export CARGA_ANON_KEY=<ANON_KEY de supabase status>
export CARGA_SERVICE_ROLE_KEY=<SERVICE_ROLE_KEY de supabase status>
export CARGA_PASSWORD=$(openssl rand -hex 16)   # clave de las cuentas de motorista de prueba

# 4. Preparar, correr y limpiar (desde la raíz del repo)
CARGA_BUSES=1000 npm run carga:preparar
CARGA_BUSES=1000 CARGA_PASAJEROS=1000 npm run carga:correr
npm run carga:permisos   # quién puede publicar y escuchar en el canal (necesita 2+ buses preparados)
npm run carga:limpiar
```

Si corrés varias pruebas seguidas, reiniciá PostgREST entre corridas (`docker restart supabase_rest_<carpeta>`): en las pruebas se fue poniendo lento después de varias rondas de mil inicios de sesión y eso ensucia la medida.

## Variables de `correr.mjs`

| Variable | Por defecto | Qué hace |
| --- | --- | --- |
| `CARGA_BUSES` | 1000 | Buses que transmiten (tienen que estar preparados) |
| `CARGA_PASAJEROS` | 1000 | Pasajeros conectados |
| `CARGA_RAMPA_SEG` | 60 | Segundos para ir conectando a todos |
| `CARGA_DURACION_SEG` | 120 | Segundos midiendo con todos conectados |
| `CARGA_INTERVALO_MS` | 3000 | Cada cuánto manda GPS un bus (la app usa 3000) |
| `CARGA_AVISO` | `broadcast` | `broadcast`: como la app (canal privado por bus). `postgres`: la forma anterior, para comparar |
| `CARGA_MODO` | `repartido` | `repartido`: cada pasajero sigue un bus al azar. `mismo`: todos siguen el mismo bus |
| `CARGA_RECARGA_SEG` | 0 | Si es mayor que 0, cada pasajero repite las 5 consultas cada tantos segundos |
| `CARGA_LOGIN_PARALELO` | 20 | Inicios de sesión a la vez durante la rampa |
| `CARGA_SALIDA` | `scripts/carga/resultados/…json` | Dónde guardar el reporte |

Se corta con Ctrl+C: los buses se marcan inactivos y se guarda el reporte igual.

## Qué reporta

- **GPS por segundo** logrados contra los esperados, y latencia del `update` (p50/p95/p99).
- **Carga inicial del pasajero** (las 5 consultas juntas y cada una).
- **Suscripción Realtime:** cuántas entraron y cuánto tardaron.
- **GPS → pasajero:** desde que el bus manda la posición hasta que el pasajero la recibe (se mide en la misma máquina, sin depender del reloj del servidor), y qué fracción de las posiciones esperadas llegó de verdad.
- **Errores** agrupados por tipo, y el retraso del propio generador (si pasa de ~100 ms, la máquina que genera la carga es el cuello de botella, no Supabase).

## Contra un proyecto remoto

Solo con permiso explícito de quien maneja el proyecto. Escribe en `vehicle_status`, crea cuentas en Auth, gasta la cuota de Realtime del plan y, mientras corre, la ruta y los vehículos de carga aparecen en las consultas públicas. Además, el tope de 30 inicios de sesión cada 5 min por IP hay que subirlo en el panel (Auth > Rate limits) o preparar con `CARGA_LOGIN_PARALELO=1` y mucha paciencia.
