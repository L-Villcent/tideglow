import { build } from 'esbuild'
import { cp, mkdir, readFile } from 'node:fs/promises'
import { fileURLToPath } from 'node:url'
process.chdir(fileURLToPath(new URL('.', import.meta.url)))
const raw = { name: 'raw', setup: (b) => b.onLoad({ filter: /.*/, namespace: 'file' }, async (a) => (a.suffix === '?raw' ? { contents: await readFile(a.path, 'utf8'), loader: 'text' } : null)) }
await build({
  entryPoints: ['src/client.jsx'], outfile: 'bundle/client.js', bundle: true, minify: true, format: 'cjs', platform: 'browser', target: 'chrome120', charset: 'utf8',
  external: ['react', 'react-dom'], define: { 'import.meta.url': 'document.baseURI' }, plugins: [raw], legalComments: 'inline',
  banner: { js: "window.__ModuleLoader__.load({id:'dsh-tideglow',factory(require){const module={exports:{}};" }, footer: { js: 'return module.exports.default;}});' },
})
await build({ entryPoints: ['src/host.js'], outfile: 'bundle/index.js', bundle: true, format: 'esm', platform: 'node', target: 'node22', external: ['@deepseek-ai/*'], charset: 'utf8', legalComments: 'inline' })
for (const f of ['@tideglow/ui/LICENSE', '@tideglow/ui/NOTICE', '@tideglow/ui/dist/THIRD_PARTY_NOTICES.txt', '@tideglow/light/LICENSE', 'zod/LICENSE']) {
  const to = 'bundle/licenses/' + f.replace('@tideglow/', '').replace('/dist', '')
  await mkdir(to.slice(0, to.lastIndexOf('/')), { recursive: true })
  await cp('node_modules/' + f, to)
}
