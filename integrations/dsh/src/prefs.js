// How the light looks. For this device, not for one session
import { useSyncExternalStore } from 'react'

const KEY = 'tideglow.light'
const FIRST = { on: true, look: 'inner' }
let now = FIRST
try {
  const s = JSON.parse(localStorage.getItem(KEY))
  if (s) now = { on: s.on !== false, look: ['inner', 'glow', 'edge'].includes(s.look) ? s.look : 'inner' }
} catch {}
const heard = new Set()
export function setLight(change) {
  now = { ...now, ...change }
  try { localStorage.setItem(KEY, JSON.stringify(now)) } catch {}
  for (const f of heard) f()
}
export const useLight = () => useSyncExternalStore((f) => (heard.add(f), () => heard.delete(f)), () => now)
