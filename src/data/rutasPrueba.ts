/**
 * DATOS DE PRUEBA: rutas 101A-1, 34B y 42C de San Salvador, en sus dos sentidos.
 *
 * Fuente: registros públicos del Viceministerio de Transporte (VMT) de El Salvador,
 * servicios ArcGIS https://services9.arcgis.com/4ZwMO9wShTnUDuWy/arcgis/rest/services/
 * (paradas con edición de datos de 2022), tomados de la copia del 29-11-2026 en
 * https://github.com/Loshtpaht/rutas-gran-san-salvador (dist/routes.json).
 * Licencia: la fuente no publica una licencia explícita; se usan solo como datos de
 * prueba locales, no como el servicio vigente ni con horarios o tarifas.
 *
 * Se regeneran con `python3 scripts/build-rutas-prueba.py ruta/a/routes.json`.
 * No se cargan en Supabase: viven solo en el navegador cuando se activan.
 */
import data from './rutasPrueba.json'
import type { RouteRow, StopRow } from '../types/transit'

export interface TestRoute extends RouteRow {
  stops: StopRow[]
}

export const RUTAS_PRUEBA: TestRoute[] = data.routes.map((route) => ({
  id: route.id,
  name: route.name,
  direction: route.direction,
  path: route.path.map(([lat, lng]) => [lat, lng] as [number, number]),
  stops: route.stops,
}))

export const AVISO_RUTAS_PRUEBA = data.aviso
