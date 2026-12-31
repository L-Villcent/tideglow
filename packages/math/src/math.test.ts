// npm test. Only what needs no browser. Chinese is in here on purpose: money, punctuation and formulas in it follow rules of their own
import assert from 'node:assert/strict'
import { test } from 'node:test'
import { auto, compile, digits, fmt, lets, places, root, solveFor, template, ticks } from './calc'
import { cut, MARK } from './cut'
import { texSafe } from './fix'
import { facesIn } from './fonts'
import { match } from './letters'
import { breakAt, breakLines, pieces } from './lines'
import { compose, texNumber, unslash } from './marks'
import { blockAt, markAfter, mathAt, nextMath, spansOf } from './scan'
import { type ChartSpec, type DeriveSpec, type FormulaSpec, parseSpec, rangeOf } from './spec'
import { loadMath, mathml, plainTex, tex } from './tex'
import { en, wordsFor, zh } from './words'

const near = (a: number | null, b: number, d = 2) => assert.ok(a !== null && Math.abs(a - b) < 10 ** -d / 2, `${a} is not ${b}`)
const same = (a: unknown, b: unknown, m?: string) => assert.deepEqual(a === undefined ? a : JSON.parse(JSON.stringify(a)), JSON.parse(JSON.stringify(b)), m)
const part = (a: object | null, b: object) => { for (const [k, v] of Object.entries(b)) same((a as Record<string, unknown>)[k], v, k) }

const run = (s: string, env: Record<string, number> = {}) => compile(s, Object.keys(env))?.(env) ?? null

