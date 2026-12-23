# Seguridad de ¿Cuánto Falta?

Auditoría del 2026-12-18, solo lectura sobre el proyecto de producción y las ramas abiertas.
Nada de esto se aplicó en Supabase: cada cambio de base de datos espera el visto bueno del dueño.

## Lo que ya está bien

- **Pasajeros (anon o con sesión):** no tienen permiso de escritura en ninguna tabla. Solo leen
  rutas, paradas, destinos, buses y la posición de los buses.
- **Motorista:** solo puede cambiar `lat`, `lng`, `source` e `is_active` de `vehicle_status`, y solo
  de su propio bus (permiso por columna + política RLS con `drivers`). `updated_at` lo pone el servidor.
- **`drivers`:** cada cuenta ve solo su fila. Nadie puede insertar ni cambiar motoristas desde la app.
- **Panel admin (PR #26):** `is_admin()` es `security definer` con `search_path` vacío; la tabla
  `admins` no tiene permiso de escritura para nadie desde la app, así que no hay forma de hacerse admin.
  Las funciones del panel no usan SQL dinámico.
- **Aviso en vivo (PR #30):** solo el motorista asignado publica, y solo en `vehiculo:<su bus>`.
  Escuchar es solo Broadcast (Presence queda cerrado). El pasajero valida cada mensaje.
- **Frontend:** consultas con parámetros de supabase-js, textos del mapa con `textContent`,
  búsqueda en Nominatim con `URLSearchParams`. Sin claves secretas en el repo.

## Hallazgos y arreglos

| # | Severidad | Hallazgo | Arreglo |
|---|-----------|----------|---------|
| 1 | Media | Protección contra contraseñas filtradas apagada (aviso del asesor de Supabase). | Encenderla a mano (ver abajo). |
| 2 | Media | `vehicle_status` aceptaba cualquier coordenada (fuera del país, NaN, Infinity, lat sin lng). | `supabase/seguridad.sql` (CHECK) + `src/lib/liveLocation.ts` (en vivo) y `sanitizeVehicleStatus` de `src/lib/transit.ts` (carga inicial) validan antes de mostrar. |
| 3 | Media | Panel de flota (PR #28): un motorista con GPS falso puede inventar vueltas. | En la rama del PR #28: el trigger ignora saltos imposibles (más de 120 km/h). |
| 4 | Baja | anon y authenticated tenían TRIGGER y REFERENCES sobre las tablas públicas. | `supabase/seguridad.sql` los quita. |
| 5 | Baja | Sin cabeceras de seguridad en Vercel. | `vercel.json`: anti-iframe, nosniff, Referrer-Policy, Permissions-Policy y CSP en modo aviso. |
| 6 | Baja | Panel admin (PR #26): un admin podía guardar un trazado con puntos inválidos escribiendo directo por la API. | En la rama del PR #26: CHECK que valida cada punto del trazado. |

## Ajustes a mano en el panel de Supabase

Sin SQL; hacerlos con el visto bueno del dueño. Supabase cambia a veces el nombre de los menús.

1. **Authentication, sección de contraseñas (Password security o Attack protection):** encender
   «Prevent use of leaked passwords». Conviene también un mínimo de 8 caracteres.
2. **Authentication > Sign In / Providers:** si solo entran motoristas, admins y dueños de flota
   (cuentas creadas a mano), apagar «Allow new users to sign up». No verificado: revisar cómo está.
3. **Realtime > Settings:** apagar «Allow public access» para que solo existan canales privados
   (con permisos). El aviso en vivo ya usa canal privado. No verificado: revisar cómo está.

## CSP

La política completa va como `Content-Security-Policy-Report-Only`: el navegador solo avisa en la
consola si algo la rompería, sin bloquear. Después de probar en producción que no aparecen avisos
(mapa, búsqueda, motorista, panel), se puede cambiar a `Content-Security-Policy` para que bloquee.
