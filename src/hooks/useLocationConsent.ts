import { useCallback, useEffect, useState } from 'react'
import { hasLocationConsent, saveLocationConsent, withdrawLocationConsent } from '../lib/consentApi'

export type ConsentStatus = 'checking' | 'accepted' | 'missing'

/** Permiso de ubicación de la cuenta del motorista. Se vuelve a leer si cambia la cuenta. */
export function useLocationConsent(userId: string | null) {
  const [status, setStatus] = useState<ConsentStatus>('checking')

  useEffect(() => {
    setStatus('checking')
    if (!userId) return
    let cancelled = false
    void hasLocationConsent().then((accepted) => {
      if (!cancelled) setStatus(accepted ? 'accepted' : 'missing')
    })
    return () => {
      cancelled = true
    }
  }, [userId])

  const accept = useCallback(async () => {
    const saved = await saveLocationConsent()
    if (saved) setStatus('accepted')
    return saved
  }, [])

  const withdraw = useCallback(async () => {
    if (!userId) return false
    const removed = await withdrawLocationConsent(userId)
    if (removed) setStatus('missing')
    return removed
  }, [userId])

  return { status, accept, withdraw }
}
