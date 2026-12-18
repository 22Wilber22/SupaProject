import { describe, expect, it } from 'vitest'
import { sanitizeVehicleStatus } from './vehicleStatus'

const valid = {
  vehicle_id: 1,
  lat: 13.70065,
  lng: -89.234748,
  source: 'gps',
  is_active: true,
  updated_at: '2026-12-18T18:00:00Z',
}

describe('sanitizeVehicleStatus', () => {
  it('acepta una fila válida', () => {
    expect(sanitizeVehicleStatus(valid)).toEqual(valid)
  })

  it('acepta un bus detenido sin posición', () => {
    const row = { ...valid, lat: null, lng: null, is_active: false }
    expect(sanitizeVehicleStatus(row)).toEqual(row)
  })

  it('descarta coordenadas fuera de El Salvador', () => {
    expect(sanitizeVehicleStatus({ ...valid, lat: 40 })).toBeNull()
    expect(sanitizeVehicleStatus({ ...valid, lng: 0 })).toBeNull()
  })

  it('descarta NaN, Infinity y números en texto', () => {
    expect(sanitizeVehicleStatus({ ...valid, lat: Number.NaN })).toBeNull()
    expect(sanitizeVehicleStatus({ ...valid, lng: Number.NEGATIVE_INFINITY })).toBeNull()
    expect(sanitizeVehicleStatus({ ...valid, lat: '13.7' })).toBeNull()
  })

  it('descarta una posición a medias', () => {
    expect(sanitizeVehicleStatus({ ...valid, lng: null })).toBeNull()
  })

  it('descarta un bus activo sin posición', () => {
    expect(sanitizeVehicleStatus({ ...valid, lat: null, lng: null })).toBeNull()
  })

  it('descarta fuente, fecha o id inválidos', () => {
    expect(sanitizeVehicleStatus({ ...valid, source: 'hack' })).toBeNull()
    expect(sanitizeVehicleStatus({ ...valid, updated_at: 'ayer' })).toBeNull()
    expect(sanitizeVehicleStatus({ ...valid, vehicle_id: -1 })).toBeNull()
  })

  it('descarta lo que no es un objeto', () => {
    expect(sanitizeVehicleStatus(null)).toBeNull()
    expect(sanitizeVehicleStatus([valid])).toBeNull()
    expect(sanitizeVehicleStatus('fila')).toBeNull()
  })

  it('no copia campos de más', () => {
    expect(sanitizeVehicleStatus({ ...valid, extra: '<script>' })).not.toHaveProperty('extra')
  })
})
