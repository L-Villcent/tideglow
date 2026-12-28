// The message a form sends. It is made of what can be seen: titles, chosen options, words in the fields. The code of the interface has no say in it.
import { fill, type Words } from './words'

export interface Answer {
  title: string
  value: string
}
const tidy = (s: string) => s.replace(/\s+/g, ' ').trim()
const bare = (s: string) => tidy(s).replace(/[?？:：。.]\s*$/, '')
/** Visible words only: hidden and transparent ones do not count */
const seen = (n: Element | null | undefined): string => (n && n.checkVisibility?.({ opacityProperty: true, visibilityProperty: true }) !== false ? tidy((n as HTMLElement).innerText) : '')
type Field = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

function read(el: Element, w: Words): Answer {
  const c = el.querySelector<Field>('input, select, textarea')
  if (el.matches('[data-tg-q]')) {
    const title = bare(seen(el.querySelector('[data-tg-title]')))
    const text = el.querySelector<HTMLTextAreaElement>('[data-tg-text]')
    return { title, value: text ? text.value.trim() : [...el.querySelectorAll('[data-tg-opt][aria-checked="true"]')].map((o) => seen(o.querySelector('[data-tg-label]'))).filter(Boolean).join(w.formList) }
  }
  if (el.matches('.ui-slider')) return { title: bare(seen(el.querySelector('span'))), value: seen(el.querySelector('output')) }
  if (el.matches('.tg-num')) return { title: bare(seen(el.querySelector('span'))), value: seen(el.querySelector('output')) }
  if (el.matches('.ui-check')) return { title: bare(seen(el)), value: (c as HTMLInputElement | null)?.checked ? w.yes : w.no }
  if (el.matches('.tg-tabs, .ui-tabs, .ui-radio')) {
    const on = el.querySelector('[aria-selected="true"], [aria-pressed="true"]')
    return { title: bare(el.querySelector('[role="tablist"]')?.getAttribute('aria-label') || el.getAttribute('aria-label') || w.selected), value: seen(on) }
  }
  if (el.matches('.tg-field')) return { title: bare(seen(el.querySelector('span'))), value: seen(el.querySelector('.tg-sel > button > span')) }
  return { title: bare(seen(el.querySelector('span'))), value: c?.tagName === 'SELECT' ? tidy((c as HTMLSelectElement).selectedOptions[0]?.text ?? '') : (c?.value.trim() ?? '') }
}

/** Questions first, then other controls in the form. What is only drawn in a picture of an option does not count */
export function readForm(form: Element, w: Words): { answers: Answer[]; text: string } {
  const all = [...form.querySelectorAll('[data-tg-q]')]
  for (const el of form.querySelectorAll('.ui-slider, .ui-field, .ui-check, .ui-tabs, .ui-radio, .tg-num, .tg-tabs, .tg-field'))
    if (!el.closest('.tg-art') && !all.some((x) => x.contains(el)) && !(el.matches('.tg-field') && el.querySelector('.tg-tabs'))) all.push(el)
  const answers = all.map((el) => read(el, w)).filter((a) => a.title && a.value)
  const said = form.querySelector<HTMLTextAreaElement>('[data-tg-say]')?.value.trim() ?? ''
  const many = answers.length > 3
  const text = [answers.map((a) => a.title + w.formColon + a.value).join(many ? '\n' : w.formNext), said].filter(Boolean).join(many ? '\n\n' : '\n')
  return { answers, text }
}

/** Sent: it stays as it is and cannot be changed any more (see [data-tg-sent] in kit/parts.css) */
export function lockForm(form: HTMLElement, on: boolean): void {
  if (on) form.dataset.tgSent = '1'
  else delete form.dataset.tgSent
  form.inert = on
}

const REASON = 120
export const rewriteText = (w: Words, why: string): string => fill(w.rewriteAsk, { why: tidy(why).slice(0, REASON) })
