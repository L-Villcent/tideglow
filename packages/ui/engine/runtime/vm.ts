import { newQuickJSWASMModuleFromVariant, type QuickJSContext } from 'quickjs-emscripten-core'
import variantImport from '@jitl/quickjs-singlefile-cjs-release-sync'
import { limits } from '../core/parse.js'
import type { Choices, Command, RuntimeOptions, Update, View } from '../core/types.js'
import { check, compile, partial, whole } from './compile.js'
declare const __GUEST__: string
declare const __KIT__: string
/** Time limit for one block, so a slow one does not take its neighbours down */
const DRAW_MS = 1200
const variant =
  'default' in variantImport ? (variantImport.default as typeof variantImport) : variantImport
let loaded: ReturnType<typeof newQuickJSWASMModuleFromVariant> | undefined
const failure = (e: unknown) => String(e instanceof Error ? e.message : e).slice(0, 220)

export async function createVM(options: RuntimeOptions = {}) {
  const engine = await (loaded ??= newQuickJSWASMModuleFromVariant(variant))
  const vm: QuickJSContext = engine.newContext()
  let deadline = 0,
    closed = false
  /** Per block: the source that runs now, the text it came from, how far into it we have drawn */
  const sources = new Map<string, string>()
  const codes = new Map<string, string>()
  const reached = new Map<string, number>()
  const pending = new Set<string>()
  vm.runtime.setMemoryLimit(32 * 1024 * 1024)
  vm.runtime.setMaxStackSize(512 * 1024)
  vm.runtime.setInterruptHandler(() => Date.now() > deadline)
  function run(code: string) {
    const result = vm.unwrapResult(vm.evalCode(code, 'openblocks.js'))
    try {
      return vm.typeof(result) === 'string' ? vm.getString(result) : ''
    } finally {
      result.dispose()
    }
  }
  function dispose() {
    if (!closed) {
      closed = true
      vm.dispose()
    }
  }
  try {
    deadline = Date.now() + 1000
    run(__GUEST__ + '\nconst ob=boot(' + JSON.stringify(options) + ',' + JSON.stringify(limits) + ');' + __KIT__)
    const custom = Object.entries(options.components || {})
    if (custom.length > 32) throw Error('Too many custom components')
    for (const [name, code] of custom) {
      if (!/^[A-Z][A-Za-z0-9]{0,48}$/.test(name) || code.length > 12000)
        throw Error('Invalid component')
      const label = JSON.stringify(name)
      run(
        'if(' +
          label +
          ' in globalThis)throw Error("Component name taken");globalThis[' +
          label +
          ']=(function(){\n' +
          compile('function ' + name + '(props){\n' + code + '\n}') +
          '\nreturn ' +
          name +
          ';})();void 0',
      )
    }
  } catch (err) {
    dispose()
    throw err
  }
  /** Draw one block under its own time limit. If the new code fails, the last version that worked stays. */
  function draw(id: string): View | null {
    const key = JSON.stringify(id)
    const attempt = (): View => {
      deadline = Date.now() + DRAW_MS
      const raw = run('ob.draw(' + key + ')')
      if (raw.length > 2400000) throw Error('View payload exceeded budget')
      return JSON.parse(raw) as View
    }
    let why: string
    try {
      return attempt()
    } catch (e) {
      why = failure(e)
    }
    // An interrupted run never reaches its own cleanup, so the guest is told explicitly.
    deadline = Date.now() + DRAW_MS
    const back = run('ob.revert(' + key + ')') === 'yes'
    if (pending.has(id)) {
      if (back) attemptQuietly(attempt)
      return null
    }
    if (back)
      try {
        return { ...attempt(), partly: why }
      } catch {}
    return { id, error: why }
  }
  function attemptQuietly(f: () => View) {
    try {
      f()
    } catch {}
  }
  function forget(id: string) {
    run('ob.drop(' + JSON.stringify(id) + ')')
    for (const m of [sources, codes, reached]) m.delete(id)
    pending.delete(id)
  }
  function update(msg: Command): Update {
    if (closed) throw Error('Disposed')
    deadline = Date.now() + 500
    const extra: View[] = []
    if (msg.type === 'input') {
      run('ob.dispatch(' + JSON.stringify(msg.event) + ');void 0')
    } else {
      const active = new Set(msg.blocks.map((b) => b.id))
      for (const id of [...codes.keys()]) if (!active.has(id)) forget(id)
      for (const b of msg.blocks.slice(0, limits.blocks)) {
        if (!/^b\d{1,3}$/.test(b.id)) throw Error('Invalid block key')
        deadline = Date.now() + DRAW_MS
        // Not a continuation of what was there before: start counting from zero again.
        if (!b.code.startsWith(codes.get(b.id) ?? '')) reached.delete(b.id)
        codes.set(b.id, b.code)
        if (b.pending) pending.add(b.id)
        else pending.delete(b.id)
        try {
          if (b.error) throw Error(b.error)
          check(b.code)
          const piece = b.pending ? partial(b.code) : whole(b.code.trimEnd())
          if (!piece || piece.source === sources.get(b.id)) continue
          if (b.pending && piece.at <= (reached.get(b.id) ?? -1)) continue
          run('ob.set(' + JSON.stringify(b.id) + ',(function(){\n' + compile(piece.source) + '\nreturn Answer;})());void 0')
          sources.set(b.id, piece.source)
          reached.set(b.id, piece.at)
        } catch (e) {
          if (b.pending) continue
          // The finished text does not run, but an earlier part of it did: leave that on screen, still usable.
          if (sources.has(b.id)) extra.push({ id: b.id, partly: failure(e) })
          else {
            forget(b.id)
            extra.push({ id: b.id, error: failure(e) })
          }
        }
      }
    }
    deadline = Date.now() + 500
    const views: View[] = []
    for (const id of JSON.parse(run('ob.changed()')) as unknown[]) {
      if (typeof id !== 'string' || !/^b\d{1,3}$/.test(id) || views.length >= limits.blocks) throw Error('Invalid view update')
      const v = draw(id)
      if (v) views.push({ ...v, id })
    }
    deadline = Date.now() + 500
    // The guest can replace its own built-ins. Enforce the outward contract again here.
    const raw = JSON.parse(run('ob.choices()')) as Choices
    const choices = Object.fromEntries(
      Object.entries(raw)
        .filter(([k, v]) => k.length <= 80 && !['__proto__', 'prototype', 'constructor'].includes(k) && (typeof v === 'boolean' || Number.isFinite(v)))
        .slice(0, 128),
    )
    return { views: [...views, ...extra], choices }
  }
  return { update, dispose }
}
