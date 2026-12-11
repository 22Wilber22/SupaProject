import { useState } from 'react'

interface ProfileViewProps {
  favoritesCount: number
  onClearFavorites: () => void
}

export function ProfileView({
  favoritesCount,
  onClearFavorites,
}: ProfileViewProps) {
  const [cleared, setCleared] = useState(false)

  const handleClear = () => {
    onClearFavorites()
    setCleared(true)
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
    </section>
  )
}
