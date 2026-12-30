// Everything between React and tideglow. Copy this file into your app.
import { createLight, type Light } from '@tideglow/light'
import { createUI, localStore, type Message, type UI } from '@tideglow/ui'
import { wikimediaPictures } from '@tideglow/ui/pictures'
import worker from '@tideglow/ui/worker.js?url'
import MarkdownIt from 'markdown-it'
import { useEffect, useLayoutEffect, useRef, useState, type RefObject } from 'react'

export interface Glow { light: Light; ui: UI }
type Box = RefObject<HTMLElement | null>

// Your own Markdown renderer goes here. This one leaves out HTML the model writes
const markdown = new MarkdownIt({ linkify: true })

/** One per chat. onAsk: somebody pressed a question or sent a form; return false if it was not sent */
export function useGlow(page: Box, composer: Box, chat: Box, onAsk: (text: string) => boolean): Glow | null {
  const [glow, setGlow] = useState<Glow | null>(null)
  const ask = useRef(onAsk)
  useEffect(() => { ask.current = onAsk })
  useEffect(() => {
    const light = createLight({ page: page.current!, composer: composer.current!, chat: chat.current! })
    const ui = createUI({
      light,
      worker,
      findPicture: wikimediaPictures(), // photos by name; the browser asks Wikimedia
      store: localStore(), // sliders, ticks and sent forms are still there after a reload
      text: (el, text) => { el.innerHTML = markdown.render(text) },
      onAsk: (text) => ask.current(text),
    })
    light.on()
    setGlow({ light, ui })
    return () => {
      ui.dispose()
      light.dispose()
    }
  }, [page, composer, chat])
  return glow
}

/** An answer. text is always all of it so far; done once nothing more will come */
export function Answer({ glow, id, text, done }: { glow: Glow; id: string; text: string; done: boolean }) {
  const el = useRef<HTMLDivElement>(null)
  const message = useRef<Message | null>(null)
  useLayoutEffect(() => {
    const m = (message.current = glow.ui.message(el.current!, { id }))
    return () => m.dispose()
  }, [glow, id])
  useLayoutEffect(() => {
    if (text) message.current!.update(text, { done })
  }, [glow, id, text, done])
  return <div className="answer" ref={el} />
}

/** The line people see while they wait. Take it away when the first words are there */
export function Hint({ glow, text }: { glow: Glow; text: string }) {
  const el = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => glow.light.hint(el.current, text), [glow, text])
  useLayoutEffect(() => () => glow.light.hint(null), [glow])
  return <div className="hint" ref={el} />
}
