/** Los marcadores de datos pendientes no deben aparecer en la interfaz. */
export function readablePlaceName(name: string | null | undefined, fallback: string): string {
  const clean = (name ?? '').replace(/\(?\s*TODO:\s*nombre real\s*\)?/gi, '').trim()
  return clean || fallback
}
