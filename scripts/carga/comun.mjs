// Utilidades compartidas por la prueba de carga de ¿Cuánto Falta?.
// Nada de aquí lee VITE_* ni .env.local: todo sale de variables CARGA_* explícitas,
// para que la prueba nunca apunte a producción por accidente.
import { createClient } from '@supabase/supabase-js'

// Rango reservado para datos de carga. vehicles.id y routes.id son smallint (máx. 32767).
export const RUTA_CARGA_ID = 32001
export const VEHICULO_CARGA_BASE = 30000 // vehículos 30001..30000+N
export const MAX_BUSES = 32767 - VEHICULO_CARGA_BASE - 1
export const DOMINIO_CORREO_CARGA = 'carga.invalid' // .invalid nunca es un dominio real
export const ETIQUETA_CARGA = 'CARGA'

export function fallar(mensaje) {
  console.error(`\n✖ ${mensaje}\n`)
  process.exit(1)
}

export function leerEntero(nombre, porDefecto, { min = 0, max = Number.MAX_SAFE_INTEGER } = {}) {
  const crudo = process.env[nombre]
  if (crudo === undefined || crudo === '') return porDefecto
  if (!/^\d+$/.test(crudo)) fallar(`${nombre} debe ser un entero (recibí "${crudo}").`)
  const valor = Number(crudo)
  if (valor < min || valor > max) fallar(`${nombre} debe estar entre ${min} y ${max}.`)
  return valor
}

function esLocal(host) {
  return host === 'localhost' || host === '127.0.0.1' || host === '::1' || host === '[::1]'
}

// Exige URL explícita y bloquea cualquier destino remoto salvo confirmación con el ref exacto.
export function leerDestino({ necesitaServiceRole = false } = {}) {
  const url = process.env.CARGA_SUPABASE_URL
  const anon = process.env.CARGA_ANON_KEY
  const serviceRole = process.env.CARGA_SERVICE_ROLE_KEY
  if (!url) fallar('Falta CARGA_SUPABASE_URL (por ejemplo http://127.0.0.1:54321 de `supabase start`).')
  if (!anon) fallar('Falta CARGA_ANON_KEY (la clave anon/publishable del entorno de prueba).')
  if (necesitaServiceRole && !serviceRole) {
    fallar('Falta CARGA_SERVICE_ROLE_KEY (solo para preparar y limpiar; nunca la subas al repo).')
  }

  let parsed
  try {
    parsed = new URL(url)
  } catch {
    fallar(`CARGA_SUPABASE_URL no es una URL válida: "${url}".`)
  }

  const host = parsed.hostname
  if (!esLocal(host)) {
    const ref = host.split('.')[0]
    const confirmacion = process.env.CARGA_PERMITIR_REMOTO
    if (confirmacion !== `si-${ref}`) {
      fallar(
        `El destino ${host} no es local. La prueba de carga escribe datos y gasta la cuota del plan.\n` +
          `  Si de verdad querés correrla ahí, definí CARGA_PERMITIR_REMOTO=si-${ref}.`
      )
    }
    console.warn(`⚠ Destino REMOTO confirmado: ${host}`)
  }

  return { url, anon, serviceRole, remoto: !esLocal(host) }
}

// Un cliente por bus o pasajero: cada uno tiene su sesión y su propio websocket, como un celular.
export function nuevoCliente(url, clave) {
  return createClient(url, clave, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    realtime: { params: { eventsPerSecond: 50 } },
  })
}

export function clienteAdmin({ url, serviceRole }) {
  return nuevoCliente(url, serviceRole)
}

export function correoMotorista(n) {
  return `motorista-${String(n).padStart(4, '0')}@${DOMINIO_CORREO_CARGA}`
}

export function vehiculoId(n) {
  return VEHICULO_CARGA_BASE + n
}

// Muestras con tope (muestreo de reservorio) para no llenar la memoria en corridas largas.
export class Medida {
  constructor(nombre, tope = 200_000) {
    this.nombre = nombre
    this.tope = tope
    this.vistos = 0
    this.muestras = []
  }

  agregar(ms) {
    this.vistos += 1
    if (this.muestras.length < this.tope) {
      this.muestras.push(ms)
      return
    }
    const j = Math.floor(Math.random() * this.vistos)
    if (j < this.tope) this.muestras[j] = ms
  }

  resumen() {
    const ordenadas = [...this.muestras].sort((a, b) => a - b)
    const p = (q) =>
      ordenadas.length === 0 ? null : ordenadas[Math.min(ordenadas.length - 1, Math.floor(q * ordenadas.length))]
    return {
      cantidad: this.vistos,
      p50: redondear(p(0.5)),
      p95: redondear(p(0.95)),
      p99: redondear(p(0.99)),
      max: redondear(ordenadas.at(-1) ?? null),
    }
  }
}

function redondear(v) {
  return v === null ? null : Math.round(v)
}

export class Errores {
  constructor() {
    this.porTipo = new Map()
  }

  agregar(tipo, detalle) {
    const clave = `${tipo}: ${String(detalle ?? 'sin detalle').slice(0, 120)}`
    this.porTipo.set(clave, (this.porTipo.get(clave) ?? 0) + 1)
  }

  total() {
    let t = 0
    for (const v of this.porTipo.values()) t += v
    return t
  }

  comoObjeto() {
    return Object.fromEntries([...this.porTipo.entries()].sort((a, b) => b[1] - a[1]))
  }
}

export const esperar = (ms) => new Promise((r) => setTimeout(r, ms))

// Corre tareas con un máximo de N a la vez.
export async function enParalelo(items, limite, tarea) {
  let i = 0
  const trabajadores = Array.from({ length: Math.min(limite, items.length) }, async () => {
    while (i < items.length) {
      const actual = items[i++]
      await tarea(actual)
    }
  })
  await Promise.all(trabajadores)
}

// Punto a una fracción del trazado [[lat,lng],...], igual que la simulación del motorista.
export function puntoEnFraccion(path, fraccion) {
  if (path.length === 1) return { lat: path[0][0], lng: path[0][1] }
  const tramos = []
  let total = 0
  for (let k = 1; k < path.length; k++) {
    const d = Math.hypot(path[k][0] - path[k - 1][0], path[k][1] - path[k - 1][1])
    tramos.push(d)
    total += d
  }
  let objetivo = Math.min(Math.max(fraccion, 0), 1) * total
  for (let k = 0; k < tramos.length; k++) {
    if (objetivo <= tramos[k] || k === tramos.length - 1) {
      const t = tramos[k] === 0 ? 0 : objetivo / tramos[k]
      return {
        lat: path[k][0] + (path[k + 1][0] - path[k][0]) * t,
        lng: path[k][1] + (path[k + 1][1] - path[k][1]) * t,
      }
    }
    objetivo -= tramos[k]
  }
  const ultimo = path.at(-1)
  return { lat: ultimo[0], lng: ultimo[1] }
}
