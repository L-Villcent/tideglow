// Models sometimes leave the fence off, most of all around a last `<Ask … />`. A component that stands on lines of its own,
// outside any code, gets the fence it was meant to have. Code samples in fences of their own are never touched.
const NAMES = ('Ask BarChart Bars BeforeAfter Button Calendar Card Checklist Compare Cycle Flashcards Flow Form Gallery Grid Heatmap Layers Lines List '
  + 'More Note Parts PieChart Plan ProsCons Quadrant Quiz Quote Recipe Row ScatterChart Schedule Slider Sources Split Stats Steps StepThrough Swatches '
  + 'Table Tabs Timeline Timer Tree Window').split(' ')
const START = new RegExp(`^ {0,3}<(${NAMES.join('|')})(?=[\\s/>]|$)`)
const MARK = '``````'

/** Where the tag that starts at i ends, null: not yet */
function tagEnd(s, i) {
  let depth = 0
  for (; i < s.length; i++) {
    const c = s[i]
    if (c === '"' || c === "'" || c === '`') {
      while (++i < s.length && s[i] !== c) if (s[i] === '\\' && depth) i++
    } else if (c === '{') depth++
    else if (c === '}') depth--
    else if (!depth && c === '>') return { end: i + 1, self: s[i - 1] === '/' }
  }
  return null
}
/** Where the element that starts at i ends, null: not yet */
function elementEnd(s, i, name) {
  const tag = tagEnd(s, i)
  if (!tag || tag.self) return tag?.end ?? null
  const inner = new RegExp(`<${name}(?=[\\s/>])|</${name}\\s*>`, 'g')
  inner.lastIndex = tag.end
  for (let open = 1, m; (m = inner.exec(s));) {
    if (m[0][1] === '/') {
      if (!--open) return inner.lastIndex
    } else {
      const t = tagEnd(s, m.index)
      if (!t) return null
      if (!t.self) open++
      inner.lastIndex = t.end
    }
  }
  return null
}

export function mend(text, live = false) {
  if (!text.includes('<')) return text
  let out = ''
  let at = 0
  let fence = null
  while (at < text.length) {
    const lf = text.indexOf('\n', at)
    const next = lf < 0 ? text.length : lf + 1
    const row = text.slice(at, next).trimEnd()
    const mark = /^ {0,3}(`{3,}|~{3,})(.*)$/.exec(row)
    if (mark && fence) {
      if (!mark[2].trim() && mark[1].startsWith(fence)) fence = null
    } else if (mark && (mark[1][0] !== '`' || !mark[2].includes('`'))) fence = mark[1]
    else if (!fence) {
      const name = START.exec(row)?.[1]
      const from = at + row.indexOf('<')
      // Its name is still being written
      if (live && lf < 0 && /^ {0,3}<[A-Za-z]*$/.test(row) && NAMES.some((n) => n.startsWith(row.trim().slice(1)))) return out
      if (name) {
        const end = elementEnd(text, from, name)
        if (end === null) {
          if (live) return `${out}${MARK}tideglow\n${text.slice(from)}`
        } else {
          const stop = text.indexOf('\n', end)
          const tail = text.slice(end, stop < 0 ? text.length : stop)
          if (!tail.trim()) {
            out += `${MARK}tideglow\n${text.slice(from, end)}\n${MARK}\n`
            at = stop < 0 ? text.length : stop + 1
            continue
          }
        }
      }
    }
    out += text.slice(at, next)
    at = next
  }
  return out
}
