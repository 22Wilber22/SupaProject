/** El panel de flota vive en /flota (vercel.json reescribe esa ruta a index.html). */
export function isFleetPath(pathname: string): boolean {
  return /^\/flota\/?$/.test(pathname)
}
