import { RUTAS_LEGALES } from '../legal/enlaces'

interface LegalLinksProps {
  dark?: boolean
}

/**
 * Enlaces a términos y privacidad. En modo motorista abren aparte: salir de la página
 * cortaría el GPS que se está compartiendo.
 */
export function LegalLinks({ dark = false }: LegalLinksProps) {
  const target = dark ? { target: '_blank', rel: 'noopener' } : {}
  return (
    <nav className={`legal-links ${dark ? 'legal-links--dark' : ''}`} aria-label="Información legal">
      <a href={RUTAS_LEGALES.terminos} {...target}>Términos</a>
      <a href={RUTAS_LEGALES.privacidad} {...target}>Privacidad</a>
    </nav>
  )
}
