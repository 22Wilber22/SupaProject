import { StrictMode, type ReactElement } from 'react'
import { createRoot } from 'react-dom/client'
import '../styles.css'
import './legal.css'
import { EliminarCuenta } from './EliminarCuenta'
import { Privacidad } from './Privacidad'
import { Terminos } from './Terminos'

const PAGINAS: Record<string, ReactElement> = {
  terminos: <Terminos />,
  privacidad: <Privacidad />,
  'eliminar-cuenta': <EliminarCuenta />,
}

const root = document.getElementById('root')!

createRoot(root).render(<StrictMode>{PAGINAS[root.dataset.pagina ?? '']}</StrictMode>)