test('calc: four operations, powers, brackets', () => {
  assert.equal(run('1+2*3'), 7)
  assert.equal(run('(1+2)*3'), 9)
  assert.equal(run('-2^2'), -4)
  assert.equal(run('2^3^2'), 512)
  assert.equal(run('2**-1'), 0.5)
  assert.equal(run('7-3-2'), 2)
  assert.equal(run('8/4/2'), 1)
  assert.equal(run('1e4+.5'), 10000.5)
  assert.equal(run('10_000*2'), 20000)
})
test('calc: signs left out, other ways to write them', () => {
  assert.equal(run('2x', { x: 3 }), 6)
  assert.equal(run('2(x+1)(x-1)', { x: 3 }), 16)
  assert.equal(run('2x^2', { x: 3 }), 18)
  assert.equal(run('a×b÷2−1', { a: 4, b: 5 }), 9)
  assert.equal(run('x²', { x: 5 }), 25)
  assert.equal(run('Math.sqrt(16)+Math.PI*0'), 4)
})
test('calc: functions and constants', () => {
  assert.equal(run('sqrt(9)+max(1,2,5)-abs(-3)'), 5)
  assert.equal(run('ln(e)'), 1)
  near(run('log(1000)'), 3)
  near(run('log(8,2)'), 3)
  assert.equal(run('e', { e: 5 }), 5)
  near(run('2*pi'), 6.2832, 3)
  near(run('2π'), 6.2832, 3)
})
test('calc: what is wrong or unknown is nothing', () => {
  for (const s of ['', '1+', '(1', '1)', '1 2', 'foo', 'foo(1)', 'sqrt', 'sqrt()', 'sqrt(1,2)', 'x.y', 'a=1', '1;2', 'constructor', 'toString(1)', '__proto__', 'x?1:2', '"a"', '`1`', 'min(1,,2)', '1..2.']) assert.equal(compile(s, ['x', 'a']), null, s)
  assert.equal(compile('1+'.repeat(300) + '1', []), null)
  assert.equal(compile('('.repeat(80) + '1' + ')'.repeat(80), []), null)
  assert.equal(compile('-'.repeat(200) + '1', []), null)
  assert.equal(compile(undefined, []), null)
})
test('calc: dividing by zero does not throw', () => {
  assert.equal(run('1/0'), Infinity)
  assert.equal(Number.isNaN(run('sqrt(-1)')), true)
})
test('calc: quantities in between, in any order, not in circles', () => {
  const l = lets({ k: 'n*12', q: '(1+i)^k', i: 'r/1200', a: 'b', b: 'a' }, ['r', 'n'])
  const env: Record<string, number> = { r: 12, n: 1 }
  l.fill(env)
  assert.equal(env.k, 12)
  near(env.q, 1.1268, 3)
  assert.ok(!l.names.includes('a'))
})
test('calc: solving backwards', () => {
  const pay = (P: number, y: number, n: number) => {
    const i = y / 1200
    const q = (1 + i) ** (n * 12)
    return (P * 1e4 * i * q) / (q - 1)
  }
  near(solveFor((P) => pay(P, 3.1, 30) - 5000, 20, 500, 100), 117.09, 1)
  near(solveFor((y) => pay(100, y, 30) - 5000, 2, 6, 3.1), 4.39, 1)
  // 滑块范围外面的也找得到；怎么都不够的是无解
  near(solveFor((n) => pay(100, 3.1, n) - 30000, 5, 30, 30), 2.9, 1)
  assert.equal(solveFor((n) => pay(100, 3.1, n) - 1000, 5, 30, 30), null)
  near(root((x) => x * x - 4, -10, 10, 3), 2)
  near(root((x) => x * x - 4, -10, 10, -3), -2)
  assert.equal(root((x) => 1 / x, -1, 1.03, 0), null)
  assert.equal(root(() => NaN, 0, 1, 0), null)
})
test('calc: numbers as text', () => {
  assert.equal(fmt(1234567.891, 1), '1,234,567.9')
  assert.equal(fmt(-0.001, 1), '0.0')
  assert.match(fmt(-3.25, 1), /^−3\.[23]$/)
  same([places(5), places(0.05), places(0.1), places(1 / 3)], [0, 2, 1, 6])
  same([auto(5), auto(4270.4), auto(53.72), auto(3.14159), auto(0.00123), auto(NaN), auto(NaN, 'none')], ['5', '4,270', '53.7', '3.14', '0.0012', '—', 'none'])
  assert.equal(digits(0.28), 2)
})
test('calc: sentences with calculations', () => {
  assert.equal(template('共付利息 {a/3:1} 万元', ['a'])!({ a: 10 }), '共付利息 3.3 万元')
  assert.equal(template('约 {a} 倍，{b}', ['a', 'b'])!({ a: 2, b: 1.5 }), '约 2 倍，1.50')
  assert.equal(template('{zz}', ['a']), null)
  assert.equal(template('{1/a}', ['a'])!({ a: 0 }), null)
  assert.equal(template('没有算式', [])!({}), '没有算式')
})
test('calc: marks of an axis', () => {
  same(ticks(0, 10, 5), [0, 2, 4, 6, 8, 10])
  same(ticks(-5.4, 5.4, 4), [-5, 0, 5])
  same(ticks(1, 1, 4), [1])
})

const S = (...ids: string[]) => ids.map((id) => ({ id, sym: id }))

