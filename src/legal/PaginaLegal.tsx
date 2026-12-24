import type { ReactNode } from 'react'
import { RUTAS_LEGALES } from './enlaces'
import { datosPendientes, RESPONSABLE } from './responsable'
import { FECHA_TEXTOS } from './version'

/** Muestra el dato, o que falta completarlo. */
export function Dato({ valor, falta }: { valor: string | number | null; falta: string }) {
  if (valor === null || valor === '') return <mark className="legal-pendiente">[PENDIENTE: {falta}]</mark>
  return <>{valor}</>
}

export function CorreoContacto() {
  const { correo } = RESPONSABLE
  if (!correo) return <Dato valor={null} falta="correo de contacto" />
  return <a href={`mailto:${correo}`}>{correo}</a>
}

interface PaginaLegalProps {
  titulo: string
  resumen: string
  children: ReactNode
}

export function PaginaLegal({ titulo, resumen, children }: PaginaLegalProps) {
  const pendientes = datosPendientes()
  return (
    <div className="app-viewport">
      <div className="app-shell legal">
        <header className="app-header">
          <div className="brand">
            <img src="/icons/icon.svg?v=3" alt="" width={44} height={44} />
            <strong>¿Cuánto Falta?</strong>
          </div>
          <a className="back-link" href="/">
            <span aria-hidden="true">‹</span> Ir a la app
          </a>
        </header>

        <main className="stack">
          <h1 className="page-title">{titulo}</h1>
          <p>{resumen}</p>
          <p className="muted small">Última actualización: {FECHA_TEXTOS}</p>
          {pendientes.length > 0 && (
            <p className="alert alert--error" role="note">
              Borrador sin publicar. Falta completar: {pendientes.join(', ')}.
            </p>
          )}
          {children}
        </main>

        <nav className="legal-pie" aria-label="Páginas legales">
          <a href={RUTAS_LEGALES.terminos}>Términos</a>
          <a href={RUTAS_LEGALES.privacidad}>Privacidad</a>
          <a href={RUTAS_LEGALES.eliminarCuenta}>Eliminar cuenta</a>
        </nav>
      </div>
    </div>
  )
}
