interface ConnectionNoticeProps {
  loading: boolean
  error: string | null
  realtimeState: 'connecting' | 'subscribed' | 'error'
  onRetry: () => void
  dark?: boolean
}

export function ConnectionNotice({ loading, error, realtimeState, onRetry, dark = false }: ConnectionNoticeProps) {
  if (!loading && !error && realtimeState === 'subscribed') return null
  const failed = !loading && (Boolean(error) || realtimeState === 'error')
  const message = loading
    ? 'Cargando rutas y paradas...'
    : error
      ? 'No pudimos cargar las rutas y paradas. Revisá tu conexión y probá de nuevo.'
      : failed
        ? 'Se perdió la conexión en vivo. Reintentá para ver la ubicación actual del micro.'
        : 'Conectando con la ubicación en vivo...'

  return (
    <section className={`card stack ${dark ? 'card--dark' : ''}`}>
      <p className={dark ? 'muted-dark' : 'muted'} role={failed ? 'alert' : 'status'} aria-live={failed ? 'assertive' : 'polite'}>
        {message}
      </p>
      {failed && (
        <button type="button" className={`btn ${dark ? 'btn--mint' : 'btn--primary'}`} onClick={onRetry}>
          Reintentar
        </button>
      )}
    </section>
  )
}
