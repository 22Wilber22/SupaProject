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
