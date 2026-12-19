// Prueba de carga: N buses mandando GPS como DriverView y M pasajeros cargando datos y
// escuchando la posición en vivo como useTransitData. Correr primero preparar.mjs.
//
// Variables (todas opcionales salvo destino y CARGA_PASSWORD):
//   CARGA_BUSES=1000            buses que transmiten (deben estar preparados)
//   CARGA_PASAJEROS=1000        pasajeros conectados
//   CARGA_DURACION_SEG=120      tiempo con todos conectados
//   CARGA_RAMPA_SEG=60          tiempo para ir conectando a todos
//   CARGA_INTERVALO_MS=3000     cada cuánto manda GPS un bus (la app usa 3000)
//   CARGA_MODO=repartido        repartido: cada pasajero sigue un bus al azar
//                               mismo: todos siguen el mismo bus (como hoy, que todos ven el Micro 1)
//   CARGA_RECARGA_SEG=0         si > 0, cada pasajero recarga rutas/paradas cada tantos segundos
//   CARGA_LOGIN_PARALELO=20     inicios de sesión de motorista a la vez
//   CARGA_AVISO=broadcast       broadcast: como la app hoy (REST al canal privado del bus; la tabla cada 6 s)
//                               postgres: como antes (update cada vez y pasajeros con postgres_changes)
//   CARGA_SALIDA=ruta.json      dónde guardar el reporte (por defecto scripts/carga/resultados/)
import { mkdirSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { monitorEventLoopDelay } from 'node:perf_hooks'
import {
  Errores,
  MAX_BUSES,
  Medida,
  RUTA_CARGA_ID,
  correoMotorista,
  enParalelo,
  esperar,
  fallar,
  leerDestino,
  leerEntero,
  nuevoCliente,
  puntoEnFraccion,
  vehiculoId,
} from './comun.mjs'
import { LIVE_EVENT, PERSIST_INTERVAL_MS, liveTopic, publicarRest } from './aviso.mjs'

const destino = leerDestino()
const cfg = {
  buses: leerEntero('CARGA_BUSES', 1000, { min: 0, max: MAX_BUSES }),
  pasajeros: leerEntero('CARGA_PASAJEROS', 1000, { min: 0, max: 50_000 }),
  duracionSeg: leerEntero('CARGA_DURACION_SEG', 120, { min: 5 }),
  rampaSeg: leerEntero('CARGA_RAMPA_SEG', 60, { min: 0 }),
  intervaloMs: leerEntero('CARGA_INTERVALO_MS', 3000, { min: 250 }),
  recargaSeg: leerEntero('CARGA_RECARGA_SEG', 0),
  loginParalelo: leerEntero('CARGA_LOGIN_PARALELO', 20, { min: 1, max: 500 }),
  modo: process.env.CARGA_MODO ?? 'repartido',
  aviso: process.env.CARGA_AVISO ?? 'broadcast',
}
if (!['broadcast', 'postgres'].includes(cfg.aviso)) fallar('CARGA_AVISO debe ser "broadcast" o "postgres".')
const conBroadcast = cfg.aviso === 'broadcast'
if (!['repartido', 'mismo'].includes(cfg.modo)) fallar('CARGA_MODO debe ser "repartido" o "mismo".')
const password = process.env.CARGA_PASSWORD
if (cfg.buses > 0 && !password) fallar('Falta CARGA_PASSWORD (la misma que usaste en preparar.mjs).')

const m = {
  login: new Medida('login motorista'),
  perfil: new Medida('perfil motorista (drivers)'),
  gps: new Medida(conBroadcast ? 'envío GPS en vivo (broadcast REST)' : 'envío GPS (update vehicle_status)'),
  guardado: new Medida('guardado en vehicle_status'),
  cargaInicial: new Medida('carga inicial pasajero (5 consultas)'),
  consulta: {
    routes: new Medida('select routes'),
    stops: new Medida('select stops'),
    destinations: new Medida('select destinations'),
    vehicles: new Medida('select vehicles'),
    vehicle_status: new Medida('select vehicle_status'),
  },
  suscripcion: new Medida('suscripción realtime'),
  entrega: new Medida('GPS enviado → pasajero lo recibe'),
}
const errores = new Errores()
const cont = { gpsOk: 0, guardados: 0, eventos: 0, esperados: 0, suscritos: 0, busesActivos: 0, suscFallidas: 0 }
const ultimoEnvio = new Map() // vehicle_id -> ms de inicio del último envío
const suscritosPorBus = new Map() // vehicle_id -> pasajeros escuchándolo
const clientes = []
let detener = false

const lag = monitorEventLoopDelay({ resolution: 20 })
lag.enable()

function busAlAzar() {
  if (cfg.modo === 'mismo' || cfg.buses === 0) return vehiculoId(1)
  return vehiculoId(1 + Math.floor(Math.random() * cfg.buses))
}

async function cargarTrazado() {
  const c = nuevoCliente(destino.url, destino.anon)
  const { data, error } = await c.from('routes').select('path').eq('id', RUTA_CARGA_ID).maybeSingle()
  if (error) fallar(`No pude leer la ruta de carga: ${error.message}`)
  if (!data) fallar('No existe la ruta de carga. Corré primero scripts/carga/preparar.mjs.')
  return data.path
}

// ---------- Bus (motorista) ----------
async function iniciarBus(n, trazado) {
  const cliente = nuevoCliente(destino.url, destino.anon)
  clientes.push(cliente)

  let t = performance.now()
  const login = await cliente.auth.signInWithPassword({ email: correoMotorista(n), password })
  m.login.agregar(performance.now() - t)
  if (login.error) {
    errores.agregar('login', login.error.message)
    return null
  }

  t = performance.now()
  const perfil = await cliente.from('drivers').select('user_id, display_name, vehicle_id').maybeSingle()
  m.perfil.agregar(performance.now() - t)
  if (perfil.error || !perfil.data) {
    errores.agregar('perfil', perfil.error?.message ?? 'sin fila en drivers')
    return null
  }
  // Con Broadcast el bus publica por REST (como publishLivePosition): no abre websocket.
  return {
    cliente,
    token: login.data.session.access_token,
    vehicleId: perfil.data.vehicle_id,
    fraccion: Math.random(),
    trazado,
    guardadoMs: 0,
  }
}

async function guardar(bus, patch) {
  const inicio = performance.now()
  const { error } = await bus.cliente
    .from('vehicle_status')
    .update(patch)
    .eq('vehicle_id', bus.vehicleId)
    .select('vehicle_id, lat, lng, source, is_active, updated_at')
    .single()
  m.guardado.agregar(performance.now() - inicio)
  if (error) {
    errores.agregar('guardado', error.message)
    return false
  }
  cont.guardados++
  return true
}

// Como DriverView.sendUpdate con Broadcast: siempre en vivo, y a la tabla cada PERSIST_INTERVAL_MS
// o al arrancar/detener.
async function enviarBroadcast(bus, patch, posicion) {
  const ahora = Date.now()
  const persistir = !patch.is_active || bus.guardadoMs === 0 || ahora - bus.guardadoMs >= PERSIST_INTERVAL_MS
  const inicio = performance.now()
  ultimoEnvio.set(bus.vehicleId, inicio)
  const [envio, guardado] = await Promise.all([
    publicarRest({
      url: destino.url,
      anon: destino.anon,
      token: bus.token,
      vehicleId: bus.vehicleId,
      payload: { vehicle_id: bus.vehicleId, ...posicion },
    }),
    persistir ? guardar(bus, patch) : Promise.resolve(false),
  ])
  m.gps.agregar(performance.now() - inicio)
  if (guardado) bus.guardadoMs = ahora
  if (envio !== 202) {
    errores.agregar('gps en vivo', `HTTP ${envio}`)
    return
  }
  cont.gpsOk++
  cont.esperados += suscritosPorBus.get(bus.vehicleId) ?? 0
}

async function enviarGps(bus, patch, posicion) {
  if (conBroadcast) return enviarBroadcast(bus, patch, posicion)
  const inicio = performance.now()
  ultimoEnvio.set(bus.vehicleId, inicio)
  const { error } = await bus.cliente
    .from('vehicle_status')
    .update(patch)
    .eq('vehicle_id', bus.vehicleId)
    .select('vehicle_id, lat, lng, source, is_active, updated_at')
    .single()
  m.gps.agregar(performance.now() - inicio)
  if (error) {
    errores.agregar('gps', error.message)
    return
  }
  cont.gpsOk++
  cont.esperados += suscritosPorBus.get(bus.vehicleId) ?? 0
}

async function correrBus(bus) {
  cont.busesActivos++
  // Desfase al azar para que no manden todos en el mismo milisegundo.
  await esperar(Math.random() * cfg.intervaloMs)
  while (!detener) {
    const proximo = performance.now() + cfg.intervaloMs
    bus.fraccion = (bus.fraccion + 0.01) % 1
    const p = puntoEnFraccion(bus.trazado, bus.fraccion)
    const patch = { lat: Number(p.lat.toFixed(6)), lng: Number(p.lng.toFixed(6)), source: 'sim', is_active: true }
    bus.ultimo = patch
    await enviarGps(bus, patch, patch)
    await esperar(Math.max(0, proximo - performance.now()))
  }
  await enviarGps(bus, { is_active: false, source: 'sim' }, { lat: null, lng: null, ...bus.ultimo, is_active: false })
  cont.busesActivos--
}

// ---------- Pasajero ----------
async function cargaInicial(cliente, vehicleId) {
  const medir = async (nombre, consulta) => {
    const t = performance.now()
    const res = await consulta
    m.consulta[nombre].agregar(performance.now() - t)
    if (res.error) errores.agregar(`select ${nombre}`, res.error.message)
    return res
  }
  const t = performance.now()
  // Mismas 5 consultas que useTransitData.loadInitial, en paralelo.
  await Promise.all([
    medir('routes', cliente.from('routes').select('id, name, direction, path').order('id')),
    medir('stops', cliente.from('stops').select('id, route_id, seq, name, lat, lng').order('seq', { ascending: true })),
    medir('destinations', cliente.from('destinations').select('id, name, lat, lng').order('id')),
    medir('vehicles', cliente.from('vehicles').select('id, route_id, public_label').order('id')),
    medir(
      'vehicle_status',
      cliente
        .from('vehicle_status')
        .select('vehicle_id, lat, lng, source, is_active, updated_at')
        .eq('vehicle_id', vehicleId)
        .single()
    ),
  ])
  m.cargaInicial.agregar(performance.now() - t)
}

async function iniciarPasajero() {
  const cliente = nuevoCliente(destino.url, destino.anon)
  clientes.push(cliente)
  const vehicleId = busAlAzar()
  await cargaInicial(cliente, vehicleId)

  const t = performance.now()
  await new Promise((resolver) => {
    let listo = false
    const limite = setTimeout(() => {
      if (listo) return
      listo = true
      cont.suscFallidas++
      errores.agregar('realtime', 'no se suscribió en 20 s')
      resolver()
    }, 20_000)
    const alRecibir = () => {
      cont.eventos++
      const enviado = ultimoEnvio.get(vehicleId)
      if (enviado !== undefined) m.entrega.agregar(performance.now() - enviado)
    }
    // Igual que useTransitData: canal privado del bus (Broadcast) o postgres_changes (modo viejo).
    const canal = conBroadcast
      ? cliente.channel(liveTopic(vehicleId), { config: { private: true } }).on('broadcast', { event: LIVE_EVENT }, alRecibir)
      : cliente
          .channel(`vehicle-status-${vehicleId}`)
          .on(
            'postgres_changes',
            { event: 'UPDATE', schema: 'public', table: 'vehicle_status', filter: `vehicle_id=eq.${vehicleId}` },
            alRecibir
          )
    const listoAuth = (conBroadcast ? cliente.realtime.setAuth() : Promise.resolve()).catch(() => {})
    listoAuth.then(() => canal
      .subscribe((estado, err) => {
        if (estado === 'SUBSCRIBED' && !listo) {
          listo = true
          clearTimeout(limite)
          m.suscripcion.agregar(performance.now() - t)
          cont.suscritos++
          suscritosPorBus.set(vehicleId, (suscritosPorBus.get(vehicleId) ?? 0) + 1)
          resolver()
        } else if (estado === 'CHANNEL_ERROR' || estado === 'TIMED_OUT' || estado === 'CLOSED') {
          errores.agregar('realtime', `${estado} ${err?.message ?? ''}`.trim())
          if (!listo) {
            listo = true
            clearTimeout(limite)
            cont.suscFallidas++
            resolver()
          }
        }
      }))
  })

  if (cfg.recargaSeg > 0) {
    ;(async () => {
      while (!detener) {
        await esperar(cfg.recargaSeg * 1000 * (0.5 + Math.random()))
        if (!detener) await cargaInicial(cliente, vehicleId)
      }
    })()
  }
}

// ---------- Orquestación ----------
function progreso(inicio) {
  let previo = { gps: 0, eventos: 0, t: performance.now() }
  return setInterval(() => {
    const ahora = performance.now()
    const dt = (ahora - previo.t) / 1000
    const gpsS = ((cont.gpsOk - previo.gps) / dt).toFixed(1)
    const evS = ((cont.eventos - previo.eventos) / dt).toFixed(1)
    previo = { gps: cont.gpsOk, eventos: cont.eventos, t: ahora }
    console.log(
      `[${Math.round((ahora - inicio) / 1000)}s] buses ${cont.busesActivos}/${cfg.buses} · ` +
        `pasajeros suscritos ${cont.suscritos}/${cfg.pasajeros} · GPS/s ${gpsS} · eventos/s ${evS} · ` +
        `errores ${errores.total()} · lag del generador p99 ${Math.round(lag.percentile(99) / 1e6)} ms`
    )
  }, 10_000)
}

async function main() {
  console.log(
    `Prueba de carga contra ${destino.url}${destino.remoto ? ' (REMOTO)' : ''}\n` +
      `aviso=${cfg.aviso} buses=${cfg.buses} pasajeros=${cfg.pasajeros} modo=${cfg.modo} intervalo=${cfg.intervaloMs}ms ` +
      `rampa=${cfg.rampaSeg}s duración=${cfg.duracionSeg}s`
  )
  const trazado = await cargarTrazado()
  const inicio = performance.now()
  const timer = progreso(inicio)

  process.on('SIGINT', () => {
    console.log('\nCortando: los buses se marcan inactivos y se guarda el reporte…')
    detener = true
  })

  // Rampa: buses y pasajeros se van conectando de a poco durante CARGA_RAMPA_SEG.
  const tareasBuses = []
  const rampaBuses = (async () => {
    const espera = cfg.buses > 0 ? (cfg.rampaSeg * 1000) / cfg.buses : 0
    const nums = Array.from({ length: cfg.buses }, (_, i) => i + 1)
    let k = 0
    await enParalelo(nums, cfg.loginParalelo, async (n) => {
      if (detener) return
      await esperar(Math.max(0, inicio + k++ * espera - performance.now()))
      const bus = await iniciarBus(n, trazado)
      if (bus) tareasBuses.push(correrBus(bus))
    })
  })()

  const rampaPasajeros = (async () => {
    const espera = cfg.pasajeros > 0 ? (cfg.rampaSeg * 1000) / cfg.pasajeros : 0
    const pendientes = []
    for (let i = 0; i < cfg.pasajeros && !detener; i++) {
      await esperar(Math.max(0, inicio + i * espera - performance.now()))
      pendientes.push(iniciarPasajero().catch((e) => errores.agregar('pasajero', e?.message)))
    }
    await Promise.all(pendientes)
  })()

  await Promise.all([rampaBuses, rampaPasajeros])
  const tPleno = performance.now()
  console.log(`Todos conectados a los ${Math.round((tPleno - inicio) / 1000)} s. Midiendo ${cfg.duracionSeg} s a plena carga…`)

  // Las medidas de GPS y entrega en la fase plena son las que importan: se reinician aquí.
  const gpsRampa = m.gps.resumen()
  const entregaRampa = m.entrega.resumen()
  m.gps = new Medida(m.gps.nombre)
  m.entrega = new Medida(m.entrega.nombre)
  const base = { gpsOk: cont.gpsOk, guardados: cont.guardados, eventos: cont.eventos, esperados: cont.esperados }
  m.guardado = new Medida(m.guardado.nombre)

  const finPleno = performance.now() + cfg.duracionSeg * 1000
  while (!detener && performance.now() < finPleno) await esperar(250)
  const segPleno = (performance.now() - tPleno) / 1000
  const pleno = {
    gpsOk: cont.gpsOk - base.gpsOk,
    guardados: cont.guardados - base.guardados,
    eventos: cont.eventos - base.eventos,
    esperados: cont.esperados - base.esperados,
  }
  detener = true
  await Promise.all(tareasBuses)
  await esperar(2000) // margen para que lleguen los últimos eventos
  clearInterval(timer)

  const resumenConsultas = Object.fromEntries(Object.entries(m.consulta).map(([k, v]) => [k, v.resumen()]))
  const reporte = {
    fecha: new Date().toISOString(),
    destino: destino.url,
    remoto: destino.remoto,
    config: cfg,
    resultado: {
      busesTransmitiendo: tareasBuses.length,
      pasajerosSuscritos: cont.suscritos,
      suscripcionesFallidas: cont.suscFallidas,
      segundosAPlenaCarga: Math.round(segPleno),
      gpsPorSegundo: +(pleno.gpsOk / segPleno).toFixed(1),
      guardadosEnTablaPorSegundo: conBroadcast ? +(pleno.guardados / segPleno).toFixed(1) : null,
      gpsEsperadosPorSegundo: +(tareasBuses.length / (cfg.intervaloMs / 1000)).toFixed(1),
      eventosRealtimePorSegundo: +(pleno.eventos / segPleno).toFixed(1),
      eventosEntregadosVsEsperados: pleno.esperados === 0 ? null : +(pleno.eventos / pleno.esperados).toFixed(3),
      erroresTotales: errores.total(),
    },
    latenciasMs: {
      loginMotorista: m.login.resumen(),
      perfilMotorista: m.perfil.resumen(),
      gpsPlenaCarga: m.gps.resumen(),
      gpsDuranteRampa: gpsRampa,
      guardadoPlenaCarga: conBroadcast ? m.guardado.resumen() : null,
      cargaInicialPasajero: m.cargaInicial.resumen(),
      consultas: resumenConsultas,
      suscripcionRealtime: m.suscripcion.resumen(),
      entregaPlenaCarga: m.entrega.resumen(),
      entregaDuranteRampa: entregaRampa,
    },
    errores: errores.comoObjeto(),
    generador: { lagEventLoopP99Ms: Math.round(lag.percentile(99) / 1e6) },
  }

  const salida =
    process.env.CARGA_SALIDA ??
    join(dirname(fileURLToPath(import.meta.url)), 'resultados', `carga-${reporte.fecha.replace(/[:.]/g, '-')}.json`)
  mkdirSync(dirname(salida), { recursive: true })
  writeFileSync(salida, JSON.stringify(reporte, null, 2))

  imprimir(reporte)
  console.log(`\nReporte completo: ${salida}`)

  await Promise.allSettled(clientes.map((c) => c.removeAllChannels()))
  process.exit(0)
}

function imprimir(r) {
  const fila = (nombre, s) =>
    console.log(
      `  ${nombre.padEnd(34)} n=${String(s.cantidad).padStart(7)}  p50=${String(s.p50 ?? '-').padStart(6)}  ` +
        `p95=${String(s.p95 ?? '-').padStart(6)}  p99=${String(s.p99 ?? '-').padStart(6)}  max=${s.max ?? '-'}`
    )
  console.log('\n=== Resultado ===')
  console.log(r.resultado)
  console.log('\nLatencias (ms):')
  fila('login motorista', r.latenciasMs.loginMotorista)
  fila('GPS a plena carga', r.latenciasMs.gpsPlenaCarga)
  if (r.latenciasMs.guardadoPlenaCarga) fila('guardado en tabla', r.latenciasMs.guardadoPlenaCarga)
  fila('carga inicial pasajero', r.latenciasMs.cargaInicialPasajero)
  for (const [k, v] of Object.entries(r.latenciasMs.consultas)) fila(`  select ${k}`, v)
  fila('suscripción realtime', r.latenciasMs.suscripcionRealtime)
  fila('GPS → pasajero (plena carga)', r.latenciasMs.entregaPlenaCarga)
  if (r.erroresTotales || Object.keys(r.errores).length) console.log('\nErrores:', r.errores)
  console.log(`\nLag del generador p99: ${r.generador.lagEventLoopP99Ms} ms (si pasa de ~100 ms, la máquina que genera la carga es el cuello de botella)`)
}

main().catch((e) => fallar(e?.stack ?? String(e)))
