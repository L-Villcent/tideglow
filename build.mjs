// npm ci && node build.mjs            → dist in packages/light, packages/ui (index.js, worker.js, frame.html, prompt.js), packages/map and packages/math
import { build, transform } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath, pathToFileURL } from 'node:url'
import { gzipSync } from 'node:zlib'

const HERE = dirname(fileURLToPath(import.meta.url)), UI = join(HERE, 'packages/ui')
const text = (p) => readFileSync(join(UI, p), 'utf8').replace(/\r\n/g, '\n')

// Every file in kit/components is the body of one component function; two charts share _chart.jsx.
const kit = {}
for (const f of readdirSync(join(UI, 'kit/components')).filter((f) => /^[A-Z].*\.jsx$/.test(f)).sort()) kit[f.slice(0, -4)] = text(`kit/components/${f}`)
for (const [n, bar] of [['BarChart', true], ['LineChart', false]]) kit[n] = `const BAR = ${bar}\n` + text('kit/components/_chart.jsx')
const SHELL = ['Card', 'Tab', 'Tabs', 'Form', 'Option', 'More', 'Note', 'Grid', 'Window']
const kitSource = `;(function(){\n${Object.entries(kit).map(([n, c]) => `function ${n}(props){\n${c}\n}`).join('\n')}\nObject.assign(globalThis,{${Object.keys(kit)}})\n})();`

const icons = {
  name: 'icons',
  setup(b) {
    b.onResolve({ filter: /^tideglow-icons$/ }, () => ({ path: 'tideglow-icons', namespace: 'icons' }))
    b.onLoad({ filter: /.*/, namespace: 'icons' }, () => {
      const dir = join(HERE, 'node_modules/lucide-preact/dist/esm'), all = {}, alias = {}
      const kebab = (s) => s.replace(/([a-z0-9])([A-Z])/g, '$1-$2').replace(/([A-Z])([A-Z][a-z])/g, '$1-$2').toLowerCase()
      for (const f of readdirSync(join(dir, 'icons'))) {
        if (!/\.m?js$/.test(f)) continue
        const node = /createLucideIcon\("[^"]+", (\[[\s\S]*?\n?\])\);/.exec(readFileSync(join(dir, 'icons', f), 'utf8'))
        if (node) all[f.replace(/\.m?js$/, '')] = Function('return ' + node[1])().map(([t, { key, ...a }]) => (t === 'path' && Object.keys(a).length === 1 ? a.d : [t, a]))
      }
      const main = readFileSync(join(dir, ['lucide-preact.js', 'lucide-preact.mjs'].find((f) => existsSync(join(dir, f)))), 'utf8')
      for (const [, names, id] of main.matchAll(/export \{([^}]*)\} from '\.\/icons\/([\w-]+)\.m?js'/g))
        for (const [, n] of names.matchAll(/default as (\w+)/g)) {
          const k = kebab(n)
          if (all[id] && !all[k] && !/^lucide-/.test(k)) alias[k] = id
        }
      for (const [k, to] of text('kit/icon-alias.txt').split(/\s+/).filter(Boolean).map((x) => x.split('='))) if (all[to] && !all[k]) alias[k] = to
      return { contents: `export const icons = ${JSON.stringify(JSON.stringify(all))}\nexport const alias = ${JSON.stringify(JSON.stringify(alias))}`, loader: 'js' }
    })
  },
}

const squeeze = { loader: 'jsx', target: 'es2020', minifySyntax: true, minifyWhitespace: true, charset: 'utf8' }
const guest = (await transform(['engine/components/controls.jsx', 'engine/components/graphics.jsx', 'engine/runtime/realm.js', 'kit/guest-extra.js'].map(text).join('\n'), squeeze)).code
const kitCode = (await transform(kitSource, squeeze)).code
const css = (await transform(['engine/components/base.css', 'engine/components/controls.css', 'kit/base.css', 'kit/parts.css', 'kit/more.css'].map(text).join('\n'), { loader: 'css', minify: true })).code

const cssText = { name: 'css', setup: (b) => b.onLoad({ filter: /(packages.(map|math).src|katex.dist).*\.css$/ }, async ({ path }) => ({ contents: (await transform(readFileSync(path, 'utf8').replace(/@font-face\s*\{[^}]*\}/g, (f) => (path.includes('katex') ? '' : f)), { loader: 'css', minify: true })).code, loader: 'text' })) }

