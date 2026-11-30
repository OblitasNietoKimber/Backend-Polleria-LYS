import { expect, test, vi } from 'vitest'
import { mergeResourceUpdates } from '../src/utils/resourceUpdates'
import { sharedRead } from '../src/utils/sharedRead'

test('una cola saturada conserva la resincronización completa hasta consumirla', () => {
  const changes = Array.from({ length: 101 }, (_, pedidoId) => ({ pedidoId }))
  expect(mergeResourceUpdates([], changes)).toBeNull()
  expect(mergeResourceUpdates(null, [{ pedidoId: 500 }])).toBeNull()
  expect(mergeResourceUpdates([{ pedidoId: 1 }], [{ pedidoId: 1 }])).toHaveLength(1)
})

test('dos consumidores comparten una lectura simultánea pero una lectura posterior trae datos nuevos', async () => {
  let resolve
  const read = vi.fn(() => new Promise(done => { resolve = done }))
  const first = sharedRead('test:resource', read), second = sharedRead('test:resource', read)
  await Promise.resolve()
  expect(read).toHaveBeenCalledTimes(1)
  resolve({ stock: 3 })
  expect(await first).toEqual({ stock: 3 })
  expect(await second).toEqual({ stock: 3 })
  expect(await sharedRead('test:resource', () => ({ stock: 2 }))).toEqual({ stock: 2 })
})

test('una lectura rechazada no deja una promesa fallida en caché', async () => {
  await expect(sharedRead('test:failure', () => { throw new Error('offline') })).rejects.toThrow('offline')
  expect(await sharedRead('test:failure', () => 'recovered')).toBe('recovered')
})
