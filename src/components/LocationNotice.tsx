import { useEffect, useRef, useState } from 'react'
import { RUTAS_LEGALES } from '../legal/enlaces'
import { RESPONSABLE } from '../legal/responsable'

interface LocationNoticeProps {
  /** Guarda el permiso. Devuelve false si no se pudo. */
  onAccept: () => Promise<boolean>
  onCancel: () => void
}

/** Aviso que ve el motorista antes de compartir su ubicación por primera vez. */
export function LocationNotice({ onAccept, onCancel }: LocationNoticeProps) {
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const titleRef = useRef<HTMLHeadingElement>(null)

  useEffect(() => titleRef.current?.focus(), [])

  const handleAccept = async () => {
    setBusy(true)
    setFailed(false)
    const saved = await onAccept()
    setBusy(false)
    setFailed(!saved)
  }

  const plazo =
    RESPONSABLE.diasRecorrido === null ? '[PENDIENTE: cuántos]' : RESPONSABLE.diasRecorrido

  return (
    <section className="card card--dark stack" aria-labelledby="aviso-ubicacion">
      <h3 id="aviso-ubicacion" className="title-dark" tabIndex={-1} ref={titleRef}>
        Antes de compartir tu ubicación
      </h3>
      <ul className="notice-list">
        <li>
          <strong>Quién la ve:</strong> cualquiera que use la app ve en vivo dónde va tu bus, sin
          tu nombre.
        </li>
        <li>
          <strong>Qué se guarda:</strong> tu recorrido con hora y velocidad, para ubicar las
          paradas reales. Solo lo ve quien opera la app.
        </li>
        <li>
          <strong>Cuánto tiempo:</strong> {plazo} días. Se guarda en Estados Unidos, con Supabase.
        </li>
        <li>
          <strong>Vos decidís:</strong> tocá «Detener» al terminar. Podés retirar este permiso o
          eliminar tu cuenta cuando querás.
        </li>
      </ul>
      <a className="legal-inline legal-inline--dark" href={RUTAS_LEGALES.privacidad} target="_blank" rel="noopener">
        Leer el aviso de privacidad completo
      </a>
      {failed && (
        <p className="alert alert--error" role="alert">
          No pudimos guardar tu permiso, así que no se compartió nada. Probá de nuevo.
        </p>
      )}
      <button type="button" className="btn btn--mint" onClick={() => void handleAccept()} disabled={busy}>
        {busy ? 'Guardando...' : 'Acepto y comparto'}
      </button>
      <button type="button" className="btn btn--dark-outline" onClick={onCancel} disabled={busy}>
        Ahora no
      </button>
    </section>
  )
}
