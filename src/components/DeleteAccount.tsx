import { useEffect, useRef, useState, type FormEvent } from 'react'
import { RUTAS_LEGALES } from '../legal/enlaces'
import { deleteMyAccount, type DeleteAccountResult } from '../lib/accountApi'

interface DeleteAccountProps {
  email: string
  onDeleted: () => void
  onCancel: () => void
}

const ERRORS: Record<Exclude<DeleteAccountResult, 'deleted'>, string> = {
  bad_password: 'La contraseña no es correcta. Probá de nuevo.',
  network: 'Se cortó la conexión y no sabemos si se borró. Probá de nuevo.',
  error: 'No se pudo eliminar la cuenta. Probá de nuevo más tarde.',
}

export function DeleteAccount({ email, onDeleted, onCancel }: DeleteAccountProps) {
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => titleRef.current?.focus(), [])

  const handleSubmit = async (event: FormEvent) => {
    event.preventDefault()
    setBusy(true)
    setError(null)
    const result = await deleteMyAccount(email, password)
    if (result === 'deleted') {
      onDeleted()
      return
    }
    setPassword('')
    setBusy(false)
    setError(ERRORS[result])
  }

  return (
    <section className="stack login">
      <div className="eyebrow-block">
        <span className="eyebrow eyebrow--dark">TU CUENTA</span>
        <h2 className="page-title page-title--dark" tabIndex={-1} ref={titleRef}>
          Eliminar mi cuenta
        </h2>
        <p className="muted-dark">
          Se borra {email}, con tu nombre, todos los recorridos que grabaste y la última posición de
          tu bus. No se puede deshacer.
        </p>
        <a className="legal-inline legal-inline--dark" href={RUTAS_LEGALES.eliminarCuenta} target="_blank" rel="noopener">
          Qué se borra y qué se queda
        </a>
      </div>

      <form className="login__form" onSubmit={(event) => void handleSubmit(event)}>
        <label className="field field--dark">
          <span>Escribí tu contraseña para confirmar</span>
          <input
            type="password"
            required
            autoComplete="current-password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </label>

        {error && (
          <p className="login__error" role="alert">
            {error}
          </p>
        )}

        <div className="login__actions">
          <button type="submit" className="btn btn--danger" disabled={busy}>
            {busy ? 'Eliminando...' : 'Eliminar mi cuenta para siempre'}
          </button>
          <button type="button" className="btn btn--dark-outline" onClick={onCancel} disabled={busy}>
            Conservar mi cuenta
          </button>
        </div>
      </form>
    </section>
  )
}
