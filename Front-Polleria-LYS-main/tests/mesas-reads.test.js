import { beforeEach, expect, test, vi } from 'vitest'

const fake = vi.hoisted(() => ({ rpc: vi.fn(), user: { id: 'mesera-1' } }))
vi.mock('../src/lib/insforge', () => ({ requireInsforge: () => ({ database: { rpc: fake.rpc } }) }))
vi.mock('../src/services/authService', () => ({ getCurrentUser: () => fake.user }))

beforeEach(() => { vi.resetModules(); fake.rpc.mockReset(); fake.user = { id: 'mesera-1' } })

test('dos consumidores de la misma mesa comparten una sola consulta parcial', async () => {
  const { getFlowMesas } = await import('../src/services/atencionService')
  fake.rpc.mockResolvedValue({ data: { mesas: [{ id: 1 }], cuentas: [] } })
  const [a,b] = await Promise.all([getFlowMesas([1]), getFlowMesas([1,1])])
  expect(fake.rpc).toHaveBeenCalledExactlyOnceWith('flujo_mesas_parcial', { p_mesa_ids: [1] })
  expect(a).toEqual(b)
})

test('la compatibilidad con un backend anterior se detecta una sola vez', async () => {
  const { getFlowMesas } = await import('../src/services/atencionService')
  fake.rpc.mockResolvedValueOnce({ error: { code: 'PGRST202', message: 'Missing function' } })
    .mockResolvedValue({ data: { mesas: [{ id: 1 }, { id: 2 }], cuentas: [] } })
  expect(await getFlowMesas([1])).toMatchObject({ fullSnapshot: true })
  await getFlowMesas([2])
  expect(fake.rpc.mock.calls.map(call => call[0])).toEqual(['flujo_mesas_parcial','flujo_mesas','flujo_mesas'])
})

test('un permiso denegado no se reintenta descargando todo el salón', async () => {
  const { getFlowMesas } = await import('../src/services/atencionService')
  fake.rpc.mockResolvedValue({ error: { code: '42501', message: 'Access denied' } })
  await expect(getFlowMesas([1])).rejects.toThrow('Access denied')
  expect(fake.rpc).toHaveBeenCalledTimes(1)
})

test('las consultas privadas simultáneas de usuarios distintos no comparten respuestas', async () => {
  const { getFlowMesas } = await import('../src/services/atencionService')
  fake.rpc.mockResolvedValue({ data: { mesas: [], cuentas: [] } })
  const a = getFlowMesas([1])
  fake.user = { id: 'admin-otro' }
  await Promise.all([a,getFlowMesas([1])])
  expect(fake.rpc).toHaveBeenCalledTimes(2)
})
