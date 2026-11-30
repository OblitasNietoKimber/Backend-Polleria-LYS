const pending = new Map()

// Share concurrent reads only. No persisted responses or stale cache after writes.
export function sharedRead(key, read) {
  if (pending.has(key)) return pending.get(key)
  const promise = Promise.resolve().then(read).finally(() => {
    if (pending.get(key) === promise) pending.delete(key)
  })
  pending.set(key, promise)
  return promise
}
