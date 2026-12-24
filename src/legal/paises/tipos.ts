/** Lo que cambia de un país a otro en las páginas legales. El resto del texto es común. */
export interface PaisLegal {
  nombre: string
  ley: { nombre: string; referencia: string; url: string }
  derechos: { nombre: string; explicacion: string }[]
  plazos: { respuesta: string; revocacion: string; avisoIncidente: string }
  /** Autoridad ante la que se puede reclamar. */
  autoridad: string
  /** Entidad oficial de transporte, para aclarar que la app no la representa. */
  autoridadTransporte: string
}
