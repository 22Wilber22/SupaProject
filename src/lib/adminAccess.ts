import { supabase } from './supabase'

/**
 * ¿La sesión actual es admin? Lo decide Supabase con public.is_admin()
 * (ver supabase/admin-panel.sql), nunca un dato del navegador.
 * Archivo aparte y chico: la app normal solo carga esto, no el panel.
 */
export type AdminCheck = 'admin' | 'not-admin' | 'missing-sql' | 'error'

export async function checkIsAdmin(): Promise<AdminCheck> {
  const { data, error } = await supabase.rpc('is_admin')
  if (error) {
    return error.code === 'PGRST202' || error.code === '42883' ? 'missing-sql' : 'error'
  }
  return data === true ? 'admin' : 'not-admin'
}
