-- Ruta 102 | tramo urbano de demostración | 14-12-2026
-- TRAZADO INFERIDO. Sin validación de campo. No es el itinerario oficial de la 102.
-- Los tres puntos CONFIRMADOS son lugares de abordaje, no posiciones exactas de la 102.
-- https://migracion-www.elsalvador.com/turismo/playas-y-sol/buses-playas-la-libertad/1295441/2026/
-- https://elsalvador.cuentanos.org/es-es/articles/5921374766237
-- Origen aproximado, código 765GMQWX+3QW de la terminal (centro de celda).
-- https://wanderlog.com/es/place/details/12293628/punto-de-buses-de-la-102
-- Primer enlace a Gerardo Barrios INFERIDO, sin confirmar maniobra de salida.
-- Resto del path INFERIDO sobre geometría vial de referencia VMT AB034B0,
-- OBJECTID 2, recorrido 01, índices 60..146 (base cero). No implica servicio 102.
-- Gerardo Barrios > 29 Av. Sur > Bulevar Venezuela > Alameda Araujo > La Ceiba.
-- Douglas-Peucker 15 m por tramos, conservando proyecciones y giro en 29 Av.
-- https://services9.arcgis.com/4ZwMO9wShTnUDuWy/arcgis/rest/services/AB034B0/FeatureServer
-- Paradas intermedias por OBJECTID del VMT. Coordenadas de geometry en WGS84.
-- https://services9.arcgis.com/4ZwMO9wShTnUDuWy/ArcGIS/rest/services/Recorridos_y_paradas_de_rutas_de_El_Salvador_WFL1/FeatureServer/0
-- Copia consultada del 29-11-2026, blob 846d8fc418c1fce4d29ae4b4eb5e0a6047433abf
-- https://github.com/Loshtpaht/rutas-gran-san-salvador/blob/main/dist/routes.json
-- La Ceiba y destinos © colaboradores de OpenStreetMap, ODbL
-- https://www.openstreetmap.org/copyright
-- https://mapcarta.com/es/N4279657197
-- Las ubicaciones con cinco decimales se completan con un cero de formato.
-- Solo para el MVP de una ruta. Sustituye TODAS las paradas de ruta 1,
-- TODOS los destinos y la asignación previa del vehículo 1.
-- Crear primero motorista@demo.sv en Auth > Users. Detener el GPS antes de cargar.

begin;

do $check$
begin
  if (select count(*) from auth.users where email = 'motorista@demo.sv') <> 1 then
    raise exception 'Se requiere exactamente una cuenta motorista@demo.sv en Auth > Users';
  end if;
  if not exists (select 1 from public.routes where id = 1)
     or not exists (select 1 from public.vehicles where id = 1)
     or not exists (select 1 from public.vehicle_status where vehicle_id = 1) then
    raise exception 'Falta la ruta 1, el vehículo 1 o su fila de estado';
  end if;
end;
$check$;

update public.routes
set name = 'Ruta 102', direction = 'Hacia La Libertad',
    path = '[
      [13.695238,-89.200547],
      [13.695869,-89.200355],
      [13.695226,-89.207208],
      [13.694074,-89.207313],
      [13.692348,-89.207467],
      [13.692077,-89.207634],
      [13.691716,-89.209682],
      [13.691730,-89.211902],
      [13.691533,-89.215774],
      [13.691937,-89.217803],
      [13.692894,-89.219339],
      [13.693576,-89.222306],
      [13.694118,-89.225531],
      [13.692562,-89.228812],
      [13.692378,-89.229308],
      [13.692454,-89.230325],
      [13.690303,-89.231726],
      [13.686456,-89.236957],
      [13.684242,-89.239968],
      [13.682297,-89.242180]
    ]'::jsonb
where id = 1;

