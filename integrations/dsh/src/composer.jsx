// In the composer: the light, and a small button with the settings.
import React, { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { enter, lightFor } from './glow.js'
import { setLight, useLight } from './prefs.js'
import { t } from './words.js'

export function registerComposer(ctx) {
  function Light(props) {
    const { sessionId, inputActions } = props
    const at = useRef(null)
    const word = useRef(null)
    const [glow, setGlow] = useState(null)
    const { on, look } = useLight()
    const state = props.useInput((s) => s)
    const pictures = props.useProjection('tideglowMode')?.pictures === true
    const running = props.useSessionStatus((all) => {
      const s = all.get(sessionId)
      return !!s?.running && !s.pendingInteraction
    })
    const [writing, setWriting] = useState(false)

    useLayoutEffect(() => {
      const { glow, page, leave } = enter(at.current)
      const card = at.current.closest('[data-composer-card]')
      let made = null
      try {
        made = card && lightFor(card, page, { look })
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
    useEffect(() => void glow?.light?.set({ look }), [glow, look])
    useEffect(() => {
      if (on) glow?.light?.on()
      else glow?.light?.off()
    }, [glow, on])
    // DSH says itself what it is doing. The light only has to know that it is: it stands low over the composer meanwhile
    const waiting = !!glow && on && running && !writing
    useEffect(() => {
      if (!waiting) return
      glow.light?.hint(word.current, '…')
      return () => glow.light?.hint(null)
    }, [glow, waiting])
    return <span ref={at} hidden><i ref={word} /></span>
  }

  function Button(props) {
    const { sessionId } = props
    const Portal = props.useDocumentPortal()
    const button = useRef(null)
    const [open, setOpen] = useState(false)
    const mode = props.useProjection('tideglowMode')
    const { on, look } = useLight()
    const cards = mode?.mode !== 'off'
    const pictures = mode?.pictures === true
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState('')
    async function tell(args) {
      setBusy(true)
      setError('')
      try {
        const r = await ctx.remote.commands.execute(sessionId, `/tideglow-mode ${args}`, [])
        if (!r.ok || r.value?.result?.kind !== 'success') throw new Error(r.value?.result?.text ?? r.error?.message ?? r.error?.code ?? '')
      } catch (e) {
        setError(t('没能改成：', 'Not changed: ') + String(e?.message ?? e))
      }
      setBusy(false)
    }
    const name = t('Tideglow：界面与流光', 'Tideglow: interfaces and light')
    return (
      <>
        <button ref={button} type="button" className="tg-button" data-on={cards || undefined} title={name} aria-label={name} aria-haspopup="dialog" aria-expanded={open}
          onPointerDown={(e) => e.stopPropagation()} onClick={() => setOpen(!open)}>
          <svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 9c3 0 3-3 6-3s3 3 6 3 3-3 6-3M3 14c3 0 3-3 6-3s3 3 6 3 3-3 6-3M3 19c3 0 3-3 6-3s3 3 6 3 3-3 6-3" /></svg>
        </button>
        {open && (
          <Portal>
            <Panel button={button} close={() => setOpen(false)} name={name}>
              <Switch on={cards} disabled={busy} set={(v) => tell(v ? 'auto' : 'off')} title={t('在回答里画界面', 'Interfaces in answers')} note={t('只管这个会话，下一条消息起生效', 'This session, from the next message on')} />
              <Switch on={pictures} disabled={busy || !cards} set={(v) => tell(`auto ${v ? 'pictures' : 'no-pictures'}`)} title={t('真实照片', 'Real photos')} note={t('照片的名字会发给维基百科', 'Names of photos are sent to Wikipedia')} />
              <Switch on={on} set={(v) => setLight({ on: v })} title={t('流光', 'Light')} note={t('这台设备上的所有会话', 'All sessions on this device')} />
              <div className="tg-looks" role="radiogroup" aria-label={t('流光样式', 'Look of the light')}>
                {[['inner', t('框内', 'Inside')], ['glow', t('外发光', 'Glow')], ['edge', t('描边', 'Edge')]].map(([k, label]) => (
                  <button key={k} type="button" role="radio" aria-checked={look === k} disabled={!on} onClick={() => setLight({ look: k })}>{label}</button>
                ))}
              </div>
              {error && <p role="alert">{error}</p>}
            </Panel>
          </Portal>
        )}
      </>
    )
  }

  const add = (name, id, order, C) => ctx.slots.inject(name, () => ctx.slots.register({ name, id, order, label: 'Tideglow' }, (props) => <C key={props.sessionId} {...props} />))
  add('conversation.input.overlay', 'tideglow.light', 5, Light)
  add('conversation.input.right', 'tideglow.button', 5, Button)
}

function Switch({ on, set, title, note, disabled }) {
  return (
    <button type="button" role="switch" aria-checked={on} className="tg-switch" disabled={disabled} onClick={() => set(!on)}>
      <span>{title}<small>{note}</small></span><i aria-hidden="true" />
    </button>
  )
}

function Panel({ button, close, name, children }) {
  const el = useRef(null)
  useLayoutEffect(() => {
    const b = button.current.getBoundingClientRect()
    const p = el.current
    p.style.left = `${Math.max(10, Math.min(b.right - p.offsetWidth, innerWidth - p.offsetWidth - 10))}px`
    p.style.top = `${b.top - p.offsetHeight - 10 > 10 ? b.top - p.offsetHeight - 10 : b.bottom + 10}px`
    p.querySelector('button')?.focus({ preventScroll: true })
  }, [])
  useEffect(() => {
    const down = (e) => !el.current?.contains(e.target) && !button.current?.contains(e.target) && close()
    const key = (e) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      close()
      button.current?.focus({ preventScroll: true })
    }
    document.addEventListener('pointerdown', down, true)
    document.addEventListener('keydown', key, true)
    addEventListener('resize', close)
    return () => {
      document.removeEventListener('pointerdown', down, true)
      document.removeEventListener('keydown', key, true)
      removeEventListener('resize', close)
    }
  }, [])
  return <div ref={el} className="tg-panel" role="dialog" aria-label={name}>{children}</div>
}
