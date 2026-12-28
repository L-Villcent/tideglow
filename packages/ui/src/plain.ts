// A small stand-in for a Markdown renderer: paragraphs, headings, lists, code, bold, inline code and links. Hosts will want to pass their own.
const INLINE = /`([^`\n]+)`|\*\*(?=\S)([^*\n]+?)\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)/g
function words(el: HTMLElement, s: string): HTMLElement {
  let at = 0
  for (const m of s.matchAll(INLINE)) {
    el.append(s.slice(at, m.index))
    const e = document.createElement(m[1] != null ? 'code' : m[2] != null ? 'strong' : 'a')
    e.textContent = m[1] ?? m[2] ?? m[3]!
    if (m[4]) Object.assign(e, { href: m[4], target: '_blank', rel: 'noopener noreferrer' })
    el.append(e)
    at = m.index + m[0].length
  }
  el.append(s.slice(at))
  return el
}
const make = (tag: string) => document.createElement(tag)

export function plainText(el: HTMLElement, markdown: string): void {
  const out: HTMLElement[] = []
  const rows = markdown.replace(/\r\n?/g, '\n').split('\n')
  for (let i = 0; i < rows.length; i++) {
    const row = rows[i]!
    if (!row.trim()) continue
    const fence = /^ {0,3}(`{3,}|~{3,})/.exec(row)
    if (fence) {
      const code: string[] = []
      while (++i < rows.length && !rows[i]!.trim().startsWith(fence[1]!)) code.push(rows[i]!)
      const pre = make('pre')
      pre.append(make('code'))
      pre.firstChild!.textContent = code.join('\n')
      out.push(pre)
      continue
    }
    const head = /^(#{1,4})\s+(.*)/.exec(row)
    if (head) {
      out.push(words(make('h' + Math.min(6, head[1]!.length + 1)), head[2]!))
      continue
    }
    const item = /^\s*(?:[-*]|(\d+)[.)])\s+(.*)/
    if (item.test(row)) {
      const list = make(item.exec(row)![1] ? 'ol' : 'ul')
      for (let m; i < rows.length && (m = item.exec(rows[i]!)); i++) list.append(words(make('li'), m[2]!))
      i--
      out.push(list)
      continue
    }
    const text = [row]
    while (i + 1 < rows.length && rows[i + 1]!.trim() && !/^\s*(?:[-*]|\d+[.)])\s|^#{1,4}\s|^ {0,3}(?:`{3}|~{3})/.test(rows[i + 1]!)) text.push(rows[++i]!)
    out.push(words(make('p'), text.join('\n')))
  }
  el.replaceChildren(...out)
}
