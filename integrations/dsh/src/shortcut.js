// A key for the switch, through DSH's own shortcuts: listed and changeable in its settings. Without them there is just no key
import { useSyncExternalStore } from 'react'
import { t } from './words.js'

const ID = 'tideglow.switch'
const of = (code, ...modifiers) => ({ code, modifiers })
// Browsers keep Ctrl+U for the source of the page, so DSH in a browser gets Alt as well
export const defaults = {
  'desktop:windows': of('KeyU', 'primary'), 'desktop:macos': of('KeyU', 'primary'), 'desktop:linux': of('KeyU', 'primary'),
  'web:windows': of('KeyU', 'primary', 'alt'), 'web:macos': of('KeyU', 'primary', 'alt'),
}
let service = null
/** The switch in the composer that is on the page */
let flip = null
export function setFlip(f) {
  flip = f
  return () => void (flip === f && (flip = null))
}
const heard = new Set()
const tell = (s) => {
  service = s
  for (const f of heard) f()
}

export function registerShortcut(ctx) {
  ctx.inject(['shortcuts'], (ctx) => ctx.effect(() => {
    let off
    try {
      off = ctx.shortcuts.register({
        id: ID, label: () => t('打开或关闭 Tideglow', 'Tideglow on or off'), aliases: ['tideglow', 'light', '流光'],
        defaults, regions: ['page', 'editable'], modals: [],
        resolve: () => (flip ? { status: 'handled', run: () => flip?.() } : { status: 'pass' }),
      })
    } catch (e) {
      // Somebody else has the key: everything but the key still works
      console.warn('tideglow', e)
      return () => {}
    }
    const { catalog } = ctx.shortcuts
    const unsubscribe = catalog.subscribe(() => tell(catalog))
    tell(catalog)
    return () => (unsubscribe(), off(), tell(null))
  }, 'tideglow: shortcut'))
}

/** The key as it is set now, '' for none */
export const useKey = () => useSyncExternalStore(
  (f) => (heard.add(f), () => heard.delete(f)),
  () => service?.getSnapshot().find((c) => c.id === ID)?.keys.filter((k) => k !== '+').join('+') ?? '',
)
