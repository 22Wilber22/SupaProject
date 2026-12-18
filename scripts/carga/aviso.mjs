// Aviso en vivo, igual que src/lib/liveLocation.ts y src/lib/liveApi.ts
// (src/lib/liveLocation.test.ts comprueba que las constantes coincidan).
export const LIVE_EVENT = 'posicion'
export const PERSIST_INTERVAL_MS = 6000

export function liveTopic(vehicleId) {
  return `vehiculo:${vehicleId}`
}

// Publica por la API REST de Broadcast en el canal privado del bus, como publishLivePosition.
// Devuelve el código HTTP (202 = aceptado por la RLS) o 0 si no hubo respuesta.
export async function publicarRest({ url, anon, token, vehicleId, payload, timeoutMs = 10_000 }) {
  const destino = new URL(
    `${url}/realtime/v1/api/broadcast/${encodeURIComponent(liveTopic(vehicleId))}/events/${encodeURIComponent(LIVE_EVENT)}`
  )
  destino.searchParams.set('private', 'true')
  try {
    const res = await fetch(destino, {
      method: 'POST',
      headers: { apikey: anon, Authorization: `Bearer ${token ?? anon}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(timeoutMs),
    })
    await res.body?.cancel()
    return res.status
  } catch {
    return 0
  }
}
