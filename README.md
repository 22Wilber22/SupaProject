# ¿Cuánto Falta?

Aplicación web móvil para saber en tiempo real cuándo llega el micro a una parada en San Salvador, sin esperar a ciegas y sin guardar la ubicación de los pasajeros.

**Demo en vivo:** [https://cuantofalta-seven.vercel.app](https://cuantofalta-seven.vercel.app)

## Capturas

Pantalla de inicio, con las opciones de pasajero y motorista:

![Pantalla de inicio con las opciones Soy pasajero y Soy motorista](docs/inicio.png)

Mapa del pasajero con la ruta demo:

![Mapa del pasajero con la ruta demo](docs/mapa.png)

Búsqueda de destino o parada:

![Búsqueda de destino o parada](docs/busqueda.png)

## Stack y alcance del MVP

- **Frontend:** React 19 + TypeScript + Vite 6 + Leaflet + OpenStreetMap.
- **Backend:** Supabase (PostgreSQL + Auth + Realtime Broadcast), sin Edge Functions ni servidores intermedios.
- **Alcance actual:** 1 ruta (`1` sentido), `1` unidad (`Micro 1`), 6 paradas ordenadas y 2 destinos de ejemplo.

---

## Cómo correr el proyecto en local

### Requisitos
- Node.js 20+ y `npm`.
- Un proyecto de Supabase configurado con [`supabase/schema.sql`](supabase/schema.sql).

### Instalación y arranque
1. Cloná el repositorio e instalá dependencias:
   ```bash
   npm install
   ```
2. Copiá `.env.example` a `.env.local` y completá los valores públicos de tu proyecto Supabase:
   ```bash
   cp .env.example .env.local
   ```
3. Levantá el servidor de desarrollo:
   ```bash
   npm run dev
   ```
   (Si vas a probar desde un teléfono en la misma red Wi-Fi, usá `npm run dev -- --host`).

### Comandos disponibles
- `npm run dev` — servidor local Vite.
- `npm run test` — pruebas unitarias (Vitest).
- `npm run typecheck` — validación estricta TypeScript (`tsc --noEmit`).
- `npm run build` — verificación de tipos + build de producción en `dist/`.
- `npm run preview` — vista previa local del bundle compilado.

---

## Variables de entorno

Definidas en [`.env.example`](.env.example):

| Variable | Descripción | Dónde se usa |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | URL pública del proyecto Supabase (`https://<ref>.supabase.co`) | Navegador (`src/lib/supabase.ts`) |
| `VITE_SUPABASE_PUBLISHABLE_KEY` | Clave pública (`sb_publishable_...` o `anon`) | Navegador (`src/lib/supabase.ts`) |

> **Regla de seguridad:** Nunca agregues `service_role`, tokens personales ni contraseñas en archivos del repositorio. `.env.local` está ignorado en `.gitignore`.

---

## Arquitectura

### Base de datos y seguridad (`supabase/schema.sql`)
- **Tablas:**
  - `routes(id, name, direction, path)` — trazado JSONB `[[lat, lng], ...]` en orden del sentido.
  - `stops(id, route_id, seq, name, lat, lng)` — paradas ordenadas por `seq`.
  - `destinations(id, name, lat, lng)` — destinos de ejemplo.
  - `vehicles(id, route_id, public_label)` — etiqueta pública (`Micro 1`, sin placa).
  - `vehicle_status(vehicle_id, lat, lng, source, is_active, updated_at)` — estado en vivo (`source` en `'gps' | 'sim'`).
  - `drivers(user_id, display_name, vehicle_id)` — vincula el `auth.uid()` autorizado con su unidad.
- **Trigger:** `BEFORE UPDATE` en `vehicle_status` fuerza `updated_at = now()` en servidor.
- **RLS + grants por columna:**
  - Lectura pública (`anon` y `authenticated`) sobre `routes`, `stops`, `destinations`, `vehicles`, `vehicle_status`.
  - `drivers` solo visible por el propio usuario autenticado (`user_id = auth.uid()`).
  - `UPDATE` permitido únicamente en `(lat, lng, source, is_active)` de `vehicle_status` para el motorista asignado a ese `vehicle_id`.
- **Aviso en vivo (Realtime Broadcast):** el motorista publica su posición por REST en el canal privado `vehiculo:<id>` y el pasajero escucha ese canal (`src/lib/liveLocation.ts`, `src/lib/liveApi.ts`). La posición también se guarda en `vehicle_status` cada 6 s y al arrancar o detener. Permisos en [`supabase/aviso-en-vivo.sql`](supabase/aviso-en-vivo.sql): cualquiera escucha, solo el motorista asignado publica. `vehicle_status` sigue en `supabase_realtime` para el panel de flota.
- **Verificación SQL:** [`supabase/verify.sql`](supabase/verify.sql) prueba roles `anon`, `authenticated` sin permiso y motorista asignado dentro de una subtransacción con rollback automático.

### Cliente web (`src/`)
- **Privacidad del pasajero:** no existe tabla de pasajeros; si el usuario toca «Usar mi ubicación», las coordenadas se calculan en memoria y jamás se envían a Supabase.
- **Favoritas locales:** `useFavoritas` guarda en `localStorage` bajo la clave `cf_favoritas` (`{ stop_id, route_id, added_at, uses }`).
- **Cálculo de llegada y caducidad (`src/lib/transit.ts`):** proyección sobre `routes.path` + Haversine. Si `is_active = false` o pasan más de **35 s** (`30 s` + `5 s` de margen) desde `updated_at`, la UI muestra **`Sin estimación`**.

### Panel admin
- **Para qué:** crear y editar rutas (nombre, sentido, trazado) y sus paradas sobre un mapa.
- **Cómo se entra:** «Soy motorista» › iniciar sesión con una cuenta admin. Si Supabase confirma que la cuenta es admin (`is_admin()`), aparece el botón «Panel admin» arriba. A nadie más se le muestra el botón ni se le descarga la pantalla del panel.
- **SQL:** [`supabase/admin-panel.sql`](supabase/admin-panel.sql) agrega `admins`, `is_admin()`, la RLS de escritura y las funciones `admin_guardar_ruta` / `admin_borrar_ruta`. Se aplica a mano en el SQL Editor, después de `schema.sql`. [`supabase/admin-panel-verify.sql`](supabase/admin-panel-verify.sql) lo prueba con rollback.
- **Dar de alta un admin:** crear el usuario en Authentication > Users y luego `insert into public.admins (user_id) values ('<UUID>');`.
- **Seguridad:** el panel no tiene dirección propia. Solo una cuenta en `admins` puede escribir (lo decide la RLS en Supabase, no el navegador). Los datos viajan como parámetros a funciones SQL sin SQL dinámico; el servidor valida nombres (1 a 80 letras), coordenadas dentro de El Salvador y topes de tamaño. Los nombres se pintan como texto, nunca como HTML.

---

## Prueba paso a paso con dos dispositivos

Podés probar con dos teléfonos en la misma red (`npm run dev -- --host`) o con dos pestañas en el mismo navegador (`http://localhost:5173`):

1. **Preparación previa (una sola vez en Supabase):**
   - En **Authentication > Users**, creá manualmente un usuario motorista (con correo confirmado) y vinculalo en `public.drivers` usando el bloque comentado al final de `supabase/schema.sql`.
   - Desactivá **Allow new users to sign up** en Auth.
2. **Dispositivo A — Pasajero:**
   - Abrí la app y tocá **Soy pasajero**.
   - Verificá en **Inicio** el minimapa y en **Mapa** la parada relevante y que `Realtime: conectado` esté activo (si no hay unidad transmitiendo, debe decir **Sin estimación**).
   - Marcá una parada con la estrella (`★`) para verla reflejada en **Inicio**.
   - Probá **«¿A dónde vas?»**: elegí un destino cercano al final de la ruta (combinación válida `Subí en / Bajá en`) y uno cercano al inicio (`Sin combinación válida en este sentido`).
3. **Dispositivo B — Motorista:**
   - Abrí la app y tocá **Soy motorista**.
   - Iniciá sesión con el usuario creado en `drivers`.
   - En **Elegí tu ruta**, confirmá la ruta preseleccionada (solo lectura, no escribe en Supabase).
   - Tocá **Avanzar** o **Auto** (simulador, `source = 'sim'`) o **Compartir ubicación** (GPS real, `source = 'gps'`).
4. **Verificación en vivo (Dispositivo A sin recargar):**
   - El marcador del micro aparece y avanza en el mapa y el ETA se actualiza solo en **Mapa** y en **Inicio**.
   - La insignia **Datos simulados** aparece únicamente cuando `source = 'sim'` y la señal está vigente.
   - Si pausás el simulador más de **35 s** o pulsás **Detener** en el Dispositivo B, el Dispositivo A cambia automáticamente a **Sin estimación**.

---

## Licencia

El código de este repositorio se publica bajo la [licencia MIT](LICENSE).

Los datos de rutas de prueba incluidos en el repositorio (por ejemplo [`src/data/rutasPrueba.ts`](src/data/rutasPrueba.ts) y [`src/data/rutasPrueba.json`](src/data/rutasPrueba.json)) son datos de terceros o de prueba y **no** están cubiertos por la licencia MIT: pertenecen a sus fuentes originales. Se conservan en el repositorio solo como material de prueba.