delete from public.stops where route_id = 1;
insert into public.stops (id, route_id, seq, name, lat, lng) values
  (1, 1, 1, 'Cementerio de Los Ilustres', 13.695238,-89.200547), -- CONFIRMADA por nombre. Coordenada INFERIDA del centro de MQWX+3QW.
  (2, 1, 2, '29 Avenida Sur y 12 Calle Poniente', 13.694071,-89.207276), -- INFERIDA para 102, VMT 2305.
  (3, 1, 3, 'Bulevar Venezuela y 41 Avenida Sur', 13.691840,-89.211906), -- INFERIDA para 102, VMT 2152 (entre 3 de Mayo y 41 Av. Sur).
  (4, 1, 4, 'Terminal de Occidente', 13.692990,-89.219309), -- CONFIRMADA por nombre. Coordenada INFERIDA para 102, VMT 2249.
  (5, 1, 5, 'Instituto Técnico Industrial', 13.693613,-89.222297), -- INFERIDA para 102, VMT 2287.
  (6, 1, 6, 'Alameda Araujo y Bulevar Venezuela', 13.692526,-89.228794), -- INFERIDA para 102, VMT 2184.
  (7, 1, 7, 'Feria Internacional', 13.686448,-89.236951), -- INFERIDA para 102, VMT 1733 (nombre histórico).
  (8, 1, 8, 'La Ceiba de Guadalupe', 13.682290,-89.242270); -- CONFIRMADA por nombre. Coordenada INFERIDA para 102, OSM N4279657197.

delete from public.destinations;
insert into public.destinations (id, name, lat, lng) values
  (1, 'Basílica de Guadalupe', 13.681500, -89.241880), -- https://mapcarta.com/es/W382298041
  (2, 'Cementerio de Los Ilustres', 13.693890, -89.198860), -- https://mapcarta.com/es/W18749435
  (3, 'Terminal de Occidente', 13.693570, -89.219250); -- https://mapcarta.com/es/W459658721

update public.vehicles set route_id = 1, public_label = '102 · Unidad 1' where id = 1;
update public.vehicle_status
set lat = null, lng = null, source = 'gps', is_active = false
where vehicle_id = 1;

do $assign$
declare
  motorista public.drivers.user_id%type;
begin
  select id into strict motorista from auth.users where email = 'motorista@demo.sv';
  delete from public.drivers where vehicle_id = 1 and user_id <> motorista;
  insert into public.drivers (user_id, display_name, vehicle_id)
  values (motorista, 'Motorista 102', 1)
  on conflict (user_id) do update
    set vehicle_id = excluded.vehicle_id, display_name = excluded.display_name;
end;
$assign$;

commit;

-- Verificaciones de lectura. Ejecutar aparte después de confirmar la carga.
/*
select seq, name, lat, lng from public.stops where route_id = 1 order by seq;

-- Haversine, radio terrestre de 6371000 m. Cada fila debe indicar menos_de_30_m = true.
with vertices as (
  select n, (p->>0)::float8 as lat, (p->>1)::float8 as lng
  from public.routes r
  cross join lateral jsonb_array_elements(r.path) with ordinality as puntos(p,n)
  where r.id = 1
), pares as (
  select null::smallint as seq, lat, lng,
         lag(lat) over (order by n) as lat2, lag(lng) over (order by n) as lng2
  from vertices
  union all
  select s.seq, s.lat, s.lng, v.lat, v.lng
  from public.stops s cross join vertices v where s.route_id = 1
), distancias as (
  select seq, 12742000.0 * asin(sqrt(least(1.0,
    power(sin(radians(lat2-lat)/2),2) +
    cos(radians(lat))*cos(radians(lat2))*power(sin(radians(lng2-lng)/2),2)
  ))) as metros
  from pares where lat2 is not null
), minimos as (
  select seq, min(metros) as distancia from distancias where seq is not null group by seq
)
select s.seq, s.name,
       (select round((sum(metros)/1000)::numeric,3) from distancias where seq is null) as longitud_km,
       round(m.distancia::numeric,2) as vertice_mas_cercano_m,
       m.distancia < 30 as menos_de_30_m
from public.stops s left join minimos m using (seq)
where s.route_id = 1 order by s.seq;

select d.display_name, d.vehicle_id, u.email
from public.drivers d join auth.users u on u.id = d.user_id where d.vehicle_id = 1;
*/
