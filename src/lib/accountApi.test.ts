import { beforeEach, expect, it, vi } from 'vitest'
import { deleteMyAccount } from './accountApi'
import { hasLocationConsent, saveLocationConsent } from './consentApi'

const mock = vi.hoisted(() => ({ signIn: vi.fn(), signOut: vi.fn(), rpc: vi.fn(), from: vi.fn() }))
vi.mock('./supabase', () => ({ supabase: {
  auth: { signInWithPassword: mock.signIn, signOut: mock.signOut }, rpc: mock.rpc, from: mock.from,
} }))

beforeEach(() => {
  vi.clearAllMocks()
  mock.signIn.mockResolvedValue({ error: null })
  mock.signOut.mockResolvedValue({ error: null })
  mock.rpc.mockResolvedValue({ error: null })
})

it('confirma la contraseña, borra sin mandar ningún id y olvida la sesión', async () => {
  expect(await deleteMyAccount('ana@demo.sv', 'x')).toBe('deleted')
  expect(mock.signIn).toHaveBeenCalledWith({ email: 'ana@demo.sv', password: 'x' })
  expect(mock.rpc).toHaveBeenCalledWith('eliminar_mi_cuenta')
  expect(mock.signOut).toHaveBeenCalledWith({ scope: 'local' })
})

it('con la contraseña mala no llega a borrar', async () => {
  mock.signIn.mockResolvedValue({ error: { message: 'Invalid login credentials' } })
  expect(await deleteMyAccount('ana@demo.sv', 'x')).toBe('bad_password')
  expect(mock.rpc).not.toHaveBeenCalled()
})

it('si la base no borra, la sesión sigue y se avisa', async () => {
  mock.rpc.mockResolvedValue({ error: { message: 'pedir_contrasena' } })
  expect(await deleteMyAccount('ana@demo.sv', 'x')).toBe('error')
  mock.rpc.mockRejectedValue(new TypeError('Failed to fetch'))
  expect(await deleteMyAccount('ana@demo.sv', 'x')).toBe('network')
  expect(mock.signOut).not.toHaveBeenCalled()
})

it('el permiso: repetido cuenta como guardado; ante un error, no hay permiso', async () => {
  mock.from.mockReturnValue({ insert: async () => ({ error: { code: '23505' } }) })
  expect(await saveLocationConsent()).toBe(true)
  mock.from.mockReturnValue({ insert: async () => ({ error: { code: '42P01' } }) })
  expect(await saveLocationConsent()).toBe(false)
  mock.from.mockImplementation(() => { throw new Error('x') })
  expect(await hasLocationConsent()).toBe(false)
})
