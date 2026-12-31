// node packages/map/test.mjs: the tests of the page half and of the server half, without network
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const at = dirname(fileURLToPath(import.meta.url))
const out = mkdtempSync(join(tmpdir(), 'tideglow-'))
await build({ entryPoints: [join(at, 'src/map.test.ts'), join(at, 'server/server.test.ts')], outdir: out, entryNames: '[name]', outExtension: { '.js': '.mjs' }, bundle: true, platform: 'node', format: 'esm', external: ['maplibre-gl'], loader: { '.css': 'text' }, logLevel: 'error' })
const r = spawnSync(process.execPath, ['--test', join(out, 'map.test.mjs'), join(out, 'server.test.mjs')], { stdio: 'inherit' })
rmSync(out, { recursive: true, force: true })
process.exit(r.status ?? 1)
