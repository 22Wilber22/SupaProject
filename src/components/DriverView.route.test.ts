import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { resolveDriverInitialRouteId } from './DriverView'
import type { DriverRow, RouteRow, VehicleRow } from '../types/transit'

const ROUTES: RouteRow[] = [
  { id: 1, name: 'Ruta demo', direction: 'Hacia el centro', path: [[13.7, -89.24]] },
  { id: 2, name: 'Ruta 42', direction: 'Hacia Santa Tecla', path: [[13.68, -89.28]] },
]

const VEHICLES: VehicleRow[] = [
  { id: 1, route_id: 1, public_label: 'Micro 1' },
  { id: 2, route_id: 2, public_label: 'Micro 2' },
]

describe('DriverView Elegí tu ruta (solo lectura)', () => {
  it('preselecciona la ruta de la unidad asignada al motorista', () => {
    const driver2: DriverRow = {
      user_id: 'u-2',
      display_name: 'Motorista 2',
      vehicle_id: 2,
    }
    expect(resolveDriverInitialRouteId(driver2, VEHICLES, ROUTES, 1)).toBe(2)

    const driver1: DriverRow = {
      user_id: 'u-1',
      display_name: 'Motorista 1',
      vehicle_id: 1,
    }
    expect(resolveDriverInitialRouteId(driver1, VEHICLES, ROUTES, 2)).toBe(1)
  })

  it('usa fallback seguro cuando falta unidad o ruta', () => {
    expect(resolveDriverInitialRouteId(null, VEHICLES, ROUTES, 2)).toBe(1)
    expect(
      resolveDriverInitialRouteId(
        { user_id: 'u-x', display_name: 'X', vehicle_id: 99 },
        VEHICLES,
        ROUTES,
        2
      )
    ).toBe(2)
  })

  it('no escribe en routes ni en vehicles desde DriverView', () => {
    const source = readFileSync(
      resolve(process.cwd(), 'src/components/DriverView.tsx'),
      'utf8'
    )
    expect(source).not.toMatch(/from\(['"]routes['"]\)\s*\.\s*(insert|update|upsert|delete)/)
    expect(source).not.toMatch(/from\(['"]vehicles['"]\)\s*\.\s*(insert|update|upsert|delete)/)
    expect(source).toContain('Elegí tu ruta')
  })
})
