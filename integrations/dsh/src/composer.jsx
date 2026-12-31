// In the composer: the light, and the one switch for this conversation.
import React, { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react'
import { enter, lightFor } from './glow.js'
import { usePhotos } from './photos.js'
import { useLooks } from './prefs.js'
import { Wave } from './settings.jsx'
import { setFlip, useKey } from './shortcut.js'
import { t } from './words.js'

// Switched, but not yet confirmed by DSH: shown at once
const wishes = new Map()
const heard = new Set()
function wish(sessionId, on) {
  if (on === undefined) wishes.delete(sessionId)
  else wishes.set(sessionId, on)
  for (const f of heard) f()
}
function useOn(sessionId, mode) {
  const w = useSyncExternalStore((f) => (heard.add(f), () => heard.delete(f)), () => wishes.get(sessionId))
  return w ?? mode?.mode !== 'off'
}

/** true on the empty page of a new conversation, false in a conversation, null while DSH does not know yet */
function useStart(at) {
  const [start, setStart] = useState(null)
  useLayoutEffect(() => {
    const page = at.current.closest('[data-conversation-content]') ?? document.body
    const phase = () => {
      const p = page.dataset.contentPhase
      // settling: what was there stays
      if (p !== 'settling') setStart(p === 'hero')
    }
    const mo = new MutationObserver(phase)
    mo.observe(page, { attributes: true, attributeFilter: ['data-content-phase'] })
    phase()
    return () => mo.disconnect()
  }, [])
  return start
}

export function registerComposer(ctx) {
  function Light(props) {
    const { sessionId, inputActions } = props
    const at = useRef(null)
    const word = useRef(null)
    const [glow, setGlow] = useState(null)
    const looks = useLooks()
    const state = props.useInput((s) => s)
    const mode = props.useProjection('tideglowMode')
    const on = useOn(sessionId, mode)
    const pictures = usePhotos()
    const running = props.useSessionStatus((all) => {
      const s = all.get(sessionId)
      return !!s?.running && !s.pendingInteraction
    })
    const [writing, setWriting] = useState(false)
    const start = useStart(at)

    useLayoutEffect(() => {
      const { glow, page, leave } = enter(at.current)
      const card = at.current.closest('[data-composer-card]')
      let made = null
      try {
        made = card && lightFor(card, page, { look: 'inner' })
      } catch (e) {
        console.error('tideglow', e)
      }
      glow.light = made?.light ?? null
      const hear = () => setWriting(glow.busy.size > 0)
      glow.heard.add(hear)
      hear()
      setGlow(glow)
      return () => {
        glow.heard.delete(hear)
        if (glow.light === made?.light) glow.light = null
        made?.dispose()
        leave()
        setGlow(null)
      }
    }, [])
    useLayoutEffect(() => {
      if (!glow) return
      const mine = (glow.input = { actions: inputActions, state })
      glow.pictures = pictures
      return () => void (glow.input === mine && (glow.input = null))
    })
    const look = start === null ? null : start ? looks.start : looks.chat
    const lit = on && !!look && look !== 'off'
    useEffect(() => {
      if (!glow?.light || look === null) return
      // Room for a wider glow only where no chat is above it
      if (look !== 'off') glow.light.set({ look, reach: start ? 'far' : 'near' })
      // Out of the wave button, and back into it
      const button = at.current.closest('[data-composer-card]')?.querySelector('.tg-button')
      if (lit) glow.light.on(button)
      else glow.light.off(button)
    }, [glow, lit, look, start])
    // DSH says itself what it is doing. The light only has to know that it is: it stands low over the composer meanwhile
    const waiting = !!glow && lit && running && !writing
    useEffect(() => {
      if (!waiting) return
      glow.light?.hint(word.current, '…')
      return () => glow.light?.hint(null)
    }, [glow, waiting])
    return <span ref={at} hidden><i ref={word} /></span>
  }

  function Button(props) {
    const { sessionId } = props
    const mode = props.useProjection('tideglowMode')
    const on = useOn(sessionId, mode)
    const key = useKey()
    const at = useRef(null)
    const start = useStart(at)
    const [error, setError] = useState('')
    const busy = useRef(false)
    const settled = useRef(false)
    async function turn(to) {
      if (busy.current) return
      busy.current = settled.current = true
      setError('')
      wish(sessionId, to)
      try {
        const r = await ctx.remote.commands.execute(sessionId, `/tideglow-mode ${to ? 'auto' : 'off'}`, [])
        if (!r.ok || r.value?.result?.kind !== 'success') throw new Error(r.value?.result?.text ?? r.error?.message ?? r.error?.code ?? '')
      } catch (e) {
        wish(sessionId)
        setError(t('没能切换：', 'Not switched: ') + String(e?.message ?? e))
      }
      busy.current = false
    }
    // Confirmed: from now on DSH is right again, also when it is switched somewhere else
    useEffect(() => wish(sessionId), [sessionId, mode])
    // DSH hands out an unused conversation again, with the switch as it was left. But a new conversation starts on,
    // and what the button shows has to be true before the first message: also if DSH has not told us anything
    useEffect(() => {
      if (!start || settled.current) return
      const check = () => {
        settled.current = true
        if (!mode || mode.mode === 'off') turn(true)
      }
      if (mode) return check()
      const id = setTimeout(check, 1500)
      return () => clearTimeout(id)
    }, [start, mode])
    useEffect(() => {
      if (!error) return
      const id = setTimeout(() => setError(''), 6000)
      return () => clearTimeout(id)
    }, [error])
    const flip = () => turn(!on)
    useLayoutEffect(() => setFlip(flip))
    const name = (on ? t('Tideglow 已打开', 'Tideglow is on') : t('Tideglow 已关闭', 'Tideglow is off')) + (key && ` (${key})`)
    return (
      <span ref={at} className="tg-seat">
        <button type="button" className="tg-button" aria-pressed={on} title={name} aria-label="Tideglow" onClick={flip}><Wave size={17} /></button>
        {error && <span className="tg-error" role="alert">{error}</span>}
      </span>
    )
  }

  /** The switch shows its state itself: no line in the chat for it, unless it went wrong */
  function Receipt({ node }) {
    const at = useRef(null)
    const failed = node.outcome?.kind === 'error'
    useLayoutEffect(() => {
      const row = at.current?.closest('[data-chat-node-key]')
      if (!row || failed) return
      row.style.display = 'none'
      return () => void (row.style.display = '')
    }, [failed])
    return <span ref={at}>{failed && `Tideglow: ${node.outcome.text ?? ''}`}</span>
  }

  const add = (name, id, order, C) => ctx.slots.inject(name, () => ctx.slots.register({ name, id, order, label: 'Tideglow' }, (props) => <C key={props.sessionId} {...props} />))
  add('conversation.input.overlay', 'tideglow.light', 5, Light)
  add('conversation.input.right', 'tideglow.button', 5, Button)
  ctx.slots.inject('conversation.chat.commandview', () => ctx.slots.register({ name: 'conversation.chat.commandview', key: 'tideglow-mode' }, Receipt))
}
