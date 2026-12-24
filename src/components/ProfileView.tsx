import { useState } from 'react'
import { useInstallPrompt } from '../hooks/useInstallPrompt'
import { LegalLinks } from './LegalLinks'

interface ProfileViewProps {
  favoritesCount: number
  onClearFavorites: () => void
}

export function ProfileView({
  favoritesCount,
  onClearFavorites,
}: ProfileViewProps) {
  const [cleared, setCleared] = useState(false)
  const [installNote, setInstallNote] = useState<string | null>(null)
  const { canInstall, installed, iosGuide, promptInstall } = useInstallPrompt()

  const handleClear = () => {
    onClearFavorites()
    setCleared(true)
  }

  const handleInstall = async () => {
    const result = await promptInstall()
    if (result === 'accepted') {
      setInstallNote('App agregada a tu pantalla de inicio.')
    } else if (result === 'dismissed') {
      setInstallNote('Instalación cancelada. Podés agregarla luego desde aquí.')
    } else {
      setInstallNote(
        'Abrí el menú del navegador y tocá «Agregar a la pantalla de inicio».'
      )
    }
  }

  return (
    <section className="stack">
      <div className="eyebrow-block">
        <span className="eyebrow">03 / PREFERENCIAS</span>
        <h2 className="page-title">Perfil</h2>
        <p className="muted">Tus favoritas, sin vueltas.</p>
      </div>

      <div className="card stack">
        <span className="eyebrow">MODO ACTUAL</span>
        <h3 className="profile-name">Invitado</h3>
        <p className="muted">
          {favoritesCount === 0
            ? 'No tenés paradas favoritas guardadas.'
            : `Tenés ${favoritesCount} ${
                favoritesCount === 1 ? 'parada favorita' : 'paradas favoritas'
              }.`}
        </p>
      </div>

      <div className="card stack">
        <p className="profile-note-title">Tus favoritas se guardan en este celular</p>
        <p className="muted small">
          No necesitás cuenta para consultar llegadas ni guardar tus paradas frecuentes.
        </p>
        <button
          type="button"
          className="btn btn--secondary"
          onClick={handleClear}
          disabled={favoritesCount === 0}
        >
          Borrar favoritas
        </button>
        {cleared && favoritesCount === 0 && (
          <p className="muted small" role="status">
            Favoritas borradas de este dispositivo.
          </p>
        )}
      </div>

      <div className="card stack">
        <p className="profile-note-title">Agregar a inicio</p>
        {installed ? (
          <p className="muted small">Ya estás usando la app desde tu pantalla de inicio.</p>
        ) : iosGuide ? (
          <p className="muted small">
            En iPhone: tocá el botón Compartir de Safari y elegí «Agregar a inicio».
          </p>
        ) : (
          <>
            <p className="muted small">
              Instalala como acceso directo sin guardar datos de ruta en caché.
            </p>
            <button
              type="button"
              className="btn btn--primary"
              onClick={() => void handleInstall()}
            >
              {canInstall ? 'Agregar a inicio' : 'Cómo agregar a inicio'}
            </button>
          </>
        )}
        {installNote && (
          <p className="muted small" role="status">
            {installNote}
          </p>
        )}
      </div>

      <LegalLinks />
    </section>
  )
}
