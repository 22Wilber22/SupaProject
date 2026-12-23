# Estado y plan de ¿Cuánto Falta? (traspaso)

Última actualización: 2026-12-23. Escrito para que cualquier persona o agente pueda seguir sin
contexto previo. Actualizarlo al terminar cada paso.

- Producción: https://cuantofalta-seven.vercel.app (Vercel despliega `main`).
- Base: un proyecto de Supabase (Postgres + Auth + Realtime Broadcast). Las llaves públicas van
  en `.env.local` (ver `.env.example`); nunca `service_role` ni contraseñas en el repo.

## Reglas de trabajo del dueño (siempre)

1. Nunca commitear ni pushear a `main`. Todo va en una rama (`feat/...`, `fix/...`) con PR.
2. Antes de cada merge a `main`, crear y subir `respaldo/antes-de-pr<N>` con el `main` actual.
   No borrar respaldos viejos.
3. Build y tests en verde antes de mergear (`npm run build`, `npm test`).
4. Un commit por función terminada, mensaje en presente (`feat:`, `fix:`, `docs:`...).
5. Seguridad como requisito en todo cambio: consultas parametrizadas, nada de SQL armado con
   texto del usuario, RLS en cada tabla, sin mostrar el texto crudo de errores al usuario.
6. **No tocar Supabase de producción (esquema, RLS, datos, ajustes) sin el sí del dueño.** Los
   SQL quedan en `supabase/` como archivos; los aplica él en el SQL Editor.
7. El merge lo hace el dueño o se hace solo con su sí.

Para correr tests sin `.env.local`:
`VITE_SUPABASE_URL=https://demo.supabase.co VITE_SUPABASE_PUBLISHABLE_KEY=pk-demo npm test`.
Para probar SQL: `supabase/pruebas/README.md` (Postgres local con un auth simulado).

## Qué hay en `main` (420f94a, merge del PR #32)

- Pasajero: Inicio con favoritas, mapa (Leaflet + OSM), parada con «cuánto falta», «¿A dónde
  vas?» con búsqueda de cualquier destino (Nominatim, caminata máx. 800 m), planificador con
  transbordos sobre 3 rutas de prueba (`?rutas=prueba`), historial, PWA básica, accesibilidad.
- Motorista: login, ruta asignada, compartir GPS o simulador. La posición va en vivo por
  Realtime Broadcast al canal privado `vehiculo:<id>` y se guarda cada 6 s en `vehicle_status`.
- Panel admin (escondido): crear y editar rutas y paradas en el mapa. Solo aparece si
  `is_admin()` dice que sí; en producción no aparece porque `admin-panel.sql` no está aplicado.
