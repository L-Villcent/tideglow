import { createLight } from '@tideglow/light'
import { createUI, localStore } from '@tideglow/ui'
import { wikimediaPictures } from '@tideglow/ui/pictures'

const [page, chat, list, composer, input, button, clear, start] = ['page', 'chat', 'list', 'composer', 'input', 'send', 'clear', 'start'].map((id) => document.getElementById(id))

const light = createLight({ page, composer, chat })
const ui = createUI({
  light,
  findPicture: wikimediaPictures(), // photos by name; the browser asks Wikimedia
  store: localStore(), // sliders, ticks and sent forms are still there after a reload
  onAsk(text) { // somebody pressed a question or sent a form
    if (busy) return false // not sent: it can be pressed again
    void send(text)
  },
})
light.on()

// —— the chat ——

let messages = JSON.parse(localStorage.getItem('messages') ?? '[]') // { id, role, content }
let busy = false

function add(cls, text = '') {
  const el = document.createElement('div')
  el.className = cls
  el.textContent = text
  list.append(el)
  return el
}

async function send(text) {
  busy = button.disabled = clear.disabled = true
  list.querySelector('.start')?.remove()
  add('user', text)
  messages.push({ id: crypto.randomUUID(), role: 'user', content: text })

  const id = crypto.randomUUID()
  const message = ui.message(add('answer'), { id })
  const hint = add('hint')
  light.hint(hint, 'Thinking')
  let answer = ''
  let error = ''
  try {
    const res = await fetch('/api/chat', { method: 'POST', body: JSON.stringify({ messages: messages.map(({ role, content }) => ({ role, content })) }) })
    if (!res.ok) throw new Error(await res.text())
    const reader = res.body.pipeThrough(new TextDecoderStream()).getReader()
    for (let part; !(part = await reader.read()).done; ) {
      message.update((answer += part.value)) // always all of the text so far
      hint.remove()
    }
  } catch (e) {
    error = e.message
  }
  if (answer) {
    message.update(answer, { done: true })
    messages.push({ id, role: 'assistant', content: answer })
  } else {
    light.hint(null)
    hint.remove()
  }
  if (error) add('error', error)
  localStorage.setItem('messages', JSON.stringify(messages))
  busy = button.disabled = clear.disabled = false
}

// What was said before
for (const { id, role, content } of messages) {
  if (role === 'user') add('user', content)
  else ui.message(add('answer'), { id }).update(content, { done: true })
}
if (!messages.length) list.append(start.content.cloneNode(true))

list.addEventListener('click', (e) => {
  if (!busy && e.target.closest('.start button')) void send(e.target.textContent)
})
composer.addEventListener('submit', (e) => {
  e.preventDefault()
  const text = input.value.trim()
  if (!text || busy) return
  input.value = ''
  void send(text)
})
input.addEventListener('keydown', (e) => {
  if (e.key !== 'Enter' || e.shiftKey || e.isComposing) return
  e.preventDefault()
  composer.requestSubmit()
})
clear.addEventListener('click', () => {
  localStorage.removeItem('messages')
  location.reload()
})

// Stay at the end, unless somebody scrolls up
let stay = true
let last = 0
chat.addEventListener('scroll', () => {
  const end = chat.scrollHeight - chat.clientHeight - chat.scrollTop < 40
  if (end || chat.scrollTop < last) stay = end
  last = chat.scrollTop
})
new ResizeObserver(() => { if (stay) chat.scrollTop = chat.scrollHeight }).observe(list)
