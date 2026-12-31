/** Where answers of OpenStreetMap are kept, such as Redis or a table: the public services want that nothing is asked for twice. AMap's answers never get here */
export interface MapCache {
  get(key: string): Promise<string | undefined> | string | undefined
  /** ms: how long it may be kept */
  set(key: string, value: string, ms: number): unknown
}

/** In memory, gone with the process. What was not used for longest goes first */
export function memoryCache({ most = 5000, bytes = 16 << 20 }: { most?: number; bytes?: number } = {}): MapCache {
  const kept = new Map<string, { value: string; until: number; size: number }>()
  let size = 0
  const drop = (key: string) => {
    size -= kept.get(key)?.size ?? 0
    kept.delete(key)
  }
  return {
    get(key) {
      const had = kept.get(key)
      if (!had) return undefined
      kept.delete(key)
      if (had.until <= Date.now()) {
        size -= had.size
        return undefined
      }
      kept.set(key, had)
      return had.value
    },
    set(key, value, ms) {
      drop(key)
      const item = { value, until: Date.now() + ms, size: (key.length + value.length) * 2 }
      kept.set(key, item)
      size += item.size
      while (kept.size > most || size > bytes) drop(kept.keys().next().value!)
    },
  }
}
