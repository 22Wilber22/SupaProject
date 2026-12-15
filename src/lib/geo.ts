/** Códigos estándar de GeolocationPositionError (no dependen del navegador). */
const PERMISSION_DENIED = 1
const POSITION_UNAVAILABLE = 2
const TIMEOUT = 3

/**
 * Mensaje en español para un error de geolocalización.
 * El `message` del navegador viene en su idioma (p. ej. «Timeout expired»),
 * así que se traduce por código y nunca se muestra tal cual.
 */
export function geoErrorMessage(err: Pick<GeolocationPositionError, 'code'>): string {
  switch (err.code) {
    case PERMISSION_DENIED:
      return 'No tenemos permiso para usar tu ubicación. Activalo en el navegador o elegí una parada de la lista.'
    case POSITION_UNAVAILABLE:
      return 'Tu celular no pudo encontrar tu ubicación. Probá de nuevo o elegí una parada de la lista.'
    case TIMEOUT:
      return 'Tu ubicación tardó demasiado. Probá de nuevo o elegí una parada de la lista.'
    default:
      return 'No pudimos leer tu ubicación. Elegí una parada de la lista.'
  }
}
