// Comprueba los permisos del aviso en vivo (supabase/aviso-en-vivo.sql) contra un Supabase de prueba.
// Necesita 2 buses preparados (CARGA_BUSES=2 node scripts/carga/preparar.mjs) y CARGA_PASSWORD.
//
// Casos:
//   1. El motorista 1 publica en su canal (REST, como la app) y un pasajero anónimo lo recibe.
//   2. El motorista 1 publica en el canal del bus 2 (REST y websocket): nadie lo recibe.
//   3. Un anónimo publica en un canal privado: nadie lo recibe.
//   4. Un anónimo publica por REST en un canal privado: nadie lo recibe.
//   5. Un anónimo publica en un canal PÚBLICO con el mismo nombre: el pasajero (privado) no lo recibe.
//   6. Un anónimo no puede escuchar un tema que no es `vehiculo:<número>`.
import { correoMotorista, esperar, fallar, leerDestino, nuevoCliente, vehiculoId } from './comun.mjs'
import { LIVE_EVENT, liveTopic, publicarRest } from './aviso.mjs'

const destino = leerDestino()
const password = process.env.CARGA_PASSWORD
if (!password) fallar('Falta CARGA_PASSWORD (la misma que usaste en preparar.mjs).')

const clientes = []
function cliente() {
  const c = nuevoCliente(destino.url, destino.anon)
  clientes.push(c)
  return c
}

async function suscribir(c, topic, { privado = true } = {}) {
  await c.realtime.setAuth()
  const recibidos = []
  const canal = c.channel(topic, { config: { private: privado, broadcast: { ack: true } } })
  canal.on('broadcast', { event: LIVE_EVENT }, (msg) => recibidos.push(msg.payload))
  const estado = await new Promise((resolver) => {
    const limite = setTimeout(() => resolver('TIMEOUT'), 10_000)
    canal.subscribe((s) => {
      if (s === 'SUBSCRIBED' || s === 'CHANNEL_ERROR' || s === 'TIMED_OUT' || s === 'CLOSED') {
        clearTimeout(limite)
        resolver(s)
      }
    })
  })
  return { canal, recibidos, estado }
}

async function motorista(n) {
  const c = cliente()
  const { data, error } = await c.auth.signInWithPassword({ email: correoMotorista(n), password })
  if (error) fallar(`login motorista ${n}: ${error.message}`)
  return { c, token: data.session.access_token }
}
const rest = (token, vehicleId, marca) =>
  publicarRest({ url: destino.url, anon: destino.anon, token, vehicleId, payload: { ...payload(marca), vehicle_id: vehicleId } })

const payload = (marca) => ({ vehicle_id: vehiculoId(1), lat: 13.7, lng: -89.22, source: 'sim', is_active: true, marca })
const resultados = []
function caso(nombre, ok, detalle) {
  resultados.push({ nombre, ok })
  console.log(`${ok ? '✓' : '✖'} ${nombre}${detalle ? ` (${detalle})` : ''}`)
}

async function main() {
  const temaBus1 = liveTopic(vehiculoId(1))
  const temaBus2 = liveTopic(vehiculoId(2))

  const pasajero1 = await suscribir(cliente(), temaBus1)
  const pasajero2 = await suscribir(cliente(), temaBus2)
  caso('Un anónimo puede escuchar el canal privado de un bus', pasajero1.estado === 'SUBSCRIBED', pasajero1.estado)

  // 1. Motorista 1 en su canal, por REST como la app.
  const m1 = await motorista(1)
  const r1 = await rest(m1.token, vehiculoId(1), 'propio')
  await esperar(1500)
  caso('El motorista publica en su canal y el pasajero lo recibe', pasajero1.recibidos.some((p) => p.marca === 'propio'), `HTTP ${r1}`)

  // 2. Motorista 1 en el canal del bus 2, por REST y por websocket.
  const r2 = await rest(m1.token, vehiculoId(2), 'ajeno-rest')
  const ajeno = await suscribir(m1.c, temaBus2)
  const r2b = await ajeno.canal.send({ type: 'broadcast', event: LIVE_EVENT, payload: payload('ajeno-ws') })
  await esperar(1500)
  caso(
    'El motorista NO puede publicar en el canal de otro bus',
    r2 !== 202 && !pasajero2.recibidos.some((p) => String(p.marca).startsWith('ajeno')),
    `REST HTTP ${r2}, websocket ${r2b}`
  )

  // 3. Anónimo por websocket en canal privado.
  const anon = await suscribir(cliente(), temaBus1)
  const r3 = await anon.canal.send({ type: 'broadcast', event: LIVE_EVENT, payload: payload('anon-ws') })
  await esperar(1500)
  caso('Un anónimo NO puede publicar en el canal privado', !pasajero1.recibidos.some((p) => p.marca === 'anon-ws'), `envío: ${r3}`)

  // 4. Anónimo por REST en canal privado.
  const r4 = await rest(null, vehiculoId(1), 'anon-rest')
  await esperar(1500)
  caso('Un anónimo NO puede publicar por REST en el canal privado', r4 !== 202 && !pasajero1.recibidos.some((p) => p.marca === 'anon-rest'), `HTTP ${r4}`)

  // 5. Anónimo en un canal público con el mismo nombre.
  const publico = await suscribir(cliente(), temaBus1, { privado: false })
  const r5 = await publico.canal.send({ type: 'broadcast', event: LIVE_EVENT, payload: payload('publico') })
  await esperar(1500)
  caso(
    'Lo que se publica en un canal público con el mismo nombre no llega al canal privado',
    !pasajero1.recibidos.some((p) => p.marca === 'publico'),
    `envío: ${r5}`
  )

  // 6. Anónimo intenta escuchar otro tema privado.
  const otro = await suscribir(cliente(), 'admin:todo')
  caso('Un anónimo NO puede escuchar otros temas privados', otro.estado !== 'SUBSCRIBED', otro.estado)

  await Promise.allSettled(clientes.map((c) => c.removeAllChannels()))
  const fallidos = resultados.filter((r) => !r.ok)
  console.log(fallidos.length === 0 ? '\nTodos los casos pasan.' : `\n${fallidos.length} caso(s) fallan.`)
  process.exit(fallidos.length === 0 ? 0 : 1)
}

main().catch((e) => fallar(e?.stack ?? String(e)))