mkdirSync(join(HERE, 'dist'), { recursive: true })
const plain = process.argv.includes('--plain')
export const common = { absWorkingDir: HERE, bundle: true, target: 'es2022', format: 'esm', minify: !plain, legalComments: 'none', charset: 'utf8', plugins: [icons], logLevel: 'warning' }
export const define = { __GUEST__: JSON.stringify(guest), __KIT__: JSON.stringify(kitCode), __GROW__: JSON.stringify(Object.keys(kit)), __SHELL__: JSON.stringify(SHELL), __FRAME_CSS__: JSON.stringify(css) }
const out = [
  { entryPoints: ['packages/ui/kit/worker.ts'], outfile: 'packages/ui/dist/worker.js', format: 'iife', external: ['fs'], define },
  { entryPoints: ['packages/ui/src/index.ts'], outfile: 'packages/ui/dist/index.js', define },
  { entryPoints: ['packages/ui/src/prompt.ts'], outfile: 'packages/ui/dist/prompt.js', loader: { '.md': 'text' } },
  { entryPoints: ['packages/ui/src/find.ts'], outfile: 'packages/ui/dist/pictures.js' },
  { entryPoints: ['packages/light/src/index.ts'], outfile: 'packages/light/dist/index.js' },
  // MapLibre is a file of its own, loaded with the first map
  { entryPoints: { index: 'packages/map/src/index.ts' }, outdir: 'packages/map/dist', splitting: true, chunkNames: 'maplibre-[hash]', loader: { '.css': 'text' }, plugins: [cssText] },
  { entryPoints: ['node_modules/maplibre-gl/dist/maplibre-gl-worker.mjs'], outfile: 'packages/map/dist/worker.js', format: 'iife' },
  // KaTeX, and each of its fonts, are files of their own: loaded with the first formula, and with the first that needs that font
  { entryPoints: { index: 'packages/math/src/index.ts' }, outdir: 'packages/math/dist', splitting: true, chunkNames: '[name]-[hash]', loader: { '.css': 'text', '.woff2': 'binary' }, plugins: [cssText] },
  { entryPoints: { server: 'packages/map/server/index.ts', node: 'packages/map/server/node.ts' }, outdir: 'packages/map/dist', external: ['node:*'] },
]
for (const p of ['map', 'math']) rmSync(join(HERE, 'packages', p, 'dist'), { recursive: true, force: true })
const used = { ui: new Set(['lucide-preact']), map: new Set(), math: new Set() }
for (const o of out) {
  const { metafile } = await build({ ...common, ...o, metafile: true })
  const mine = used[/^packages\/(\w+)/.exec(o.outfile ?? o.outdir)[1]]
  if (mine) for (const f of Object.keys(metafile.inputs)) { const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f); if (m) mine.add(m[1]) }
  for (const f of Object.keys(metafile.outputs)) { const b = readFileSync(join(HERE, f)); console.log(f, b.length, 'gzip', gzipSync(b).length) }
}
// Types
const tsc = join(HERE, 'node_modules/typescript/bin/tsc')
for (const p of ['light', 'ui', 'map', 'math']) execFileSync(process.execPath, [tsc, '-p', join(HERE, 'packages', p)], { stdio: 'inherit' })
// Projects that follow the rules of Node to the letter want the whole name of a file in there: './card' → './card.js'
const typed = (d) => { for (const f of readdirSync(d, { withFileTypes: true })) {
  const at = join(d, f.name)
  if (f.isDirectory()) typed(at)
  else if (f.name.endsWith('.d.ts')) writeFileSync(at, readFileSync(at, 'utf8').replace(/(\bfrom |\bimport\()(['"])(\.[^'"]*)\2/g, (_, a, q, to) => a + q + (existsSync(join(d, to + '.d.ts')) ? to + '.js' : existsSync(join(d, to, 'index.d.ts')) ? to + '/index.js' : to) + q))
} }
// @tideglow/light is optional. Its types are in @tideglow/ui anyway, so they are taken from there: a project without it can be checked as well
for (const f of readdirSync(join(UI, 'dist/types/ui/src'))) if (f.endsWith('.d.ts')) { const at = join(UI, 'dist/types/ui/src', f); writeFileSync(at, readFileSync(at, 'utf8').replaceAll("from '@tideglow/light'", "from '../../light/src/index'")) }
for (const p of ['light', 'ui', 'map', 'math']) typed(join(HERE, 'packages', p, 'dist'))
// Licences of everything that ended up in the files of a package. This one has its licence only in its source
const MIT = (who) => `The MIT License\n\nCopyright (c) ${who}\n\n` + readFileSync(join(HERE, 'LICENSE'), 'utf8').replace(/\r\n/g, '\n').replace(/^[\s\S]*?\n(?=Permission)/, '')
const NO_FILE = { 'qrcode-generator': MIT('2009 Kazuhiko Arase') }
for (const [p, names] of Object.entries(used)) {
  const notices = [...names].sort().map((n) => {
    const dir = join(HERE, 'node_modules', n), j = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), f = readdirSync(dir).find((x) => /^licen[cs]e/i.test(x))
    const text = f ? readFileSync(join(dir, f), 'utf8') : NO_FILE[n]
    if (!text) throw new Error('no licence text: ' + n)
    return `${n} ${j.version} · ${j.license}\n\n${text.trim()}\n`
  })
  writeFileSync(join(HERE, `packages/${p}/dist/THIRD_PARTY_NOTICES.txt`), notices.join('\n' + '-'.repeat(80) + '\n\n'))
  console.log(p, 'licences of', [...names].sort().join(', '))
}
const { frameHTML } = await import(pathToFileURL(join(HERE, 'packages/ui/src/frame-html.mjs')))
writeFileSync(join(HERE, 'packages/ui/dist/frame.html'), frameHTML('tideglow'))
console.log('components', Object.keys(kit).length)
