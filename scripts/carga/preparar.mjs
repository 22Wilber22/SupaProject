// Prepara los datos de carga: 1 ruta, N vehículos con su vehicle_status, N cuentas de motorista
// y su fila en drivers. Todo marcado con CARGA (ruta 32001, vehículos 30001+, correos @carga.invalid)
// para que limpiar.mjs lo borre sin tocar nada más.
//
// Uso: CARGA_SUPABASE_URL=... CARGA_ANON_KEY=... CARGA_SERVICE_ROLE_KEY=... CARGA_PASSWORD=... \
//      CARGA_BUSES=1000 node scripts/carga/preparar.mjs
import {
  DOMINIO_CORREO_CARGA,
  ETIQUETA_CARGA,
  MAX_BUSES,
  RUTA_CARGA_ID,
  clienteAdmin,
  correoMotorista,
  enParalelo,
  fallar,
  leerDestino,
  leerEntero,
  vehiculoId,
} from './comun.mjs'

const destino = leerDestino({ necesitaServiceRole: true })
const buses = leerEntero('CARGA_BUSES', 1000, { min: 1, max: MAX_BUSES })
const password = process.env.CARGA_PASSWORD
if (!password || password.length < 12) {
  fallar('Definí CARGA_PASSWORD (12+ caracteres, aleatoria) para las cuentas de motorista de prueba.')
}

// Trazado de prueba: el mismo eje demo de supabase/schema.sql, para no depender de la 102.
const TRAZADO = [
  [13.701, -89.24], [13.7008, -89.2365], [13.7005, -89.233], [13.7002, -89.2295],
  [13.7, -89.226], [13.6998, -89.2225], [13.6995, -89.219], [13.6992, -89.2155],
  [13.699, -89.212], [13.6987, -89.2085], [13.6985, -89.205],
]

const admin = clienteAdmin(destino)

async function verificar(res, que) {
  if (res.error) fallar(`${que}: ${res.error.message}`)
  return res.data
}

async function main() {
  console.log(`Preparando ${buses} buses de carga en ${destino.url}`)

  await verificar(
    await admin.from('routes').upsert({
      id: RUTA_CARGA_ID,
      name: `${ETIQUETA_CARGA} ruta de prueba de carga`,
      direction: 'Prueba de carga',
      path: TRAZADO,
    }),
    'Crear ruta de carga'
  )

  const ids = Array.from({ length: buses }, (_, i) => vehiculoId(i + 1))
  for (let i = 0; i < ids.length; i += 500) {
    const lote = ids.slice(i, i + 500)
    await verificar(
      await admin.from('vehicles').upsert(
        lote.map((id) => ({ id, route_id: RUTA_CARGA_ID, public_label: `${ETIQUETA_CARGA} ${id}` }))
      ),
      'Crear vehículos'
    )
    await verificar(
      await admin.from('vehicle_status').upsert(
        lote.map((id) => ({ vehicle_id: id, lat: null, lng: null, source: 'sim', is_active: false }))
      ),
      'Crear vehicle_status'
    )
  }
  console.log(`✓ Ruta ${RUTA_CARGA_ID} y vehículos ${ids[0]}..${ids.at(-1)}`)

  // Cuentas ya existentes de corridas anteriores (se reutilizan).
  const existentes = new Map()
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 1000 })
    if (error) fallar(`Listar usuarios: ${error.message}`)
    for (const u of data.users) {
      if (u.email?.endsWith(`@${DOMINIO_CORREO_CARGA}`)) existentes.set(u.email, u.id)
    }
    if (data.users.length < 1000) break
  }

  const filasDrivers = []
  let creadas = 0
  await enParalelo(
    Array.from({ length: buses }, (_, i) => i + 1),
    10,
    async (n) => {
      const email = correoMotorista(n)
      let userId = existentes.get(email)
      if (!userId) {
        const { data, error } = await admin.auth.admin.createUser({
          email,
          password,
          email_confirm: true,
          user_metadata: { carga: true },
        })
        if (error) fallar(`Crear ${email}: ${error.message}`)
        userId = data.user.id
        creadas++
      } else {
        const { error } = await admin.auth.admin.updateUserById(userId, { password })
        if (error) fallar(`Actualizar ${email}: ${error.message}`)
      }
      filasDrivers.push({ user_id: userId, display_name: `${ETIQUETA_CARGA} ${n}`, vehicle_id: vehiculoId(n) })
    }
  )

  for (let i = 0; i < filasDrivers.length; i += 500) {
    await verificar(await admin.from('drivers').upsert(filasDrivers.slice(i, i + 500)), 'Crear drivers')
  }
  console.log(`✓ ${buses} motoristas (${creadas} cuentas nuevas, ${buses - creadas} reutilizadas)`)
  console.log('Listo. Ahora: node scripts/carga/correr.mjs')
}

main().catch((e) => fallar(e?.message ?? String(e)))