- Prueba de carga (`scripts/carga`, ver `docs/prueba-carga.md`).
- Trayecto GPS del motorista (PR #32): con GPS, guarda un punto cada 3 s en `vehicle_trail`
  (cola en memoria, lotes, reintento), pantalla encendida, un GPS sin señal no apaga nada.
  `npm run paradas` saca paradas candidatas de un CSV o GPX. Guía: `docs/grabar-trayecto.md`.

Limitación de la app del pasajero: sigue un solo bus (`DEFAULT_VEHICLE_ID = 1` en
`src/hooks/useTransitData.ts`). En `main` todavía **carga las paradas de todas las rutas sin
filtrar**; el PR #34 lo arregla (solo las paradas de la ruta de ese bus). Mergear #34 antes de
cargar paradas de otra ruta, o se mezclan.

## SQL en producción (revisado en solo lectura el 2026-12-23)

| Archivo | Estado | Qué hace |
| --- | --- | --- |
| `schema.sql` | Aplicado | Tablas, RLS, semilla de la ruta demo |
| `aviso-en-vivo.sql` | Aplicado | Permisos de Broadcast por bus |
| `trayecto-102.sql` | Aplicado 2026-12-23 | Tabla `vehicle_trail`, Ruta 102 (id 2, solo trazado), Micro 2 a la 102 |
| `paradas-candidatas.sql` (PR #34) | **Sin aplicar** | Tabla de prueba `stop_candidates` y `cargar_paradas_confirmadas()` |
| `seguridad.sql` (PR #31) | **Sin aplicar** | CHECK de coordenadas en `vehicle_status`, quita TRIGGER/REFERENCES |
| `admin-panel.sql` | **Sin aplicar** | Tabla `admins`, `is_admin()`, ids automáticos, funciones del panel |
| `panel-flota.sql` (PR #28) | **Sin aplicar** | Empresas, vueltas, última posición para el panel de flota |
| `seed-ruta-102.sql` | No aplicar | Reemplaza la ruta 1 y todos los destinos; superado por `trayecto-102.sql` |

En producción hoy: ruta 1 «Ruta demo» (6 paradas) con el Micro 1, ruta 2 «Ruta 102» (solo
trazado, sin paradas) con el Micro 2 (`motorista2@demo.sv`). `vehicle_trail` con RLS: solo el
motorista asignado inserta; anon y motoristas no leen (verificado en producción con una
transacción que se deshizo).

## PRs abiertos

- **#34 `feat/paradas-candidatas`**: tabla de prueba `stop_candidates` (RLS, nadie la ve
  desde la app), `npm run paradas -- trayecto.csv --sql 2` genera el INSERT, consulta MAPA para
  geojson.io, y `cargar_paradas_confirmadas(ruta)` pasa las confirmadas a `stops` ordenadas
  por el trazado. Arregla que el pasajero mezclaba paradas de varias rutas. Incluye el cambio
  de docs de #33 (se puede cerrar #33 si se mergea #34).
- **#33 `docs/estado-tras-pr32`**: solo este documento, ya incluido en #34.
- **#31 `fix/seguridad-auditoria`**: `seguridad.sql`, cabeceras en `vercel.json`, informe en
  `docs/seguridad.md`. Choca con #28 solo en `vercel.json` (juntar `rewrites` y `headers`).
- **#28 `feat/panel-flota`**: panel de flota en `/flota` (mapa en vivo, vueltas, cuenta de
  empresa) + `panel-flota.sql`. Base vieja (a25acf9): conviene traer `main` antes de mergear.
  Vuelta = ida y regreso entre terminales (primera y última parada de la ruta), por confirmar.
- **#23 `claude/project-thread-old63s`**: búsqueda de destino en el mapa del 16-12. Parece
  superado por #24 (ya en `main`); revisar con el dueño y cerrar si es así.

Ninguno toca los archivos que trajo #32. Respaldo antes de #32: `respaldo/antes-de-pr32` (5d39f42).

## Orden sugerido (cada paso con el sí del dueño)

1. Hecho el 2026-12-23: #32 mergeado y `trayecto-102.sql` aplicado. Falta grabar la 102
   (`docs/grabar-trayecto.md`).
2. #34: respaldo `respaldo/antes-de-pr34`, merge (cerrar #33), aplicar
   `paradas-candidatas.sql`. Luego sacar las paradas del trayecto, revisarlas y cargarlas.
3. #31: respaldo, merge, aplicar `seguridad.sql`.
4. `admin-panel.sql` y luego insertar el UUID del dueño en `public.admins`. Volver a correr
   `trayecto-102.sql` y `paradas-candidatas.sql` para que se creen los permisos de admin.
5. #28: traer `main`, juntar `vercel.json` con lo de #31, respaldo, merge, aplicar
   `panel-flota.sql` y dar de alta la empresa (paso 6 del archivo).

Ajustes manuales pendientes en el panel de Supabase (de `docs/seguridad.md` en #31):
protección de contraseñas filtradas, cerrar el registro abierto, revisar el acceso público de
Realtime.

## Siguientes pasos de producto

1. Con el trayecto grabado: confirmar paradas reales de la 102 con la tabla de prueba.
   Mejora posible: revisar candidatas en el panel admin en vez del SQL Editor.
2. App del pasajero con varias rutas y varios buses (filtrar paradas por ruta, elegir ruta,
   seguir el bus de esa ruta).
3. Cargar la 102 con sus paradas reales y probar con dos celulares.
4. Paradas sugeridas desde el GPS de los motoristas (reusar `scripts/paradas/detectar.mjs`).

## Datos sueltos

- Nominatim rechaza el navegador y el shell de la nube; probar la búsqueda desde un celular.
- El shell de la nube no alcanza la URL de producción; usar un navegador.
- Bitácora de la primera noche de trabajo: `NOCHE.md`.
