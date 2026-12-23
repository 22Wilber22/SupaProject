/**
 * Saca paradas candidatas de un trayecto GPS: lugares donde el bus se quedó quieto.
 *
 * 1. Descarta puntos con mala precisión.
 * 2. Busca «estancias»: tramos seguidos de puntos que caben en un radio (radioM) durante
 *    al menos minSeg segundos.
 * 3. Junta las estancias cercanas entre sí (juntarM): si pasó dos veces por el mismo
 *    lugar, o se detuvo en dos puntos casi iguales, es una sola parada candidata.
 *
 * Un semáforo también es una estancia: el resultado es una lista para revisar a mano,
 * no paradas definitivas. Las estancias muy largas (más de 5 min) se marcan como
 * terminal o descanso.
 */

export const OPCIONES = Object.freeze({
  radioM: 30,
  minSeg: 15,
  juntarM: 40,
  precisionMaxM: 50,
  largaSeg: 300,
})

const RADIO_TIERRA_M = 6371000

export function distanciaM(a, b) {
  const rad = Math.PI / 180
  const dLat = (b.lat - a.lat) * rad
  const dLng = (b.lng - a.lng) * rad
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLng / 2) ** 2
  return 2 * RADIO_TIERRA_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

function centro(puntos) {
  const n = puntos.length
  return {
    lat: puntos.reduce((s, p) => s + p.lat, 0) / n,
    lng: puntos.reduce((s, p) => s + p.lng, 0) / n,
  }
}

/** Puntos válidos, ordenados por hora. Cada punto: { lat, lng, t (ms), precision? }. */
export function limpiar(puntos, precisionMaxM = OPCIONES.precisionMaxM) {
  return puntos
    .filter(
      (p) =>
        Number.isFinite(p.lat) &&
        Number.isFinite(p.lng) &&
        Number.isFinite(p.t) &&
        (p.precision == null || p.precision <= precisionMaxM)
    )
    .sort((a, b) => a.t - b.t)
}

export function estancias(puntos, { radioM, minSeg } = OPCIONES) {
  const salida = []
  let i = 0
  while (i < puntos.length) {
    let j = i + 1
    while (j < puntos.length && distanciaM(puntos[i], puntos[j]) <= radioM) j++
    const llegada = puntos[i].t
    const salidaT = puntos[j - 1].t
    if ((salidaT - llegada) / 1000 >= minSeg) {
      salida.push({ ...centro(puntos.slice(i, j)), llegada, salida: salidaT, segundos: (salidaT - llegada) / 1000 })
      i = j
    } else {
      i++
    }
  }
  return salida
}

export function juntar(lista, { juntarM, largaSeg } = OPCIONES) {
  const grupos = []
  for (const e of lista) {
    const g = grupos.find((x) => distanciaM(x, e) <= juntarM)
    if (g) {
      g.visitas.push(e)
      Object.assign(g, centro(g.visitas))
    } else {
      grupos.push({ lat: e.lat, lng: e.lng, visitas: [e] })
    }
  }
  return grupos
    .map((g) => {
      const total = g.visitas.reduce((s, v) => s + v.segundos, 0)
      const maxSeg = Math.max(...g.visitas.map((v) => v.segundos))
      return {
        lat: Number(g.lat.toFixed(6)),
        lng: Number(g.lng.toFixed(6)),
        veces: g.visitas.length,
        segundosPromedio: Math.round(total / g.visitas.length),
        primeraLlegada: new Date(Math.min(...g.visitas.map((v) => v.llegada))).toISOString(),
        tipo: maxSeg >= largaSeg ? 'terminal o descanso' : 'parada o semáforo',
      }
    })
    .sort((a, b) => a.primeraLlegada.localeCompare(b.primeraLlegada))
    .map((p, i) => ({ n: i + 1, ...p }))
}

export function sacarParadas(puntos, opciones = {}) {
  const o = { ...OPCIONES, ...opciones }
  const limpios = limpiar(puntos, o.precisionMaxM)
  return { usados: limpios.length, descartados: puntos.length - limpios.length, paradas: juntar(estancias(limpios, o), o) }
}

// ---------------------------------------------------------------------------
// Lectura de archivos
// ---------------------------------------------------------------------------

function numero(texto) {
  if (texto === undefined || texto === null || String(texto).trim() === '') return null
  const n = Number(texto)
  return Number.isFinite(n) ? n : null
}

