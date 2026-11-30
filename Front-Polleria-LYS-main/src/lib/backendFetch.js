// Session-only diagnostics. No payloads, query parameters, tokens or user IDs.
// Body bytes are decoded bytes consumed by the SDK, NOT billed network egress.
export function createBackendFetch(fetchImpl, { now = Date.now } = {}) {
  const endpoints = new Map()
  let failures = 0, unavailableUntil = 0

  const monitoredFetch = async (input, init) => {
    const url = new URL(typeof input === 'string' || input instanceof URL ? input : input.url)
    const path = url.pathname
    const method = (init?.method || input?.method || 'GET').toUpperCase()
    const read = method === 'GET' || method === 'HEAD' ||
      (method === 'POST' && /\/rpc\/(obtener_[a-z_]+|flujo_mesas|flujo_mesas_parcial|flujo_listar|flujo_sello|flujo_devoluciones)$/.test(path))
    const key = `${method} ${path.replace(/[0-9a-f]{8}-[0-9a-f-]{27,}/gi, ':id')}`
    if (!endpoints.has(key) && endpoints.size >= 100) endpoints.delete(endpoints.keys().next().value)
    const stats = endpoints.get(key) || { requests: 0, errors: 0, blocked: 0, decodedBytes: 0 }
    endpoints.set(key, stats)
    if (read && now() < unavailableUntil) {
      stats.blocked++
      return new Response(JSON.stringify({ message: 'El backend no está disponible. Reintenta en unos segundos.' }),
        { status: 503, headers: { 'Content-Type': 'application/json' } })
    }
    stats.requests++
    let response
    try {
      response = await fetchImpl(input, init)
    } catch (error) {
      stats.errors++
      if (read && ++failures >= 3) unavailableUntil = now() + 30000
      throw error
    }
    if (!response.ok) stats.errors++
    if (read && response.status === 429) {
      const seconds = Number(response.headers.get('Retry-After'))
      unavailableUntil = now() + (seconds > 0 ? Math.min(60000, Math.max(5000, seconds * 1000)) : 30000)
    } else if (response.status >= 500) {
      if (read && ++failures >= 3) unavailableUntil = now() + 30000
    } else if (read) {
      failures = 0
      unavailableUntil = 0
    }
    if (!response.body || typeof TransformStream === 'undefined') return response
    const body = response.body.pipeThrough(new TransformStream({
      transform(chunk, controller) {
        stats.decodedBytes += chunk.byteLength
        controller.enqueue(chunk)
      },
    }))
    return new Response(body, { status: response.status, statusText: response.statusText, headers: response.headers })
  }
  return {
    fetch: monitoredFetch,
    snapshot: () => Object.fromEntries([...endpoints].map(([key, stats]) => [key, { ...stats }])),
    reset: () => endpoints.clear(),
  }
}
