import type { PaisLegal } from './tipos'

/**
 * El Salvador. Fuentes, leídas el 2026-12-24:
 * - Ley para la Protección de Datos Personales, D.L. 144 (2024): derechos en arts. 8 a 14,
 *   aviso de privacidad en art. 24, incidentes en art. 25, consentimiento en arts. 26 a 31,
 *   transferencia internacional en art. 44, Entidad Rectora en art. 50.
 * - Reforma D.L. 659 (septiembre de 2026): plazo de respuesta (art. 20) y de revocación (art. 30).
 */
export const elSalvador: PaisLegal = {
  nombre: 'El Salvador',
  ley: {
    nombre: 'Ley para la Protección de Datos Personales',
    referencia: 'Decreto Legislativo 144 de 2024, reformado por el Decreto Legislativo 659 de 2026',
    url: 'https://www.jurisprudencia.gob.sv/DocumentosBoveda/D/2/2020-2029/2024/11/10660E.PDF',
  },
  derechos: [
    { nombre: 'Acceso', explicacion: 'saber qué datos tuyos tenemos y pedir una copia.' },
    { nombre: 'Rectificación', explicacion: 'corregir un dato equivocado o incompleto.' },
    { nombre: 'Cancelación o supresión', explicacion: 'pedir que borremos tus datos.' },
    { nombre: 'Oposición', explicacion: 'pedir que dejemos de usarlos.' },
    { nombre: 'Portabilidad', explicacion: 'recibirlos en un archivo que otro sistema pueda leer.' },
    { nombre: 'Olvido', explicacion: 'pedir que se quiten datos tuyos publicados en internet.' },
    { nombre: 'Limitación', explicacion: 'pedir que los guardemos sin usarlos mientras se resuelve un reclamo.' },
  ],
  plazos: {
    respuesta: '20 días hábiles, que se pueden extender hasta 20 más si hay una causa justificada',
    revocacion: '5 días hábiles',
    avisoIncidente: '72 horas',
  },
  autoridad: 'la Agencia de Ciberseguridad del Estado (ACE)',
  autoridadTransporte: 'el Viceministerio de Transporte',
}
