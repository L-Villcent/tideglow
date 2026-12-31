// Real photos: one setting for all sessions. It lives in the profile of DSH, because the host tells the model about it
import { useSyncExternalStore } from 'react'

let form = null
const heard = new Set()
const tell = () => {
  for (const f of heard) f()
}
export function registerPhotos(ctx) {
  ctx.inject(['configForms'], (ctx) => ctx.effect(() => {
    form = ctx.configForms.get('dsh-tideglow')
    const off = form.subscribe(tell)
    tell()
    return () => (off(), (form = null), tell())
  }, 'tideglow: photos'))
}
const read = () => form?.getSnapshot()
const listen = (f) => (heard.add(f), () => heard.delete(f))
export const usePhotos = () => useSyncExternalStore(listen, () => read()?.value?.pictures === true)
/** Can it be changed here and now? */
export const usePhotosReady = () => useSyncExternalStore(listen, () => read()?.status === 'ready' && read().writable !== false)
export const setPhotos = async (on) => (await form?.set('pictures', on)) === true
