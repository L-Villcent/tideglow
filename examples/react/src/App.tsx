import { useEffect, useRef, useState, type KeyboardEvent, type RefObject } from 'react'
import { Answer, Hint, useGlow } from './tideglow'

interface Message { id: string; role: 'user' | 'assistant'; content: string }
const QUESTIONS = ['Why are there two tides a day?', 'How should we spend two days in Lisbon?', 'Is a dishwasher worth buying?']

export function App() {
  const page = useRef<HTMLElement>(null)
  const chat = useRef<HTMLDivElement>(null)
  const list = useRef<HTMLDivElement>(null)
  const composer = useRef<HTMLFormElement>(null)
  const [messages, setMessages] = useState<Message[]>(() => JSON.parse(localStorage.getItem('messages') ?? '[]'))
  const [writing, setWriting] = useState<Message | null>(null) // the answer that is on its way
  const [error, setError] = useState('')
  const [draft, setDraft] = useState('')

  function send(text: string): boolean {
    if (!text || writing) return false
    void answer([...messages, { id: crypto.randomUUID(), role: 'user', content: text }])
    return true
  }
  const glow = useGlow(page, composer, chat, send)

  async function answer(asked: Message[]) {
    const reply: Message = { id: crypto.randomUUID(), role: 'assistant', content: '' }
    setMessages(asked)
    setWriting(reply)
    setError('')
    try {
      const res = await fetch('/api/chat', { method: 'POST', body: JSON.stringify({ messages: asked.map(({ role, content }) => ({ role, content })) }) })
      if (!res.ok) throw new Error(await res.text())
      const reader = res.body!.pipeThrough(new TextDecoderStream()).getReader()
      for (let part; !(part = await reader.read()).done; ) {
        reply.content += part.value
        setWriting({ ...reply })
      }
    } catch (e) {
      setError((e as Error).message)
    }
    if (reply.content) setMessages([...asked, reply])
    setWriting(null)
  }

  useEffect(() => localStorage.setItem('messages', JSON.stringify(messages)), [messages])
  useStay(chat, list)

  function submit() {
    if (send(draft.trim())) setDraft('')
  }
  function onKeyDown(e: KeyboardEvent) {
    if (e.key !== 'Enter' || e.shiftKey || e.nativeEvent.isComposing) return
    e.preventDefault()
    submit()
  }

  return (
    <main className="page" ref={page}>
      <div className="chat" ref={chat}>
        <div className="list" ref={list}>
          {!messages.length && (
            <div className="start">
              <h1>What would you like to know?</h1>
              {QUESTIONS.map((q) => <button key={q} onClick={() => send(q)}>{q}</button>)}
            </div>
          )}
          {/* The answer keeps its key when it is complete, so it stays the same element */}
          {[...messages, ...(writing ? [writing] : [])].map((m) =>
            m.role === 'user' ? <div className="user" key={m.id}>{m.content}</div>
              : glow && <Answer key={m.id} glow={glow} id={m.id} text={m.content} done={m.id !== writing?.id} />,
          )}
          {glow && writing && !writing.content && <Hint glow={glow} text="Thinking" />}
          {error && <div className="error">{error}</div>}
        </div>
      </div>
      <form className="composer" ref={composer} onSubmit={(e) => { e.preventDefault(); submit() }}>
        <textarea placeholder="Message" aria-label="Message" value={draft} onChange={(e) => setDraft(e.target.value)} onKeyDown={onKeyDown} />
        <button type="button" disabled={!!writing} onClick={() => setMessages([])}>New chat</button>
        <button disabled={!!writing}>Send</button>
      </form>
    </main>
  )
}

/** Stay at the end, unless somebody scrolls up */
function useStay(chat: RefObject<HTMLElement | null>, list: RefObject<HTMLElement | null>) {
  useEffect(() => {
    const box = chat.current!
    let stay = true
    let last = 0
    const onScroll = () => {
      const end = box.scrollHeight - box.clientHeight - box.scrollTop < 40
      if (end || box.scrollTop < last) stay = end
      last = box.scrollTop
    }
    const grown = new ResizeObserver(() => { if (stay) box.scrollTop = box.scrollHeight })
    box.addEventListener('scroll', onScroll)
    grown.observe(list.current!)
    return () => {
      box.removeEventListener('scroll', onScroll)
      grown.disconnect()
    }
  }, [chat, list])
}
