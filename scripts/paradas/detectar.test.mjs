import { describe, expect, it } from 'vitest'
import { aGeoJson, aSqlCandidatas, distanciaM, leerCsv, leerGpx, sacarParadas } from './detectar.mjs'

const T0 = Date.parse('2026-12-23T14:00:00Z')
const A = { lat: 13.695238, lng: -89.200547 }
const B = { lat: 13.69299, lng: -89.219309 }
const C = { lat: 13.68229, lng: -89.24227 }

/** Recorrido simulado: un punto cada 3 s, a ~8 m/s, con detenciones. */
function simular(tramos) {
  const puntos = []
  let t = T0
  let pos = tramos[0].desde
  for (const tramo of tramos) {
    if (tramo.quieto) {
      for (let s = 0; s <= tramo.quieto; s += 3) {
        // ruido de ±3 m
        puntos.push({ lat: pos.lat + ((s % 7) - 3) * 1e-5 * 0.9, lng: pos.lng, t, precision: 6 })
        t += 3000
      }
      continue
    }
    if (!tramo.hasta) continue
    const total = distanciaM(pos, tramo.hasta)
    const pasos = Math.max(1, Math.round(total / 24))
    const desde = pos
    for (let k = 1; k <= pasos; k++) {
      pos = { lat: desde.lat + ((tramo.hasta.lat - desde.lat) * k) / pasos, lng: desde.lng + ((tramo.hasta.lng - desde.lng) * k) / pasos }
      puntos.push({ ...pos, t, precision: 8 })
      t += 3000
    }
  }
  return puntos
}

describe('sacarParadas', () => {
  const recorrido = simular([
    { desde: A, quieto: 45 },
    { hasta: B },
    { quieto: 30 },
    { hasta: C },
    { quieto: 400 },
  ])

  it('encuentra las detenciones y marca la terminal', () => {
    const { paradas } = sacarParadas(recorrido)
    expect(paradas).toHaveLength(3)
    expect(distanciaM(paradas[0], A)).toBeLessThan(15)
    expect(distanciaM(paradas[1], B)).toBeLessThan(15)
    expect(distanciaM(paradas[2], C)).toBeLessThan(15)
    expect(paradas[1].tipo).toBe('parada o semáforo')
    expect(paradas[2].tipo).toBe('terminal o descanso')
    expect(paradas.map((p) => p.n)).toEqual([1, 2, 3])
  })

  it('no cuenta un frenazo corto', () => {
    const { paradas } = sacarParadas(simular([{ desde: A }, { hasta: B }, { quieto: 6 }, { hasta: C }]))
    expect(paradas).toHaveLength(0)
  })

  it('junta dos pasadas por la misma parada', () => {
    const ida = simular([{ desde: A }, { hasta: B }, { quieto: 30 }, { hasta: C }])
    const vuelta = simular([{ desde: C }, { hasta: B }, { quieto: 21 }, { hasta: A }]).map((p) => ({ ...p, t: p.t + 3600000 }))
    const { paradas } = sacarParadas([...ida, ...vuelta])
    const enB = paradas.filter((p) => distanciaM(p, B) < 40)
    expect(enB).toHaveLength(1)
    expect(enB[0].veces).toBe(2)
  })

  it('descarta puntos con mala precisión', () => {
    const malos = simular([{ desde: B, quieto: 60 }]).map((p) => ({ ...p, precision: 200 }))
    const r = sacarParadas(malos)
    expect(r.usados).toBe(0)
    expect(r.paradas).toHaveLength(0)
  })
})

describe('lectura', () => {
  it('lee el CSV del SQL Editor', () => {
    const csv = 'lat,lng,accuracy_m,speed_mps,recorded_at\n13.69,-89.21,8,4,2026-12-23 14:00:00+00\n"13.70","-89.22",,,2026-12-23 14:00:03+00\n'
    expect(leerCsv(csv)).toEqual([
      { lat: 13.69, lng: -89.21, precision: 8, t: Date.parse('2026-12-23T14:00:00Z') },
      { lat: 13.7, lng: -89.22, precision: null, t: Date.parse('2026-12-23T14:00:03Z') },
    ])
  })

  it('avisa si faltan columnas', () => {
    expect(() => leerCsv('a,b\n1,2')).toThrow('lat, lng y recorded_at')
  })

  it('lee un GPX', () => {
    const gpx = `<gpx><trk><trkseg>
      <trkpt lat="13.69" lon="-89.21"><ele>700</ele><time>2026-12-23T14:00:00Z</time><hdop>1.2</hdop></trkpt>
      <trkpt lon="-89.22" lat="13.70"><time>2026-12-23T14:00:03Z</time></trkpt>
    </trkseg></trk></gpx>`
    expect(leerGpx(gpx)).toEqual([
      { lat: 13.69, lng: -89.21, t: Date.parse('2026-12-23T14:00:00Z'), precision: 6 },
      { lat: 13.7, lng: -89.22, t: Date.parse('2026-12-23T14:00:03Z'), precision: null },
    ])
  })

  it('arma GeoJSON con lng, lat', () => {
    const g = aGeoJson([{ n: 1, lat: 13.69, lng: -89.21, veces: 1, segundosPromedio: 30, tipo: 'x', primeraLlegada: 'y' }])
    expect(g.features[0].geometry.coordinates).toEqual([-89.21, 13.69])
  })
})

describe('aSqlCandidatas', () => {
  const paradas = [
    { n: 1, lat: 13.6952321, lng: -89.2005449, veces: 2, segundosPromedio: 44.6, primeraLlegada: '2026-12-23T14:00:00.000Z', tipo: 'parada o semáforo' },
    { n: 2, lat: 13.68229, lng: -89.24227, veces: 1, segundosPromedio: 420, primeraLlegada: 'x', tipo: 'terminal o descanso' },
  ]

  it('arma el INSERT para la tabla de prueba', () => {
    expect(aSqlCandidatas(paradas, 2)).toBe(
      'insert into public.stop_candidates\n' +
      '  (route_id, lat, lng, visits, avg_seconds, first_seen_at, kind, source)\nvalues\n' +
      "  (2, 13.695232, -89.200545, 2, 45, '2026-12-23T14:00:00.000Z', 'parada', 'trayecto'),\n" +
      "  (2, 13.682290, -89.242270, 1, 420, null, 'terminal', 'trayecto');\n"
    )
  })

  it.each([0, -1, 1.5, 40000, NaN])('rechaza el id de ruta %s', (id) => {
    expect(() => aSqlCandidatas(paradas, id)).toThrow('id de ruta')
  })

  it('no mete texto del archivo en el SQL', () => {
    const malo = [{ ...paradas[0], lat: "13.7'); drop table stops; --" }]
    expect(() => aSqlCandidatas(malo, 2)).toThrow('Coordenada inválida')
  })

  it('sin paradas devuelve un comentario', () => {
    expect(aSqlCandidatas([], 2)).toMatch(/^--/)
  })
})
