/** Valor de `?rutas=` en la URL que enciende las rutas de prueba. */
export const TEST_ROUTES_PARAM_VALUE = 'prueba'

/**
 * Las rutas de prueba (src/data/rutasPrueba.ts) solo se usan si se piden:
 * con `?rutas=prueba` en la URL o con `VITE_RUTAS_PRUEBA=1` al compilar.
 * Sin eso, la app usa solo las rutas de Supabase, como siempre.
 */
export function testRoutesEnabled(search: string, envFlag: unknown): boolean {
  if (envFlag === '1' || envFlag === 'true') return true
  return new URLSearchParams(search).get('rutas') === TEST_ROUTES_PARAM_VALUE
}