function partirCsv(linea) {
  const campos = []
  let actual = ''
  let comillas = false
  for (const c of linea) {
    if (c === '"') comillas = !comillas
    else if (c === ',' && !comillas) {
      campos.push(actual)
      actual = ''
    } else actual += c
  }
  campos.push(actual)
  return campos.map((c) => c.trim())
}

/** CSV exportado del SQL Editor: columnas lat, lng, accuracy_m, recorded_at (en cualquier orden). */
export function leerCsv(texto) {
  const lineas = texto.split(/\r?\n/).filter((l) => l.trim() !== '')
  if (lineas.length === 0) return []
  const cab = partirCsv(lineas[0]).map((c) => c.toLowerCase())
  const col = (n) => cab.indexOf(n)
  const [iLat, iLng, iPrec, iT] = [col('lat'), col('lng'), col('accuracy_m'), col('recorded_at')]
  if (iLat < 0 || iLng < 0 || iT < 0) throw new Error('El CSV necesita las columnas lat, lng y recorded_at')
  return lineas.slice(1).map((l) => {
    const c = partirCsv(l)
    return { lat: numero(c[iLat]), lng: numero(c[iLng]), precision: iPrec >= 0 ? numero(c[iPrec]) : null, t: Date.parse(c[iT]) }
  })
}

/** GPX de apps como GPSLogger, Geo Tracker u Open GPX Tracker. */
export function leerGpx(texto) {
  const puntos = []
  const re = /<trkpt\b([^>]*)>([\s\S]*?)<\/trkpt>/g
  let m
  while ((m = re.exec(texto)) !== null) {
    const attrs = m[1]
    const cuerpo = m[2]
    const lat = numero(/\blat="([^"]*)"/.exec(attrs)?.[1])
    const lng = numero(/\blon="([^"]*)"/.exec(attrs)?.[1])
    const t = Date.parse(/<time>([^<]*)<\/time>/.exec(cuerpo)?.[1] ?? '')
    const hdop = numero(/<hdop>([^<]*)<\/hdop>/.exec(cuerpo)?.[1])
    // GPX no trae precisión en metros; hdop × 5 m es una aproximación usual.
    puntos.push({ lat, lng, t, precision: hdop === null ? null : hdop * 5 })
  }
  return puntos
}

export function aGeoJson(paradas) {
  return {
    type: 'FeatureCollection',
    features: paradas.map((p) => ({
      type: 'Feature',
      geometry: { type: 'Point', coordinates: [p.lng, p.lat] },
      properties: { n: p.n, veces: p.veces, segundos: p.segundosPromedio, tipo: p.tipo, llegada: p.primeraLlegada },
    })),
  }
}

const MAX_ROUTE_ID = 32767

/**
 * INSERT para public.stop_candidates (supabase/paradas-candidatas.sql). Solo lleva números,
 * fechas ISO y valores fijos: nada del archivo de entrada va como texto en el SQL.
 */
export function aSqlCandidatas(paradas, routeId, source = 'trayecto') {
  if (!Number.isInteger(routeId) || routeId <= 0 || routeId > MAX_ROUTE_ID) {
    throw new Error('El id de ruta debe ser un entero entre 1 y 32767')
  }
  if (source !== 'trayecto' && source !== 'gpx') throw new Error('Origen inválido')
  if (paradas.length === 0) return '-- No hay paradas candidatas para cargar.\n'
  const filas = paradas.map((p) => {
    const lat = Number(p.lat)
    const lng = Number(p.lng)
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) throw new Error('Coordenada inválida')
    const veces = Math.max(1, Math.round(Number(p.veces) || 1))
    const seg = Math.max(0, Math.round(Number(p.segundosPromedio) || 0))
    const t = Date.parse(p.primeraLlegada)
    const llegada = Number.isFinite(t) ? `'${new Date(t).toISOString()}'` : 'null'
    const kind = p.tipo === 'terminal o descanso' ? 'terminal' : 'parada'
    return `  (${routeId}, ${lat.toFixed(6)}, ${lng.toFixed(6)}, ${veces}, ${seg}, ${llegada}, '${kind}', '${source}')`
  })
  return (
    'insert into public.stop_candidates\n' +
    '  (route_id, lat, lng, visits, avg_seconds, first_seen_at, kind, source)\nvalues\n' +
    filas.join(',\n') +
    ';\n'
  )
}
