import { describe, expect, it } from 'vitest'
import {
  LIVE_EVENT,
  PERSIST_INTERVAL_MS,
  liveTopic,
  parseLivePosition,
  shouldPersist,
} from './liveLocation'
// @ts-expect-error: módulo JS del script de carga, sin tipos.
import * as carga from '../../scripts/carga/aviso.mjs'

const NOW = Date.UTC(2026, 11, 18, 18, 0, 0)
const ok = { vehicle_id: 1, lat: 13.7, lng: -89.22, source: 'gps', is_active: true }

describe('parseLivePosition', () => {
  it('acepta una posición válida y usa la hora de llegada como updated_at', () => {
    expect(parseLivePosition(ok, 1, NOW)).toEqual({
      ...ok,
      updated_at: new Date(NOW).toISOString(),
    })
  })

  it('ignora campos de más, como un updated_at del motorista', () => {
    const r = parseLivePosition({ ...ok, updated_at: '2000-01-01T00:00:00Z', html: '<b>x</b>' }, 1, NOW)
    expect(r?.updated_at).toBe(new Date(NOW).toISOString())
    expect(r).not.toHaveProperty('html')
  })

  it('acepta un bus detenido sin posición', () => {
    expect(parseLivePosition({ ...ok, lat: null, lng: null, is_active: false }, 1, NOW)?.is_active).toBe(false)
  })

  it.each([
    ['otro vehículo', { ...ok, vehicle_id: 2 }],
    ['vehicle_id como texto', { ...ok, vehicle_id: '1' }],
    ['latitud fuera de El Salvador', { ...ok, lat: 40.4 }],
    ['longitud fuera de El Salvador', { ...ok, lng: -3.7 }],
    ['latitud no numérica', { ...ok, lat: '13.7' }],
    ['NaN', { ...ok, lat: Number.NaN }],
    ['Infinity', { ...ok, lng: Number.POSITIVE_INFINITY }],
    ['solo latitud', { ...ok, lng: null }],
    ['activo sin posición', { ...ok, lat: null, lng: null }],
    ['fuente desconocida', { ...ok, source: 'manual' }],
    ['is_active no booleano', { ...ok, is_active: 'true' }],
  ])('descarta: %s', (_nombre, payload) => {
    expect(parseLivePosition(payload, 1, NOW)).toBeNull()
  })

  it.each([null, undefined, 'texto', 42, [ok]])('descarta lo que no es un objeto: %s', (payload) => {
    expect(parseLivePosition(payload, 1, NOW)).toBeNull()
  })
})

describe('shouldPersist', () => {
  it('guarda la primera vez y al arrancar o detener', () => {
    expect(shouldPersist(null, true, NOW)).toBe(true)
    expect(shouldPersist({ atMs: NOW, isActive: true }, false, NOW + 1)).toBe(true)
    expect(shouldPersist({ atMs: NOW, isActive: false }, true, NOW + 1)).toBe(true)
  })

  it('mientras transmite, guarda como mucho cada PERSIST_INTERVAL_MS', () => {
    const last = { atMs: NOW, isActive: true }
    expect(shouldPersist(last, true, NOW + 3000)).toBe(false)
    expect(shouldPersist(last, true, NOW + PERSIST_INTERVAL_MS - 1)).toBe(false)
    expect(shouldPersist(last, true, NOW + PERSIST_INTERVAL_MS)).toBe(true)
  })
})

it('usa un canal por vehículo con el formato que autoriza la RLS', () => {
  expect(liveTopic(1)).toBe('vehiculo:1')
  expect(liveTopic(30001)).toMatch(/^vehiculo:[0-9]{1,5}$/)
})

it('el script de carga usa las mismas constantes que la app', () => {
  expect(carga.LIVE_EVENT).toBe(LIVE_EVENT)
  expect(carga.PERSIST_INTERVAL_MS).toBe(PERSIST_INTERVAL_MS)
  expect(carga.liveTopic(7)).toBe(liveTopic(7))
})
