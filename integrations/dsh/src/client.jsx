import { registerAnswers } from './answer.jsx'
import { registerComposer } from './composer.jsx'
import { each } from './glow.js'
import { registerPhotos } from './photos.js'
import { registerSettings } from './settings.jsx'
import { registerShortcut } from './shortcut.js'
import { listen, zh } from './words.js'
import css from './style.css?raw'

function apply(ctx) {
  listen(ctx.locale)
  ctx.effect(() => {
    const style = document.createElement('style')
    style.dataset.tideglow = ''
    style.textContent = css
    document.head.append(style)
    const off = ctx.locale.subscribe(() => each((g) => g.ui.set({ locale: zh() ? 'zh' : 'en' })))
    return () => (off(), style.remove())
  }, 'tideglow')
  registerAnswers(ctx)
  registerComposer(ctx)
  registerShortcut(ctx)
  registerPhotos(ctx)
  registerSettings(ctx)
}
export default { inject: ['slots', 'locale', 'remote', 'remote:commands', 'uiSession:sessionStatus'], apply }
