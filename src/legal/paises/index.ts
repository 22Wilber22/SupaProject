import { elSalvador } from './sv'
import type { PaisLegal } from './tipos'

/**
 * Para sumar un país: crear su archivo (como sv.ts) con su ley ya revisada y agregarlo aquí.
 * Hoy la app solo opera en El Salvador, así que no se elige país en ninguna pantalla.
 */
export const PAISES = { sv: elSalvador } satisfies Record<string, PaisLegal>

export const PAIS_ACTUAL: PaisLegal = PAISES.sv
