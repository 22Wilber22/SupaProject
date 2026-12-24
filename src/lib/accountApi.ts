import { supabase } from './supabase'

export type DeleteAccountResult = 'deleted' | 'bad_password' | 'network' | 'error'

const isNetworkError = (message: string) => /fetch|network/i.test(message)

/**
 * Borra la cuenta de la sesión abierta. Primero vuelve a pedir la contraseña: la función de
 * la base (eliminar_mi_cuenta) solo acepta sesiones recién iniciadas y solo borra la propia.
 */
export async function deleteMyAccount(
  email: string,
  password: string
): Promise<DeleteAccountResult> {
  try {
    const login = await supabase.auth.signInWithPassword({ email, password })
    if (login.error) {
      if (/invalid login credentials/i.test(login.error.message)) return 'bad_password'
      return isNetworkError(login.error.message) ? 'network' : 'error'
    }
    const { error } = await supabase.rpc('eliminar_mi_cuenta')
    if (error) return isNetworkError(error.message) ? 'network' : 'error'
  } catch {
    return 'network'
  }
  // La cuenta ya no existe: solo queda olvidar la sesión en este celular.
  await supabase.auth.signOut({ scope: 'local' }).catch(() => undefined)
  return 'deleted'
}
