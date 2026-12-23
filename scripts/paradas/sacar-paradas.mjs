#!/usr/bin/env node
/**
 * Uso:
 *   node scripts/paradas/sacar-paradas.mjs trayecto.csv
 *   node scripts/paradas/sacar-paradas.mjs recorrido.gpx --radio 30 --min-seg 15 --geojson paradas.geojson
 *   node scripts/paradas/sacar-paradas.mjs trayecto.csv --sql 2 > candidatas.sql
 *
 * El CSV sale del SQL Editor (consulta en supabase/trayecto-102.sql, sección EXPORTAR).
 * El GPX sale de una app de GPS (GPSLogger, Geo Tracker, Open GPX Tracker).
 * El GeoJSON se puede abrir en https://geojson.io para ver las paradas en el mapa.
 * --sql <ruta> imprime solo el INSERT para la tabla de prueba stop_candidates
 * (supabase/paradas-candidatas.sql), listo para pegar en el SQL Editor.
 */
import { readFileSync, writeFileSync } from 'node:fs'
import { aGeoJson, aSqlCandidatas, leerCsv, leerGpx, OPCIONES, sacarParadas } from './detectar.mjs'

const BANDERAS = { '--radio': 'radioM', '--min-seg': 'minSeg', '--juntar': 'juntarM', '--precision-max': 'precisionMaxM' }

function main(args) {
  const archivo = args.find((a, i) => !a.startsWith('--') && !args[i - 1]?.startsWith('--'))
  if (!archivo) {
    console.error('Uso: node scripts/paradas/sacar-paradas.mjs <trayecto.csv|recorrido.gpx> [--radio 30] [--min-seg 15] [--juntar 40] [--precision-max 50] [--geojson salida.geojson] [--sql <id de ruta>]')
    process.exit(1)
  }
  const opciones = { ...OPCIONES }
  let salidaGeo = null
  let rutaSql = null
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--geojson') salidaGeo = args[i + 1]
    else if (args[i] === '--sql') rutaSql = Number(args[i + 1])
    else if (BANDERAS[args[i]]) {
      const n = Number(args[i + 1])
      if (!Number.isFinite(n) || n <= 0) throw new Error(`Valor inválido para ${args[i]}`)
      opciones[BANDERAS[args[i]]] = n
    }
  }

  const texto = readFileSync(archivo, 'utf8')
  const puntos = /\.gpx$/i.test(archivo) ? leerGpx(texto) : leerCsv(texto)
  const { usados, descartados, paradas } = sacarParadas(puntos, opciones)

  if (rutaSql !== null) {
    // Solo el SQL en la salida, para poder redirigirlo a un archivo.
    process.stdout.write(aSqlCandidatas(paradas, rutaSql, /\.gpx$/i.test(archivo) ? 'gpx' : 'trayecto'))
    return
  }

  console.log(`Puntos: ${usados} usados, ${descartados} descartados (precisión mala o datos incompletos).`)
  console.log(`Paradas candidatas: ${paradas.length} (quieto ≥ ${opciones.minSeg} s en ${opciones.radioM} m).`)
  console.table(paradas.map(({ n, lat, lng, veces, segundosPromedio, tipo, primeraLlegada }) => ({
    n, lat, lng, veces, seg: segundosPromedio, tipo,
    hora: new Date(primeraLlegada).toLocaleTimeString('es-SV', { timeZone: 'America/El_Salvador' }),
  })))

  if (salidaGeo) {
    writeFileSync(salidaGeo, JSON.stringify(aGeoJson(paradas), null, 2))
    console.log(`GeoJSON guardado en ${salidaGeo}`)
  }
}

try {
  main(process.argv.slice(2))
} catch (err) {
  console.error(err instanceof Error ? err.message : 'No se pudo leer el archivo')
  process.exit(1)
}
