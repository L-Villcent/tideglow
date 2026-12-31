// Replies in the chat. Shadows DSH's own `assistant-step` renderer through the public slot priority, and hands
// everything that is not a reply back to it. If this one crashes, DSH retires it and shows its own again.
import React, { memo, useLayoutEffect, useMemo, useRef, useState } from 'react'
import { createPortal, flushSync } from 'react-dom'
import { enter } from './glow.js'
import { mend } from './mend.js'

const NODE = 'conversation.chat.node'
const KEY = 'assistant-step'
const FENCE = /(^|\n)[ \t]*(`{3,}|~{3,})[ \t]*(tideglow|openblocks)\b/

/** DSH's renderer, read at render time: the chat plugin may be reloaded on its own */
const native = (ctx, mine) => ctx.slots.entries(NODE).find((e) => e.options.key === KEY && e.component !== mine)

export function registerAnswers(ctx) {
  function Answer(props) {
    const { node, groupPart, sessionId, renderFactorySlot } = props
    const own = native(ctx, Answer)
    if (!own) throw new Error('tideglow: the chat renderer of DSH is missing')
    const injected = useMemo(() => own.inject?.(sessionId) ?? {}, [own, sessionId])
    // Its two child slots belong to its own registration. Their official contents are public factories.
    const renderSlot = useMemo(() => (name, owner) => {
      if (name === 'conversation.chat.reasoning.body') return renderFactorySlot('conversation.chat.reasoning.content', { text: owner.text, running: owner.running })
      if (name === 'conversation.chat.message.images') return renderFactorySlot('conversation.images.content', owner)
      return null
    }, [renderFactorySlot])
    const Native = own.component
    const all = { ...props, ...injected, renderSlot }
    const { blocks, status } = node.data
    const running = status === 'running'
    // An answer that was written before our eyes keeps its elements when it is complete
    const live = useRef(false)
    if (running) live.current = true
    const mine = groupPart !== 'reasoning' && blocks.some((b) => b.kind === 'text' && b.text.trim() && (live.current || FENCE.test(b.text) || mend(b.text) !== b.text))
    if (!mine) return <Native {...all} />

    const rows = []
    let rest = []
    const flush = (last) => {
      if (rest.length) rows.push(<Native {...all} key={'n' + rows.length} node={part(node, rest, last ? status : 'settled')} />)
      rest = []
    }
    blocks.forEach((b, i) => {
      if (b.kind !== 'text') return void (groupPart === 'response' && b.kind === 'reasoning' ? 0 : rest.push(b))
      if (!b.text.trim()) return
      flush(false)
      const last = i === blocks.length - 1
      rows.push(<Reply key={'t' + i} id={`${sessionId}:${node.key}:${i}`} text={b.text} live={running && last} status={last ? status : 'settled'} node={node} Native={Native} all={all} />)
    })
    flush(true)
    return <div className="tg-answer">{rows}</div>
  }
  ctx.slots.inject(NODE, () => ctx.slots.register({ name: NODE, key: KEY, priority: -10, locale: 'chat' }, Answer))
}

const part = (node, blocks, status) => ({ ...node, data: { ...node.data, blocks, status } })

/** One text of the model: words go to DSH's Markdown, interfaces to Tideglow, and all of it comes out of the light in turn */
function Reply({ id, text, live, status, node, Native, all }) {
  const root = useRef(null)
  const message = useRef(null)
  const inside = useRef(false)
  const [texts, setTexts] = useState([])
  const [failed, setFailed] = useState(false)

  useLayoutEffect(() => {
    const el = root.current
    const { glow, leave } = enter(el)
    // Tideglow asks for Markdown in an element of its own: DSH's component goes there, with the context it has here
    glow.texts.set(el, (to, md) => {
      const put = () => setTexts((all) => (all.some((t) => t.to === to) ? all.map((t) => (t.to === to ? { to, md } : t)) : [...all, { to, md }]))
      if (inside.current) put()
      else flushSync(put)
    })
    let m
    try {
      m = message.current = glow.ui.message(el, { id })
    } catch (e) {
      console.error('tideglow', e)
      setFailed(true)
    }
    return () => {
      message.current = null
      glow.writing(m, false)
      glow.texts.delete(el)
      m?.dispose()
      setTexts([])
      leave()
    }
  }, [id])

  useLayoutEffect(() => {
    const m = message.current
    if (!m) return
    const { glow, leave } = enter(root.current)
    if (live) glow.writing(m, true)
    else void m.finished.then(() => glow.writing(m, false))
    inside.current = true
    try {
      m.update(mend(text, live), { done: !live })
    } catch (e) {
      console.error('tideglow', e)
      setFailed(true)
    } finally {
      inside.current = false
      leave()
    }
  }, [id, text, live])

  const stopped = status === 'interrupted'
  return (
    <>
      <div className="tg-reply" ref={root} hidden={failed} />
      {!failed && texts.map((t, i) => createPortal(
        <Words Native={Native} all={all} node={node} md={t.md} status={live && i === texts.length - 1 ? 'running' : 'settled'} />, t.to, String(i)))}
      {failed && <Native {...all} node={part(node, [{ kind: 'text', text }], status)} />}
      {!failed && stopped && <Native {...all} node={part(node, [], status)} />}
    </>
  )
}

const Words = memo(function Words({ Native, all, node, md, status }) {
  const sub = useMemo(() => part(node, [{ kind: 'text', text: md }], status), [node, md, status])
  return <Native {...all} node={sub} />
})