test('marks: every quantity is found', () => {
  assert.equal(compose('M=P\\cdot\\frac{r(1+r)^n}{(1+r)^n-1}', S('M', 'P', 'r', 'n')), '\\v{M}{M}=\\v{P}{P}\\cdot\\frac{\\v{r}{r}(1+\\v{r}{r})^{\\v{n}{n}}}{(1+\\v{r}{r})^{\\v{n}{n}}-1}')
  assert.equal(compose('\\sin\\omega t', [{ id: 'w', sym: '\\omega' }]), '\\sin\\v{w}{\\omega} t')
})
test('marks: not in commands, names, other indices', () => {
  assert.equal(compose('\\pi r^2', S('p', 'i', 'r')), '\\pi \\v{r}{r}^2')
  assert.equal(compose('\\text{area}=a', S('a')), '\\text{area}=\\v{a}{a}')
  assert.equal(compose('x_1+x', [{ id: 'x', sym: 'x' }]), 'x_1+\\v{x}{x}')
  assert.equal(compose('x_1+x_2', [{ id: 'a', sym: 'x_1' }, { id: 'b', sym: 'x_2' }]), '\\v{a}{x_1}+\\v{b}{x_2}')
})
test('marks: a piece as a whole, and what is in it', () => {
  assert.equal(compose('x=A\\,e^{-g t}', S('A', 'g'), [{ id: 'env', sym: 'A\\,e^{-g t}' }]), 'x=\\v{env}{\\v{A}{A}\\,e^{-\\v{g}{g} t}}')
})
test('marks: numbers get signs and brackets', () => {
  const n = new Map([['a', '3'], ['b', '4'], ['c', '-2'], ['r', '0.26\\%']])
  const f = (t: string) => compose(t, S('a', 'b', 'c', 'r'), [], n).replace(/\\v\{\w+\}\{((?:[^{}]|\{[^{}]*\})*)\}/g, '$1')
  assert.equal(f('2ab'), '2\\times 3\\times 4')
  assert.equal(f('a^2+b^2'), '3^2+4^2')
  assert.equal(f('c^2-4ac'), '(-2)^2-4\\times 3\\times (-2)')
  assert.equal(f('a+c'), '3+(-2)')
  assert.equal(f('y=c'), 'y=-2')
  assert.equal(f('a(1+r)^b'), '3(1+0.26\\%)^{4}')
  assert.equal(f('r^2'), '(0.26\\%)^2')
  assert.equal(f('\\sin a'), '\\sin 3')
  assert.equal(f('a\\sin b'), '3\\times \\sin 4')
  assert.equal(f('\\frac{ab}{2}h'), '\\frac{3\\times 4}{2}h')
  assert.equal(f('\\pi a^2'), '\\pi \\times 3^2')
  assert.equal(f('e^{ab}'), 'e^{3\\times 4}')
})
test('marks: numbers as LaTeX, escaped twice', () => {
  assert.equal(texNumber('1,170,900'), '1{,}170{,}900')
  assert.equal(texNumber('0.2583 %'), '0.2583\\%')
  assert.equal(texNumber('−3'), '-3')
  assert.equal(unslash('\\\\frac{a}{b}'), '\\frac{a}{b}')
  assert.equal(unslash('\\begin{cases}a\\\\b\\end{cases}'), '\\begin{cases}a\\\\b\\end{cases}')
})

const P = <T>(o: unknown) => parseSpec(JSON.stringify(o)) as T

