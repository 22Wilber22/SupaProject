"""Genera src/data/rutasPrueba.json: tres rutas reales de San Salvador como DATOS DE PRUEBA.

Uso:
    python3 scripts/build-rutas-prueba.py ruta/a/routes.json

Entrada: dist/routes.json de https://github.com/Loshtpaht/rutas-gran-san-salvador
(geometrías y paradas tomadas de los servicios ArcGIS públicos del Viceministerio
de Transporte, https://services9.arcgis.com/4ZwMO9wShTnUDuWy/arcgis/rest/services/).

Para cada ruta se toman los dos sentidos. Cada sentido usa las paradas cuyo código
(I/R) cae sobre su trazado, a menos de 30 m, ordenadas por avance. El trazado se
simplifica con Douglas-Peucker. Solo usa la biblioteca estándar.
"""

import json
import math
import sys
from pathlib import Path

RUTAS = ['101A-1', '34B', '42C']
MAX_STOP_TO_PATH_M = 30
MIN_GAP_BETWEEN_STOPS_M = 25
SIMPLIFY_TOLERANCE_M = 10
ROUTE_ID_BASE = 9001
STOP_ID_BASE = 900001
EARTH_RADIUS_M = 6371000
LOWER_WORDS = {
    'y', 'e', 'de', 'del', 'la', 'las', 'el', 'los', 'a', 'al', 'en', 'entre',
    'por', 'con', 'frente', 'sobre', 'o',
}
KEEP_UPPER = {'CA', 'DR', 'UCA', 'ISSS'}
STREET_WORDS = {'Avenida', 'Calle', 'Senda', 'Pasaje', 'Polígono', 'Block'}

OUT = Path(__file__).resolve().parent.parent / 'src' / 'data' / 'rutasPrueba.json'


def haversine(a, b):
    la1, lo1, la2, lo2 = map(math.radians, (a[0], a[1], b[0], b[1]))
    h = (math.sin((la2 - la1) / 2) ** 2
         + math.cos(la1) * math.cos(la2) * math.sin((lo2 - lo1) / 2) ** 2)
    return 2 * EARTH_RADIUS_M * math.asin(min(1.0, math.sqrt(h)))


def project(path, point):
    """Distancia al trazado y avance en metros (misma idea que projectPointOntoPath)."""
    cos_ref = math.cos(math.radians(point[0]))
    best_dist, best_progress, walked = math.inf, 0.0, 0.0
    for a, b in zip(path, path[1:]):
        ax, ay, bx, by = a[1] * cos_ref, a[0], b[1] * cos_ref, b[0]
        px, py = point[1] * cos_ref, point[0]
        dx, dy = bx - ax, by - ay
        length_sq = dx * dx + dy * dy
        t = 0.0 if length_sq == 0 else max(0.0, min(1.0, ((px - ax) * dx + (py - ay) * dy) / length_sq))
        closest = (a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t)
        dist = haversine(point, closest)
        segment = haversine(a, b)
        if dist < best_dist:
            best_dist, best_progress = dist, walked + segment * t
        walked += segment
    return best_dist, best_progress


def simplify(path, tolerance):
    """Douglas-Peucker con distancia en metros."""
    if len(path) < 3:
        return path
    first, last = path[0], path[-1]
    worst_index, worst_dist = 0, -1.0
    for i in range(1, len(path) - 1):
        dist, _ = project([first, last], path[i])
        if dist > worst_dist:
            worst_index, worst_dist = i, dist
    if worst_dist <= tolerance:
        return [first, last]
    left = simplify(path[: worst_index + 1], tolerance)
    right = simplify(path[worst_index:], tolerance)
    return left[:-1] + right


def readable(name):
    words = []
    for i, word in enumerate(name.split()):
        lower = word.lower()
        after_street = i > 0 and words[-1] in STREET_WORDS
        if i > 0 and lower in LOWER_WORDS and not after_street:
            words.append(lower)
        elif word in KEEP_UPPER or any(ch.isdigit() for ch in word) or len(word) == 1 or (
            len(word) <= 3 and not any(c in 'AEIOU' for c in word)
        ):
            words.append(word)
        else:
            words.append(lower[:1].upper() + lower[1:])
    return ' '.join(words)


def build_direction(source, path_index, route_id, next_stop_id):
    path = [(c[1], c[0]) for c in source['animationPaths'][path_index]]
    stops_by_code = {}
    for feature in source['stops']:
        code = feature['properties']['Cod']
        lng, lat = feature['geometry']['coordinates']
        dist, progress = project(path, (lat, lng))
        if dist <= MAX_STOP_TO_PATH_M:
            stops_by_code.setdefault(code, []).append(
                (progress, lat, lng, readable(feature['properties']['Parada_PGO'])))
    on_path = max(stops_by_code.values(), key=len)
    on_path.sort()

    stops, last = [], None
    for progress, lat, lng, name in on_path:
        if last is not None and haversine(last, (lat, lng)) < MIN_GAP_BETWEEN_STOPS_M:
            continue
        stops.append({
            'id': next_stop_id + len(stops),
            'route_id': route_id,
            'seq': len(stops) + 1,
            'name': name,
            'lat': round(lat, 6),
            'lng': round(lng, 6),
        })
        last = (lat, lng)

    origin, destination = [part.strip() for part in source['title'].split('/')]
    heads_east = path[-1][1] > path[0][1]
    toward = destination if heads_east else origin
    return {
        'id': route_id,
        'name': f"Ruta {source['id']}",
        'direction': f'Hacia {toward}',
        'path': [[round(lat, 6), round(lng, 6)] for lat, lng in simplify(path, SIMPLIFY_TOLERANCE_M)],
        'stops': stops,
    }


def main():
    data = json.loads(Path(sys.argv[1]).read_text(encoding='utf-8'))
    by_id = {r['id']: r for r in data}
    routes, route_id, stop_id = [], ROUTE_ID_BASE, STOP_ID_BASE
    for key in RUTAS:
        source = by_id[key]
        for path_index in range(len(source['animationPaths'])):
            route = build_direction(source, path_index, route_id, stop_id)
            routes.append(route)
            route_id += 1
            stop_id += len(route['stops'])
    fetched = {by_id[k].get('fetchedAt') for k in RUTAS}
    OUT.parent.mkdir(parents=True, exist_ok=True)
    OUT.write_text(json.dumps({
        'aviso': 'DATOS DE PRUEBA. Recorridos y paradas aproximados de registros del VMT; no son el servicio vigente.',
        'fuente': 'Viceministerio de Transporte de El Salvador, servicios ArcGIS públicos, vía github.com/Loshtpaht/rutas-gran-san-salvador',
        'descargado': sorted(x for x in fetched if x),
        'routes': routes,
    }, ensure_ascii=False, separators=(',', ':')) + '\n', encoding='utf-8')
    for r in routes:
        print(r['id'], r['name'], r['direction'], len(r['path']), 'vértices', len(r['stops']), 'paradas')


if __name__ == '__main__':
    main()
