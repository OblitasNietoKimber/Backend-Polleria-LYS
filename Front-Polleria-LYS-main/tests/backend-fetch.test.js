import { expect, test, vi } from 'vitest'
import { createBackendFetch } from '../src/lib/backendFetch'

const url = 'https://example.test/api/database/records/productos_catalogo'

test('mide el cuerpo consumido sin duplicarlo ni guardar parámetros sensibles', async () => {
  const payload = JSON.stringify({ nombre: 'Pollo', stock: 12 })
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response(payload)))
  const meter = createBackendFetch(fetch)
  const response = await meter.fetch(url + '?token=secreto')
  expect(await response.json()).toEqual({ nombre: 'Pollo', stock: 12 })
  expect(fetch).toHaveBeenCalledTimes(1)
  expect(meter.snapshot()[`GET ${new URL(url).pathname}`]).toEqual({ requests: 1, errors: 0, blocked: 0,
    decodedBytes: new TextEncoder().encode(payload).byteLength })
  expect(JSON.stringify(meter.snapshot())).not.toContain('secreto')
})

test('corta las lecturas al fallar tres veces y permite recuperarse después de 30 segundos', async () => {
  let now = 0
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response('{}', { status: 503 })))
  const meter = createBackendFetch(fetch, { now: () => now })
  for (let i = 0; i < 20; i++) await (await meter.fetch(url)).text()
  expect(fetch).toHaveBeenCalledTimes(3)
  expect(meter.snapshot()[`GET ${new URL(url).pathname}`].blocked).toBe(17)
  now = 30001
  fetch.mockImplementation(() => Promise.resolve(new Response('[]')))
  expect((await meter.fetch(url)).status).toBe(200)
  expect(fetch).toHaveBeenCalledTimes(4)
})

test('el cortacircuito nunca repite ni bloquea operaciones de escritura', async () => {
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response('{}', { status: 503 })))
  const meter = createBackendFetch(fetch)
  for (let i = 0; i < 3; i++) await meter.fetch(url)
  await meter.fetch('https://example.test/api/database/rpc/flujo_operar', { method: 'POST', body: '{}' })
  await meter.fetch(url, { method: 'PATCH', body: '{}' })
  expect(fetch).toHaveBeenCalledTimes(5)
})

test('también limita las RPC de lectura y los fallos de red', async () => {
  const fetch = vi.fn().mockRejectedValue(new TypeError('offline'))
  const meter = createBackendFetch(fetch)
  const args = ['https://example.test/api/database/rpc/obtener_dashboard_admin', { method: 'POST' }]
  for (let i = 0; i < 3; i++) await expect(meter.fetch(...args)).rejects.toThrow('offline')
  expect((await meter.fetch(...args)).status).toBe(503)
  expect(fetch).toHaveBeenCalledTimes(3)
})

test('respeta el límite 429 sin insistir en el backend durante el tiempo de espera', async () => {
  const fetch = vi.fn().mockImplementation(() => Promise.resolve(new Response('{}', { status: 429,
    headers: { 'Retry-After': '45' } })))
  let now = 0
  const meter = createBackendFetch(fetch, { now: () => now })
  expect((await meter.fetch(url)).status).toBe(429)
  now = 44000
  expect((await meter.fetch(url)).status).toBe(503)
  expect(fetch).toHaveBeenCalledTimes(1)
  now = 45001
  await meter.fetch(url)
  expect(fetch).toHaveBeenCalledTimes(2)
})
