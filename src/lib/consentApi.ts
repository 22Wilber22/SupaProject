import { VERSION_AVISO_UBICACION } from '../legal/version'
import { supabase } from './supabase'

/**
 * Permiso del motorista para compartir su ubicación (supabase/privacidad.sql). La base pone
 * de quién es y a qué hora; cada cuenta solo ve y cambia lo suyo (RLS).
 */
const TABLE = 'location_consents'
const DUPLICATE_KEY = '23505'

/** True si la cuenta ya aceptó la versión actual del aviso. Ante un error, false: se vuelve a pedir. */
export async function hasLocationConsent(): Promise<boolean> {
  try {
    const { data, error } = await supabase
      .from(TABLE)
      .select('notice_version')
      .eq('notice_version', VERSION_AVISO_UBICACION)
      .maybeSingle()
    return !error && data !== null
  } catch {
    return false
  }
}

export async function saveLocationConsent(): Promise<boolean> {
  try {
    const { error } = await supabase
      .from(TABLE)
      .insert({ notice_version: VERSION_AVISO_UBICACION })
    return !error || error.code === DUPLICATE_KEY
  } catch {
    return false
  }
}

/** Retira el permiso de todas las versiones del aviso. */
export async function withdrawLocationConsent(userId: string): Promise<boolean> {
  try {
    const { error } = await supabase.from(TABLE).delete().eq('user_id', userId)
    return !error
  } catch {
    return false
  }
}
