/**
 * Datos que solo puede dar quien opera la app. Todo lo que esté en `null` sale como
 * PENDIENTE en las páginas legales, y el build de producción de Vercel falla
 * (vite.config.ts): así no se publican con huecos.
 *
 * Ojo: el repositorio y las páginas son públicos. Lo que se escriba aquí lo ve cualquiera.
 */
export interface Responsable {
  /** Nombre público de la persona o empresa que responde por la app. */
  nombre: string | null
  /** Correo donde se atienden las solicitudes de datos. */
  correo: string | null
  /** Dirección del responsable (la ley de El Salvador la pide en el aviso de privacidad). */
  domicilio: string | null
  /**
   * Días que se guarda el recorrido GPS de un motorista. Al definirlo, poner el mismo
   * número en el cron de supabase/privacidad.sql.
   */
  diasRecorrido: number | null
}

export const RESPONSABLE: Responsable = {
  nombre: null,
  correo: null,
  domicilio: null,
  diasRecorrido: null,
}

const ETIQUETAS: Record<keyof Responsable, string> = {
  nombre: 'nombre del responsable',
  correo: 'correo de contacto',
  domicilio: 'dirección del responsable',
  diasRecorrido: 'días que se guarda el recorrido',
}

/** Lo que falta completar antes de publicar. */
export function datosPendientes(responsable: Responsable = RESPONSABLE): string[] {
  return (Object.keys(ETIQUETAS) as (keyof Responsable)[])
    .filter((campo) => responsable[campo] === null || responsable[campo] === '')
    .map((campo) => ETIQUETAS[campo])
}