test('spec: a derivation, written in several ways', () => {
  const s = P<DeriveSpec>({ kind: 'derive', title: '推导', steps: [{ tex: '$a=b$', why: '开始' }, ['b=c', '换一下'], { latex: '\\\\frac{a}{b}=1', text: '除' }, 'c=d', { why: '没有式子' }, null] })
  same(s.steps, [{ tex: 'a=b', why: '开始' }, { tex: 'b=c', why: '换一下' }, { tex: '\\frac{a}{b}=1', why: '除' }, { tex: 'c=d', why: '' }])
  assert.equal(P<DeriveSpec>({ kind: 'derive', steps: [['\frac{a}{b}=\beta']] }).steps[0]!.tex, '\\frac{a}{b}=\\beta')
  assert.equal(P({ kind: 'derive', steps: [] }), null)
})
test('spec: ranges and steps are filled in', () => {
  const s = P<FormulaSpec>({ kind: 'formula', tex: 'c=\\sqrt{a^2+b^2}', calc: 'sqrt(a^2+b^2)', vars: { a: { name: '一边', value: 3 }, b: { name: '另一边', value: '4' } } })
  same(s.vars.map((v) => [v.id, v.value, v.min, v.max, v.step]), [['a', 3, 0, 10, 0.1], ['b', 4, 0, 10, 0.1]])
  assert.equal(s.out?.id, 'c')
  const t = P<FormulaSpec>({ kind: 'formula', tex: 'v=v_0+at', vars: [{ sym: 'v_0', value: -3 }, { sym: '\\Delta t', value: 1, min: 5, max: 2 }, { value: 3 }, 'x'], out: { sym: 'v' } })
  same(t.vars.map((v) => [v.id, v.sym, v.min, v.max]), [['v_0', 'v_0', -10, 10], ['Deltat', '\\Delta t', 1, 5]])
  assert.equal(t.vars[0]!.d, 1)
})
test('spec: a graph, its pieces and quantities', () => {
  const s = P<ChartSpec>({ kind: 'chart', tex: 'x=A', y: 'A*cos(t)', x: { id: 't', max: 6 }, vars: [{ id: 'A', value: 2, min: 1, max: 5 }], marks: [{ of: 'A', point: [0, 'A'], label: '起点' }, { of: 'e^{-t}', band: 'A' }, { of: 'A' }, 3] })
  same(s.marks, [{ of: 'A', band: undefined, span: undefined, point: ['0', 'A'], label: '起点' }, { of: 'part0', band: 'A', span: undefined, point: undefined, label: undefined }])
  same(s.whole, [{ id: 'part0', sym: 'e^{-t}' }])
  same([s.x.min, s.x.max], [0, 6])
  const [lo, hi] = rangeOf(s)
  assert.ok(hi > 5)
  assert.ok(hi < 6.5)
  assert.ok(lo < -5)
  assert.equal(P({ kind: 'chart', tex: 'x' }), null)
})
test('spec: a curve that shoots off does not flatten the rest', () => {
  const [lo, hi] = rangeOf(P<ChartSpec>({ kind: 'chart', tex: 'y', y: 'tan(x)', x: { min: 0, max: 6 }, vars: [] }))
  assert.ok(hi - lo < 80)
  assert.equal(rangeOf(P<ChartSpec>({ kind: 'chart', tex: 'y', y: 'x^2', x: { min: 0, max: 10 }, vars: [] }))[0], 0)
})
test('spec: anything else is nothing', () => {
  for (const x of [undefined, '', 'x', '[]', '{}', '{"kind":"formula"}', '{"kind":"trip"}']) assert.equal(parseSpec(x), null)
})
test('fix: single backslashes in strings', () => {
  assert.equal(texSafe("{ tex: '\\frac{a}{b}', why: '两边\\n除以 $\\beta$' }"), "{ tex: '\\\\frac{a}{b}', why: '两边\\n除以 $\\\\beta$' }")
  assert.equal(texSafe("{ tex: '\\\\frac{a}{b}' }"), "{ tex: '\\\\frac{a}{b}' }")
  assert.equal(texSafe('<Formula tex="\\frac{a}{b}" />'), '<Formula tex="\\frac{a}{b}" />')
  assert.equal(texSafe("tex: String.raw`\\frac`"), "tex: String.raw`\\frac`")
  assert.equal(texSafe("tex={'\\sin x'}"), "tex={'\\\\sin x'}")
  assert.equal(texSafe("text: '\\n'"), "text: '\\n'")
  // Steps without names
  assert.equal(texSafe("<Derive steps={[['\\frac{a}{b}', 'by $\\beta$'], '\\Rightarrow c']} />"), "<Derive steps={[['\\\\frac{a}{b}', 'by $\\\\beta$'], '\\\\Rightarrow c']} />")
  assert.equal(texSafe("<List items={['\\d']} />"), "<List items={['\\d']} />")
})
test('fix: while it is written, it only goes on', () => {
  const all = "<Derive steps={[{ tex: '\\frac{b}{a}\\\\x', why: '除以 $\\alpha$，\\'好\\'' }, { tex: 'a' }]} />"
  let was = ''
  for (let i = 1; i <= all.length; i++) {
    const s = texSafe(all.slice(0, i))
    assert.equal(s.startsWith(was), true, all.slice(0, i))
    was = s
  }
})
test('letters: the same order first, then what moved', () => {
  const L = (s: string) => [...s].map((ch, x) => ({ ch, x }))
  const m = match(L('x+c=0'), L('x=-c'))
  same(m.to, [0, 3, -1, 2])
  same([...m.moved], [3])
  same(m.gone, [1, 4])
})

const ops = (s: string) => pieces(s)?.map((p) => p.op)

