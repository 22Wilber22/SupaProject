// Borra todo lo que creó preparar.mjs: drivers, vehicle_status y vehicles de 30001+,
// la ruta 32001 y las cuentas @carga.invalid. No toca nada fuera de ese rango.
//
// Uso: CARGA_SUPABASE_URL=... CARGA_ANON_KEY=... CARGA_SERVICE_ROLE_KEY=... node scripts/carga/limpiar.mjs
import {
  DOMINIO_CORREO_CARGA,
  RUTA_CARGA_ID,
  VEHICULO_CARGA_BASE,
  clienteAdmin,
  enParalelo,
  fallar,
  leerDestino,
} from './comun.mjs'

const destino = leerDestino({ necesitaServiceRole: true })
const admin = clienteAdmin(destino)

async function borrar(tabla, consulta) {
  const { error, count } = await consulta
  if (error) fallar(`Borrar ${tabla}: ${error.message}`)
  console.log(`✓ ${tabla}: ${count ?? 0} filas borradas`)
}

async function main() {
  console.log(`Limpiando datos de carga en ${destino.url}`)
  const opc = { count: 'exact' }
  await borrar('drivers', admin.from('drivers').delete(opc).gt('vehicle_id', VEHICULO_CARGA_BASE))
  await borrar('vehicle_status', admin.from('vehicle_status').delete(opc).gt('vehicle_id', VEHICULO_CARGA_BASE))
  await borrar('vehicles', admin.from('vehicles').delete(opc).eq('route_id', RUTA_CARGA_ID).gt('id', VEHICULO_CARGA_BASE))
  await borrar('routes', admin.from('routes').delete(opc).eq('id', RUTA_CARGA_ID))

  const aBorrar = []
  for (let pagina = 1; ; pagina++) {
    const { data, error } = await admin.auth.admin.listUsers({ page: pagina, perPage: 1000 })
    if (error) fallar(`Listar usuarios: ${error.message}`)
    for (const u of data.users) if (u.email?.endsWith(`@${DOMINIO_CORREO_CARGA}`)) aBorrar.push(u.id)
    if (data.users.length < 1000) break
  }
  let borrados = 0
  await enParalelo(aBorrar, 10, async (id) => {
    const { error } = await admin.auth.admin.deleteUser(id)
    if (error) console.error(`  No pude borrar el usuario ${id}: ${error.message}`)
    else borrados++
  })
  console.log(`✓ cuentas @${DOMINIO_CORREO_CARGA}: ${borrados} borradas`)
}

main().catch((e) => fallar(e?.message ?? String(e)))
