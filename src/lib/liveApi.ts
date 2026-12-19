import { LIVE_EVENT, liveTopic, type LivePosition } from './liveLocation'
import { supabase, supabasePublishableKey, supabaseUrl } from './supabase'

const SEND_TIMEOUT_MS = 10000

/**
 * Manda la posición al canal privado del bus por la API REST de Realtime Broadcast.
 * Por REST el motorista no ocupa una conexión en vivo (el plan Free admite 200) y el
 * servidor responde si aceptó el mensaje: 202 solo si la RLS de realtime.messages deja
 * publicar a este motorista en el canal de ese vehículo.
 */
export async function publishLivePosition(position: LivePosition): Promise<boolean> {
  const { data } = await supabase.auth.getSession()
  const token = data.session?.access_token
  if (!token) return false

  const url = new URL(
    `${supabaseUrl}/realtime/v1/api/broadcast/${encodeURIComponent(liveTopic(position.vehicle_id))}` +
      `/events/${encodeURIComponent(LIVE_EVENT)}`
  )
  url.searchParams.set('private', 'true')

  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), SEND_TIMEOUT_MS)
  try {
    const response = await fetch(url, {
      method: 'POST',
      headers: {
        apikey: supabasePublishableKey,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(position),
      signal: controller.signal,
    })
    return response.status === 202
  } catch {
    return false
  } finally {
    clearTimeout(timeout)
  }
}