test('lines: cut at the outermost level only', () => {
  same(ops('a=b+c-d'), ['', '=', '+', '-'])
  same(ops('f(x+1)=\\frac{a+b}{c}'), ['', '='])
  same(ops('\\left(a+b\\right)+c'), ['', '+'])
  same(ops('\\left[0,1\\right)+c'), ['', '+'])
  same(ops('\\sum_{n=0}^{N}x=1'), ['', '='])
})
test('lines: a sign is not an operation', () => {
  same(ops('-a=-b'), ['', '='])
  same(ops('x^-+y'), ['', '+'])
})
test('lines: not if it has lines of its own', () => {
  assert.equal(pieces('a\\\\b'), null)
  assert.equal(pieces('a=b\\tag{1}'), null)
  same(ops('\\begin{cases}a&b\\\\c&d\\end{cases}=1'), ['', '='])
})
test('lines: equals signs first, nothing gets lost', () => {
  const width = (t: string) => t.replace(/[{}]/g, '').length * 10
  const s = 'y=aaaaaaaa=bbbbbbbb=cccccccc'
  const a = breakLines(pieces(s)!, 150, width, 10)!
  same(a.rows, ['y=aaaaaaaa', '{}=bbbbbbbb', '{}=cccccccc'])
  const long = 'y=' + Array.from({ length: 12 }, (_, i) => `x${i}`).join('+')
  const b = breakLines(pieces(long)!, 200, width, 10)!
  assert.equal(b.rows.join('').replace(/\{\}/g, ''), long)
  assert.equal(b.rows.every((r, i) => width(r) + (i ? b.pad : 0) <= 200), true)
  assert.ok(b.rows.length > 1)
})
test('lines: a piece wider than the line', () => {
  assert.equal(breakLines(pieces('y=' + 'a'.repeat(80))!, 200, (t) => t.length * 10, 10), null)
})
test('lines: two formulas side by side', () => {
  const width = (t: string) => t.replace(/[{}]/g, '').length * 10
  same(breakLines(pieces('|x|=a\\qquad R(t)=b')!, 100, width, 10), { rows: ['|x|=a', ' R(t)=b'], pad: 0 })
})
test('lines: left, sign, right', () => {
  same(breakAt('ax^2+bx=-c'), ['ax^2+bx', '=', '-c'])
  same(breakAt('x\\approx 1=2'), ['x', '\\approx', ' 1=2'])
  same(breakAt('=a+b'), ['', '=', 'a+b'])
  same(breakAt('\\Rightarrow x>1'), ['', '\\Rightarrow', 'x>1'])
  assert.equal(breakAt('a+b'), null)
  assert.equal(breakAt('\\sum_{i=1}^n i'), null)
})

const all = (s: string) => spansOf(s).map((h) => h.tex)

