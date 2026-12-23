# Grabar el trayecto de un bus y sacar las paradas

Sirve para levantar las paradas reales de una ruta: un motorista (o alguien que va en el bus)
comparte la ubicación desde el modo motorista y la app guarda todo el recorrido en
`public.vehicle_trail`. Después un script marca los lugares donde el bus se quedó quieto.

## Antes (una sola vez, lo hace el dueño)

1. Mergear el PR que trae esta función (antes crear y subir `respaldo/antes-de-pr<N>` con el
   `main` actual).
2. Aplicar `supabase/trayecto-102.sql` en el SQL Editor de Supabase (con el GPS del vehículo 2
   detenido). Crea la tabla, carga la Ruta 102 (solo trazado) y pasa el Micro 2 a esa ruta.
3. Pasarle al que va a grabar el correo `motorista2@demo.sv` y su contraseña **por un canal
   privado**. La contraseña nunca va en el repo.

Sin el SQL, la app funciona igual que antes y el contador muestra los puntos «por subir»: no se
pierden mientras no se cierre la página, pero tampoco se guardan.

## El día de la grabación (el que va en el bus)

1. Celular con batería llena (o cargador) y datos móviles.
2. Abrir https://cuantofalta-seven.vercel.app en **Chrome** (Android) o **Safari** (iPhone).
3. Tocar **Soy motorista** y entrar con `motorista2@demo.sv`.
4. Debe decir «Micro 2 (prueba) · Ruta 102». Tocar **Confirmar ruta**.
5. Al subir al bus, tocar **Compartir ubicación** y aceptar el permiso de ubicación
   («Permitir mientras se usa la app» / «Permitir»).
6. Dejar la app **abierta y en primer plano** todo el viaje. La app pide que la pantalla no se
   apague; si el celular no lo permite, aparece el aviso «Dejá la app abierta y la pantalla
   encendida»: en ese caso subir el tiempo de bloqueo de pantalla en los ajustes del celular.
   Si se cambia de app o se bloquea la pantalla, el navegador deja de leer el GPS.
7. Revisar de vez en cuando el contador «Trayecto: N puntos guardados». Si dice «por subir», es
   que no hay señal: se suben solos al volver la red.
8. Si aparece «Buscando señal de GPS...», no hay que hacer nada: sigue intentando sola.
9. Al bajar, tocar **Detener** y esperar a que no queden puntos «por subir» antes de cerrar.
10. Si se puede, anotar o tomar foto de cada parada (nombre o esquina y hora). Ayuda a
    distinguir paradas de semáforos.

## Después: sacar las paradas

Las paradas no van directo a la tabla real: primero pasan por la tabla de prueba
`stop_candidates` (`supabase/paradas-candidatas.sql`, aplicarlo una vez con el sí del dueño).

1. En el SQL Editor correr la consulta de la sección **EXPORTAR** de
   `supabase/trayecto-102.sql` (cambiar la fecha) y descargar el resultado como CSV.
2. Ver las candidatas en la terminal y en un mapa:
   ```bash
   npm run paradas -- trayecto.csv --geojson paradas.geojson
   ```
   Opciones: `--radio 30` (metros), `--min-seg 15` (segundos quieto), `--juntar 40` (metros
   para juntar dos detenciones en una parada), `--precision-max 50` (descarta puntos peores).
   `paradas.geojson` se abre en https://geojson.io. Las marcadas «terminal o descanso» son
   detenciones de más de 5 minutos.
3. Mandarlas a la tabla de prueba (2 = id de la Ruta 102):
   ```bash
   npm run paradas -- trayecto.csv --sql 2 > candidatas.sql
   ```
   y pegar `candidatas.sql` en el SQL Editor. Quedan como `pendiente`.
4. Revisarlas en el mapa con la consulta **MAPA** de `supabase/paradas-candidatas.sql` (da un
   GeoJSON con el id de cada una) y compararlas con las notas o fotos.
5. Marcar cada una con los `update` de la sección **REVISAR**: `confirmada` con su nombre, o
   `descartada` (semáforos, tráfico).
6. Pasar las confirmadas a la tabla real:
   ```sql
   select public.cargar_paradas_confirmadas(2::smallint);
   ```
   Las ordena según el trazado de la ruta, les pone su número de parada y marca las candidatas
   como `cargada`. Se puede repetir: solo carga las confirmadas nuevas.

## Respaldo: grabar con una app de GPS

Si la app falla, sirve cualquier app que exporte **GPX**: GPSLogger o Geo Tracker (Android),
Open GPX Tracker (iPhone). Grabar al subir, detener al bajar y pasar el archivo. El mismo script
lo lee:

```bash
npm run paradas -- recorrido.gpx --geojson paradas.geojson
```

## Seguridad

- Solo el motorista asignado a un vehículo puede guardar puntos de ese vehículo (RLS). Quién lo
  mandó y a qué hora llegó lo pone la base, no el celular.
- Nadie lee el trayecto desde la app: se lee en el SQL Editor (o un admin, si existe
  `is_admin()`).
- El trayecto es la ubicación de una persona: no compartir el CSV ni el GeoJSON en público.
  Para borrarlo: `delete from public.vehicle_trail where vehicle_id = 2;`
