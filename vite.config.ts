import { defineConfig, type Plugin } from 'vite'
import react from '@vitejs/plugin-react'
import { datosPendientes } from './src/legal/responsable'

/**
 * Producción no se publica con huecos en las páginas legales: si falta un dato, el build de
 * producción de Vercel falla y queda en línea la versión anterior. Las vistas previas y el
 * build local sí funcionan, con lo que falta marcado como PENDIENTE.
 */
function exigirDatosLegales(): Plugin {
  return {
    name: 'exigir-datos-legales',
    apply: 'build',
    buildStart() {
      const pendientes = datosPendientes()
      if (process.env.VERCEL_ENV === 'production' && pendientes.length > 0) {
        this.error(`Faltan datos en src/legal/responsable.ts: ${pendientes.join(', ')}`)
      }
    },
  }
}

export default defineConfig({
  plugins: [react(), exigirDatosLegales()],
  build: {
    rollupOptions: {
      input: ['index.html', 'terminos/index.html', 'privacidad/index.html', 'eliminar-cuenta/index.html'],
    },
  },
})