test('scan: four ways to write one', () => {
  same(all('设 $x^2$，$$y=1$$，\\(a+b\\)，\\[c\\]'), ['x^2', 'y=1', 'a+b', 'c'])
  same(mathAt('$$x$$', 0), { end: 5, tex: 'x', block: true })
  assert.equal(mathAt('\\[\n\\frac{1}{2}\n\\]', 0)?.tex, '\\frac{1}{2}')
})
test('scan: money is not a formula', () => {
  for (const s of [
    '$5 到 $10',
    '$5到$10',
    '从 $5 涨到 $10，又跌回 $7',
    'costs $5 and gets $10 back',
    '花了$5，再花$3就够',
    '$5-$10',
    '$1,000–$2,000',
    'US$5 和 US$6',
    '5$ 和 6$',
    '每月 $20（约 145 元），一年 $240',
    'between $5 and 10$ each',
    '$3.50/$4.50',
    '$5，$6，$7',
    '$20M 对 $30M',
  ])
    same(all(s), [], s)
})
test('scan: neither are variables and commands', () => {
  for (const s of ['$HOME', '$HOME 和 $PATH', '$HOME/$USER', '$HOME:$PATH', 'echo $HOME/bin:$PATH', '${a}和${b}', '$env:TEMP\\a;$env:PATH', '$1$2', '$MY_VAR_NAME$', 'kill $$ 和 $$', '$ ls $', 'a$b$', '\\$5 和 \\$6', '$i++; $j++', '$HOME$', '$a = 1; $b = 2'])
    same(all(s), [], s)
})
test('scan: money and formulas together', () => {
  same(all('单价 $5，数量 $x$'), ['x'])
  same(all('一共 $100 元，其中 $p=0.3$'), ['p=0.3'])
  same(all('$x$ 每个 $5'), ['x'])
})
test('scan: escaped brackets', () => {
  for (const s of ['\\[注\\]', '\\[TODO\\]', '\\[链接\\](https://a.b)', '\\[ \\]', '\\[see note\\]', '\\\\[x\\\\]', '\\\\(x\\\\)', '\\(见下文，第三节\\)']) same(all(s), [], s)
})
test('scan: next to Chinese, punctuation, digits', () => {
  same(all('设$x$为实数'), ['x'])
  same(all('（$a$、$b$）'), ['a', 'b'])
  same(all('$n$th term'), ['n'])
  same(all('3$\\times$4'), ['\\times'])
  same(all('$k$-近邻'), ['k'])
  same(all('三角形 $ABC$'), ['ABC'])
  same(all('$5$'), ['5'])
  same(all('$a:b$，$a/b$，$f: X \\to Y$'), ['a:b', 'a/b', 'f: X \\to Y'])
})
test('scan: Chinese inside', () => {
  same(all('$v_{平均}=\\frac{s}{t}$'), ['v_{平均}=\\frac{s}{t}'])
  same(all('$\\text{速度，单位米}$'), ['\\text{速度，单位米}'])
  same(all('$速度=路程/时间$'), ['速度=路程/时间'])
  same(all('$$面积=\\pi r^2$$'), ['面积=\\pi r^2'])
})
test('scan: nested brackets, environments', () => {
  same(all('$\\frac{\\sqrt{x_{1}^{2}}}{\\{a\\}}$'), ['\\frac{\\sqrt{x_{1}^{2}}}{\\{a\\}}'])
  same(all('$\\$5$'), ['\\$5'])
  same(all('\\[a\\\\[4pt]b\\]'), ['a\\\\[4pt]b'])
  assert.equal(all('$$\\begin{cases}x\\\\y\\end{cases}$$').length, 1)
  assert.equal(all('$\\sin x \\text{ if } x > 0$').length, 1)
})
test('scan: not across lines', () => {
  same(all('$x\ny$'), [])
  same(all('\\(x\n\ny\\)'), [])
  same(all('有 $x 没收尾'), [])
  same(all('$`a`$'), [])
  same(all('$$' + 'x'.repeat(5000) + '$$'), [])
})
const open = (s: string, i = s.search(/[$\\]/)) => !!mathAt(s, i, true)?.open
test('scan: unfinished ones wait', () => {
  for (const s of ['设 $', '设 $x', '设 $x^2 +', '$$', '$$\nx=', '$$x$', '\\', '\\(', '\\[\nx', '$\\frac{1}{']) assert.equal(open(s), true, s)
})
test('scan: what cannot be one does not wait', () => {
  for (const s of ['$5 的东', '$HOME is the', '$5，再', '$x\n', '$ ', 'US$5', '$`a']) assert.equal(open(s), false, s)
})
test('scan: finished ones do not', () => {
  same(mathAt('$x$', 0, true), { end: 3, tex: 'x', block: false })
})
test('scan: a line of its own', () => {
  part(blockAt('$$\nx\n=1\n$$\n后面', 0), { end: 11, tex: 'x\n=1', mark: '' })
  part(blockAt('  \\[x\\]。\n', 0), { mark: '。' })
})
test('scan: not with words after it', () => {
  assert.equal(blockAt('$$x$$ 是', 0), null)
  assert.equal(blockAt('    $$x$$', 0), null)
})
test('scan: punctuation after it', () => {
  assert.equal(markAfter('$x$，然后', 3), '，')
  assert.equal(markAfter('$x$）。然后', 3), '）。')
  assert.equal(markAfter('$x$ ，', 3), '')
})
test('scan: escaped signs are skipped', () => {
  assert.equal(nextMath('a\\$b $'), 5)
  assert.equal(nextMath('a\\\\(b'), -1)
  assert.equal(nextMath('没有'), -1)
})

