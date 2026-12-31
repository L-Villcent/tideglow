// Which light each page has. For this device, not for one session
import { useSyncExternalStore } from 'react'

const KEY = 'tideglow.light'
export const LOOKS = ['off', 'inner', 'glow', 'edge']
/** start: the empty page of a new conversation; chat: every other page */
let now = { start: 'inner', chat: 'inner' }
try {
  const s = JSON.parse(localStorage.getItem(KEY))
  const pick = (v) => (LOOKS.includes(v) ? v : 'inner')
  // Up to 3.2 there was one look for both
  if (s) now = { start: pick(s.start ?? s.look), chat: pick(s.chat ?? s.look) }
} catch {}
const heard = new Set()
export function setLooks(change) {
  now = { ...now, ...change }
  try { localStorage.setItem(KEY, JSON.stringify(now)) } catch {}
  for (const f of heard) f()
}
export const useLooks = () => useSyncExternalStore((f) => (heard.add(f), () => heard.delete(f)), () => now)
