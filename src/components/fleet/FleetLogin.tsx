import { useState, type FormEvent } from 'react'
import { supabase } from '../../lib/supabase'

/** Mensaje en español; el texto crudo de Supabase no se muestra. */
export function fleetLoginError(message: string): string {
  if (/invalid login credentials/i.test(message)) return 'Correo o contraseña incorrectos.'
  if (/email not confirmed/i.test(message)) return 'Tu correo todavía no está confirmado.'
  if (/fetch|network/i.test(message)) return 'Sin conexión. Probá de nuevo.'
  return 'No pudimos iniciar sesión. Probá de nuevo en un momento.'
}

export function FleetLogin() {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const { error: authError } = await supabase.auth.signInWithPassword({
        email: email.trim(),
        password,
      })
      if (authError) setError(fleetLoginError(authError.message))
    } catch {
      setError(fleetLoginError('network'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <section className="fleet-card fleet-login" aria-labelledby="fleet-login-title">
      <h2 className="fleet-title" id="fleet-login-title">Entrá a tu panel de flota</h2>
      <p className="fleet-sub">Usá la cuenta de empresa que te dimos. Solo vas a ver los buses de tu empresa.</p>
      <form className="fleet-form" onSubmit={handleSubmit}>
        <label className="field">
          <span>Correo</span>
          <input type="email" required autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} />
        </label>
        <label className="field">
          <span>Contraseña</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>
        {error && <p className="alert alert--error" role="alert">{error}</p>}
        <button type="submit" className="btn btn--primary" disabled={busy}>
          {busy ? 'Entrando...' : 'Entrar'}
        </button>
      </form>
    </section>
  )
}
