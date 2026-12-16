import { useEffect, useState } from 'react'
import type { TestRoute } from '../data/rutasPrueba'

/** Carga las rutas de prueba aparte, solo cuando están encendidas. */
export function useTestRoutes(enabled: boolean): TestRoute[] {
  const [routes, setRoutes] = useState<TestRoute[]>([])

  useEffect(() => {
    if (!enabled) return
    let alive = true
    void import('../data/rutasPrueba').then((mod) => {
      if (alive) setRoutes(mod.RUTAS_PRUEBA)
    })
    return () => {
      alive = false
    }
  }, [enabled])

  return enabled ? routes : []
}
