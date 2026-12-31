// node packages/math/test.mjs: what can be checked without a browser
import { spawnSync } from 'node:child_process'
import { mkdtempSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const at = dirname(fileURLToPath(import.meta.url))
const out = mkdtempSync(join(tmpdir(), 'tideglow-'))
await build({ entryPoints: [join(at, 'src/math.test.ts')], outdir: out, entryNames: '[name]', outExtension: { '.js': '.mjs' }, bundle: true, platform: 'node', format: 'esm', loader: { '.css': 'text', '.woff2': 'binary' }, logLevel: 'error' })
const r = spawnSync(process.execPath, ['--test', join(out, 'math.test.mjs')], { stdio: 'inherit' })
rmSync(out, { recursive: true, force: true })
process.exit(r.status ?? 1)
