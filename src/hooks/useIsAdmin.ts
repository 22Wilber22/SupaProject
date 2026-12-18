import { useEffect, useState } from 'react'
import { checkIsAdmin } from '../lib/adminAccess'
import { supabase } from '../lib/supabase'

/**
 * true solo si hay sesión iniciada y Supabase confirma que es admin.
 * Sin sesión (pasajeros) no se consulta nada. Ante cualquier error, false.
 */
export function useIsAdmin(): boolean {
  const [userId, setUserId] = useState<string | null>(null)
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    let mounted = true
    void supabase.auth.getSession().then(({ data }) => {
      if (mounted) setUserId(data.session?.user.id ?? null)
    })
    const { data: sub } = supabase.auth.onAuthStateChange((_event, session) => {
      setUserId(session?.user.id ?? null)
    })
    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  useEffect(() => {
    setIsAdmin(false)
    if (!userId) return
    let cancelled = false
    checkIsAdmin()
      .then((result) => {
        if (!cancelled) setIsAdmin(result === 'admin')
      })
      .catch(() => {
        if (!cancelled) setIsAdmin(false)
      })
    return () => {
      cancelled = true
    }
  }, [userId])

  return isAdmin
}
