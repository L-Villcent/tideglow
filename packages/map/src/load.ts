// MapLibre is only loaded once a map comes into view: a conversation without maps does not load a byte of it
export type Gl = typeof import('maplibre-gl')

/** A worker has to come from the page's own origin: from elsewhere its text is loaded first */
async function workerUrl(own?: string | URL): Promise<string> {
  const u = new URL(own ?? new URL('./worker.js', import.meta.url), location.href)
  if (u.origin === location.origin || u.protocol === 'blob:' || u.protocol === 'data:') return u.href
  const r = await fetch(u)
  if (!r.ok || r.headers.get('content-type')?.includes('text/html')) throw new Error(`worker.js is not at ${u.href}. Pass its address to createMaps as worker`)
  return URL.createObjectURL(new Blob([await r.text()], { type: 'text/javascript' }))
}

let loading: Promise<Gl> | null = null
export function gl(worker?: string | URL): Promise<Gl> {
  loading ??= Promise.all([import('maplibre-gl'), workerUrl(worker)]).then(([g, url]) => {
    g.setWorkerUrl(url)
    return g
  })
  loading.catch(() => (loading = null))
  return loading
}
