// npm ci && node build.mjs            → packages/light/dist, packages/ui/dist (index.js, worker.js, frame.html, prompt.js)
import { build, transform } from 'esbuild'
import { execFileSync } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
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
]
const used = new Set()
for (const o of out) {
  const { metafile } = await build({ ...common, ...o, metafile: true })
  if (o.outfile.startsWith('packages/ui')) for (const f of Object.keys(metafile.inputs)) { const m = /node_modules\/((?:@[^/]+\/)?[^/]+)\//.exec(f); if (m) used.add(m[1]) }
  const b = readFileSync(join(HERE, o.outfile))
  console.log(o.outfile, b.length, 'gzip', gzipSync(b).length)
}
// Types
const tsc = join(HERE, 'node_modules/typescript/bin/tsc')
for (const p of ['light', 'ui']) execFileSync(process.execPath, [tsc, '-p', join(HERE, 'packages', p)], { stdio: 'inherit' })
// Licences of everything that ended up in the files of packages/ui
used.add('lucide-preact')
const notices = [...used].sort().map((n) => {
  const dir = join(HERE, 'node_modules', n), p = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8')), f = readdirSync(dir).find((x) => /^licen[cs]e/i.test(x))
  if (!f) throw new Error('no licence text: ' + n)
  return `${n} ${p.version} · ${p.license}\n\n${readFileSync(join(dir, f), 'utf8').trim()}\n`
})
writeFileSync(join(HERE, 'packages/ui/dist/THIRD_PARTY_NOTICES.txt'), notices.join('\n' + '-'.repeat(80) + '\n\n'))
console.log('licences of', [...used].sort().join(', '))
const { frameHTML } = await import(pathToFileURL(join(HERE, 'packages/ui/src/frame-html.mjs')))
writeFileSync(join(HERE, 'packages/ui/dist/frame.html'), frameHTML('tideglow'))
console.log('components', Object.keys(kit).length)