test('cut: formulas come out, marks stay', () => {
  const back = (s: string, w = false) => { const c = cut(s, w); return [c.markdown.replace(MARK, (_, k) => `<${c.items[k.charCodeAt(0) - 0xe800]!.tex}>`), c.held] }
  same(back('Take $x_1$, *then* \\(a*b*c\\).'), ['Take <x_1>, *then* <a*b*c>.', false])
  same(back('a\n\n$$\nx=1\n$$.\n\nb'), ['a\n\n<x=1>\n\nb', false])
  assert.equal(cut('$$x$$.\n').items[0]!.mark, '.')
  same(back('- one:\n\n  $$a^2$$\n- two'), ['- one:\n\n  <a^2>\n- two', false])
  same(back('> $$\n> x\n> =1\n> $$'), ['> <x\n=1>', false])
  same(back('| $|x|$ | $a$ |'), ['| <|x|> | <a> |', false])
  same(back('It costs $5, not $10.'), ['It costs $5, not $10.', false])
})
test('cut: code stays as it is', () => {
  for (const s of ['`$x$` and `` a`$y$ ``', '```sh\necho $a$ \\(b\\)\n```\n', '~~~\n$x$\n', '- a\n  ```\n  $x$\n  ```', '    \\$x$ 5']) assert.equal(cut(s).items.length, s.startsWith('    ') ? 0 : 0, s)
  const c = cut('```\n$a$\n```\nthen $b$')
  same(c.items.map((x) => x.tex), ['b'])
  same(cut('an odd ` and $x$').items.map((x) => x.tex), ['x'])
})
test('cut: half a formula waits, everything before it is there', () => {
  const all = 'Let $x^2$ be, and\n\n$$\ny = \\frac{1}{2}\n$$\n\nso `$z` it costs $5 here.'
  let was = 0
  for (let i = 1; i <= all.length; i++) {
    const c = cut(all.slice(0, i), true)
    assert.ok(!/\\frac|\^2/.test(c.markdown), all.slice(0, i))
    assert.ok(c.items.length >= was, all.slice(0, i))
    was = c.items.length
  }
  assert.equal(cut(all).items.length, 2)
  assert.equal(cut('that is $5', false).markdown, 'that is $5')
})
test('typesetting: marks, limits, nothing but the one extra command', async () => {
  Object.assign(globalThis, { CSSStyleSheet: class { replaceSync() {} }, document: { adoptedStyleSheets: [], fonts: { add() {} } }, FontFace: class { async load() {} } })
  assert.equal(tex('x'), null)
  await loadMath()
  assert.match(tex('\\v{a}{x}^2')!, /data-s="a"/)
  assert.ok(!tex('\\href{javascript:alert(1)}{x}')!.includes('href='))
  assert.ok(!tex('\\includegraphics{https://x.test/a.png}')!.includes('<img'))
  assert.equal(tex('\\frac{1}{'), null)
  assert.equal(tex('{'.repeat(60) + 'x' + '}'.repeat(60)), null)
  assert.equal(tex('\\def\\a{\\a\\a}\\a'), null)
  assert.equal(tex('x'.repeat(5000)), null)
  assert.equal(plainTex('\\v{a}{x}+\\v{b}{\\frac{\\v{c}{y}}{2}}'), 'x+\\frac{y}{2}')
  assert.match(mathml('\\v{a}{x}^2')!, /^<math [^]*<\/math>$/)
  assert.ok(!mathml('x')!.includes('annotation'))
  same(facesIn(tex('\\mathbb{R}\\mathcal{L}x')!).sort(), ['AMS-Regular', 'Caligraphic-Regular'])
  same(facesIn(tex('x^2+1')!), [])
})
test('words: both languages say the same things', () => {
  same(Object.keys(zh), Object.keys(en))
  assert.equal(wordsFor('zh-TW').find, zh.find)
  assert.equal(wordsFor('fr', { find: 'Calculer' }).find, 'Calculer')
  assert.equal(wordsFor('fr').play, 'Play')
})
