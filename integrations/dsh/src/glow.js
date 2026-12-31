// One Tideglow per conversation on the page: the interfaces in its answers, and the light of its composer.
import { createUI, localStore } from '@tideglow/ui'
import { createLight } from '@tideglow/light'
import { wikimediaPictures } from '@tideglow/ui/pictures'
import engine from '@tideglow/ui/worker.js?raw'
import { t, zh } from './words.js'

const all = new Map()
const wiki = wikimediaPictures()
const store = localStore()

// DSH's own colours. Tideglow works out light or dark from the page
const VARS = {
  ink: 'var(--dsw-alias-label-primary)',
  muted: 'var(--dsw-alias-label-secondary)',
  accent: 'var(--dsw-alias-state-business-primary)',
  font: 'var(--tg-font)',
}

class Glow {
  texts = new Map()
  users = 0
  light = null
  /** From the composer: what is needed to send */
  input = null
  pictures = false
  busy = new Set()
  heard = new Set()

  constructor(page) {
    const glow = this
    page.style.setProperty('--tg-font', getComputedStyle(page).fontFamily)
    this.ui = createUI({
      // The composer comes and goes (approvals take its place), answers stay
      light: {
        get active() { return !!glow.light?.active },
        get lights() { return glow.light?.lights ?? null },
        hint: (el, text) => glow.light?.hint(el, text),
        write: (el) => glow.light.write(el),
      },
      worker: async () => engine,
      locale: zh() ? 'zh' : 'en',
      vars: VARS,
      store,
      text: (el, md) => this.texts.get(el.parentElement)?.(el, md),
      onAsk: (text) => this.send(text),
      findPicture: async (ask) => (this.pictures ? wiki(ask) : null),
      openLink: (url) => /^https?:/i.test(url) && window.open(url, '_blank', 'noopener,noreferrer'),
      onError: (why) => console.warn('tideglow', why),
    })
  }
  /** A button or a form in an answer: goes out as the next message, unless that would mix with a draft */
  send(text) {
    const { input } = this
    if (!input) return false
    const { draft, attachmentIds, phase } = input.state
    if (draft.trim() || attachmentIds.length || phase !== 'plain') throw new Error(t('输入框里还有没发出的内容，先发出或清空它。', 'There is an unsent draft in the message box. Send or clear it first.'))
    const { actions } = input
    const span = actions.captureInsertion()
    if (!actions.insertText(/^\s*\//.test(text) ? '· ' + text : text, span)) return false
    actions.submit()
    return true
  }
  writing(m, on) {
    if (!m || this.busy.has(m) === on) return
    if (on) this.busy.add(m)
    else this.busy.delete(m)
    for (const f of this.heard) f()
  }
  dispose() {
    this.ui.dispose()
  }
}

/** The conversation around el. Call leave() when done: the last one switches it off */
export function enter(el) {
  const page = el.closest('[data-conversation-content]') ?? document.body
  let glow = all.get(page)
  if (!glow) all.set(page, (glow = new Glow(page)))
  glow.users++
  let here = true
  return {
    glow,
    page,
    leave() {
      if (!here) return
      here = false
      glow.users--
      // Rows are replaced within one step: wait until it is over
      setTimeout(() => {
        if (glow.users || all.get(page) !== glow) return
        all.delete(page)
        glow.dispose()
      }, 0)
    },
  }
}
export const each = (f) => all.forEach(f)

/** Light for DSH's composer. In DSH it lies inside the part that scrolls, stuck to its end, over the chat. So the two large
 *  canvases go in there as well, behind the box: over the words of the chat and under the composer, as in any other chat */
export function lightFor(card, page, settings) {
  const chat = card.closest('[data-conversation-scroll]')
  const seat = card.closest('[data-composer-seat]')
  if (!chat || !seat) return null
  const had = new Set(page.children)
  const light = createLight({ page, composer: card, chat, ...settings })
  const sky = document.createElement('div')
  const inner = document.createElement('div')
  sky.className = 'tg-sky'
  sky.ariaHidden = 'true'
  sky.append(inner)
  inner.append(...[...page.children].filter((e) => e.tagName === 'CANVAS' && !had.has(e)))
  seat.prepend(sky)
  let was = ''
  const place = () => {
    const S = seat.getBoundingClientRect()
    const C = chat.getBoundingClientRect()
    const P = page.getBoundingClientRect()
    // In a conversation the seat is stuck to the end: never reach below it, or the chat gets longer. On the empty page it stands in the middle
    const docked = page.dataset.contentPhase === 'active'
    const below = docked ? 0 : Math.min(60, Math.max(0, C.top + chat.clientHeight - S.bottom))
    const h = docked ? chat.clientHeight : S.bottom + below - C.top
    const now = [C.left - S.left, -below, chat.clientWidth, h, P.left - C.left, P.top - C.top, P.width, P.height].map((n) => n.toFixed(1))
    if (now.join() === was) return
    was = now.join()
    const [l, b, w, high, x, y, pw, ph] = now
    sky.style.cssText = `left:${l}px;bottom:${b}px;width:${w}px;height:${high}px`
    inner.style.cssText = `left:${x}px;top:${y}px;width:${pw}px;height:${ph}px`
  }
  const ro = new ResizeObserver(place)
  for (const e of [seat, chat, page]) ro.observe(e)
  const mo = new MutationObserver(place)
  mo.observe(page, { attributes: true, attributeFilter: ['data-content-phase'] })
  chat.addEventListener('scroll', place, { passive: true })
  place()
  return {
    light,
    dispose() {
      ro.disconnect()
      mo.disconnect()
      chat.removeEventListener('scroll', place)
      light.dispose()
      sky.remove()
    },
  }
}
