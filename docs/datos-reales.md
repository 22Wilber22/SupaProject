# Propuesta para reemplazar los marcadores `TODO` por datos reales de San Salvador

> **Estado actual:** Este documento es únicamente una propuesta técnica. No modifica `supabase/schema.sql`, RLS, permisos ni los datos actuales de la base de datos.

## 1. Inventario actual de marcadores `TODO`

En [`supabase/schema.sql`](../supabase/schema.sql) los registros de semilla están marcados como marcadores aproximados (`~3.79 km`):

| Tabla | Qué contiene hoy | Qué debe reemplazarse |
| --- | --- | --- |
| `public.routes` (`id = 1`) | `'Ruta demo'`, sentido `'Hacia el centro'`, 11 vértices `[lat, lng]` aproximados | Nombre real (ej. ruta urbana del AMSS), sentido real y polilínea vial ordenada en el sentido de circulación |
| `public.stops` (`id = 1..6`) | `'Parada 1..6 (TODO: nombre real)'` | Nombres locales reconocidos por pasajeros y coordenadas reales sobre el carril del sentido |
| `public.destinations` (`id = 1..2`) | `'Destino 1 cerca Parada 6 (TODO: nombre real)'` y `'Destino 2 cerca Parada 1 (TODO: nombre real)'` | Destinos frecuentes reales (hospitales, parques, universidades, plazas) manteniendo al menos uno cerca de las últimas paradas y otro cerca de la primera para probar sentido único |

---

## 2. Fuentes recomendadas para San Salvador

Para construir un conjunto de datos verificado conviene cruzar tres fuentes en este orden:

1. **Viceministerio de Transporte (VMT) de El Salvador:**
   - Fuente institucional para confirmar denominación oficial de ruta, origen/destino y trazado autorizado en el Área Metropolitana de San Salvador (AMSS).
   - Útil para validar el sentido único (`direction`) y evitar mezclar ida y vuelta en una misma polilínea.
2. **OpenStreetMap (Overpass API / uMap / JOSM):**
   - Consultar relaciones de transporte público (`route=bus`), nodos de paradas (`highway=bus_stop`, `public_transport=platform`, `public_transport=stop_position`) y geometría exacta de calles (`way` de la red vial de San Salvador).
   - Permite extraer el trazado vial sin saltos en diagonal sobre cuadras y obtener coordenadas precisas WGS84 (`lat`, `lng`).
   - Ejemplo de consulta Overpass para el área de San Salvador:
     ```overpassql
     [out:json][timeout:25];
     (
       node["highway"="bus_stop"](13.66,-89.29,13.73,-89.16);
       relation["route"="bus"](13.66,-89.29,13.73,-89.16);
     );
     out body;
     >;
     out skel qt;
     ```
3. **Levantamiento en campo con GPS (GPX / GeoJSON):**
   - En San Salvador muchas paradas cotidianas son informales (esquinas, pasarelas, centros comerciales) y no siempre figuran en OpenStreetMap.
   - Grabar un recorrido real en teléfono (con una app GPX o el propio modo motorista) y marcar waypoints en cada parada real garantiza que la proyección de `src/lib/transit.ts` (`projectPointOntoPath`) coincida con el carril real.

---

## 3. Metodología paso a paso para cargar una ruta real

1. **Elegir una ruta y un solo sentido (`1 ruta, 1 sentido`):**
   - Seleccionar un tramo continuo de `3 km` a `8 km` (por ejemplo, corredor Alameda Roosevelt / Paseo General Escalón / Bulevar Los Próceres hacia Centro Histórico).
   - Nunca mezclar ida y regreso en `routes.path`, porque el cálculo de avance (`progressMeters`) y el rechazo por sentido contrario dependen de un trazado monótono.
2. **Construir `routes.path` en orden estricto:**
   - Formato exacto requerido: `[[lat, lng], ...]` en JSONB (`float8`).
   - Simplificar la polilínea (por ejemplo Douglas-Peucker ~15–20 m) para mantener el payload ligero sin perder curvas de intersecciones.
3. **Definir 5–6 paradas ordenadas (`seq = 1..N`):**
   - Cada parada debe quedar a `< 30 m` de la polilínea `routes.path` y en orden estrictamente creciente de `progressMeters` según el sentido.
   - Usar nombres cortos que la gente realmente dice (sin abreviaturas internas).
4. **Definir destinos de prueba (`public.destinations`):**
   - Incluir destinos de referencia cercanos a paradas intermedias/finales (`seq` alto) y al menos un destino cercano a la parada `1` para poder seguir probando el mensaje *«Sin combinación válida en este sentido»*.
5. **Validar antes de publicar en producción:**
   - Verificar que `stops` respeta `unique (route_id, seq)` y que `vehicles` (`id = 1`) apunta al `route_id` correcto.
   - Ejecutar una consulta Haversine en SQL para confirmar la longitud total del trazado y verificar visualmente en Leaflet que los marcadores caen sobre la calle y no sobre edificios.

---

## 4. Plantilla SQL segura para ejecutar la sustitución (sin cambiar esquema ni RLS)

Cuando ya se tengan las coordenadas y nombres verificados, se puede aplicar en **Supabase SQL Editor** dentro de una transacción:

```sql
begin;

update public.routes
set
  name = '<NOMBRE_REAL_RUTA>',
  direction = '<SENTIDO_REAL>',
  path = '[[13.0000,-89.0000],[13.0001,-89.0001]]'::jsonb -- reemplazar con trazado verificado
where id = 1;

insert into public.stops (id, route_id, seq, name, lat, lng)
values
  (1, 1, 1, '<PARADA_1_REAL>', 13.0000, -89.0000),
  (2, 1, 2, '<PARADA_2_REAL>', 13.0000, -89.0000),
  (3, 1, 3, '<PARADA_3_REAL>', 13.0000, -89.0000),
  (4, 1, 4, '<PARADA_4_REAL>', 13.0000, -89.0000),
  (5, 1, 5, '<PARADA_5_REAL>', 13.0000, -89.0000),
  (6, 1, 6, '<PARADA_6_REAL>', 13.0000, -89.0000)
on conflict (id) do update
set
  route_id = excluded.route_id,
  seq = excluded.seq,
  name = excluded.name,
  lat = excluded.lat,
  lng = excluded.lng;

insert into public.destinations (id, name, lat, lng)
values
  (1, '<DESTINO_VALIDO_FINAL_REAL>', 13.0000, -89.0000),
  (2, '<DESTINO_INICIO_PARA_PRUEBA_SENTIDO>', 13.0000, -89.0000)
on conflict (id) do update
set
  name = excluded.name,
  lat = excluded.lat,
  lng = excluded.lng;

commit;
```

---

## 5. Checklist de aceptación al cargar datos reales

- [ ] Todas las paradas quedan proyectadas sobre `routes.path` en orden creciente de `seq` (`1..6`).
- [ ] Ninguna coordenada fue tomada por aproximación manual sin validar en mapa real u OSM/GPX.
- [ ] En Leaflet, la polilínea sigue las vías reales en el sentido correcto (`direction`).
- [ ] Al elegir `Parada 3` y un destino cercano a `Parada 1`, la app muestra *«Sin combinación válida en este sentido»*.
- [ ] `npm run test` y `npm run build` siguen pasando sin cambios al esquema ni a las políticas RLS.
