// Bound pending work while a request is slow. null requests a full resync.
export function mergeResourceUpdates(previous, next) {
  if (previous === null || next === null) return null
  const unique = new Map([...(previous || []), ...next].map(change => [JSON.stringify(change), change]))
  return unique.size > 100 ? null : [...unique.values()]
}
