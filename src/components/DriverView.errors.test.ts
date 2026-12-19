import { describe, expect, it } from 'vitest'
import { friendlyLoginError, friendlyTxError } from './DriverView'

describe('mensajes de error del motorista', () => {
  it('no muestran el texto crudo del servidor', () => {
    const raw = 'new row violates row-level security policy for table "vehicle_status"'
    expect(friendlyTxError(raw)).not.toContain('vehicle_status')
    expect(friendlyTxError(raw)).toBe('No se pudo enviar la ubicación. Probá de nuevo.')
    expect(friendlyLoginError(raw)).toBe('No se pudo iniciar sesión. Probá de nuevo.')
  })

  it('siguen distinguiendo credenciales y falta de conexión', () => {
    expect(friendlyLoginError('Invalid login credentials')).toContain('Credenciales incorrectas')
    expect(friendlyTxError('TypeError: Failed to fetch')).toContain('Sin conexión')
  })
})
