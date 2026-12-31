// The page in the settings of DSH: a light for each page, photos, the key
import React, { useId, useState } from 'react'
import { setPhotos, usePhotos, usePhotosReady } from './photos.js'
import { LOOKS, setLooks, useLooks } from './prefs.js'
import { useKey } from './shortcut.js'
import { t } from './words.js'

const NAMES = { off: () => t('关闭', 'Off'), inner: () => t('框内', 'Inside'), glow: () => t('外发光', 'Glow'), edge: () => t('描边', 'Edge') }

export function registerSettings(ctx) {
  const add = (name, options, C) => ctx.slots.inject(name, () => ctx.slots.register({ name, id: 'tideglow', order: 28, label: () => 'Tideglow', ...options }, C))
  add('settings.section', {}, Page)
  add('settings.section.icon', {}, ({ size = 16 }) => <Wave size={size} />)
}

export const Wave = ({ size }) => (
  <svg viewBox="0 0 24 24" width={size} height={size} fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" aria-hidden="true"><path d="M3 9c3 0 3-3 6-3s3 3 6 3 3-3 6-3M3 14c3 0 3-3 6-3s3 3 6 3 3-3 6-3M3 19c3 0 3-3 6-3s3 3 6 3 3-3 6-3" /></svg>
)

function Page() {
  const looks = useLooks()
  const photos = usePhotos()
  const ready = usePhotosReady()
  const key = useKey()
  const [error, setError] = useState('')
  async function flip() {
    setError('')
    if (!(await setPhotos(!photos).catch(() => false))) setError(t('没能保存，请再试一次。', 'Not saved. Please try again.'))
  }
  return (
    <div className="tg-page">
      <h2>Tideglow</h2>
      <section>
        <h3>{t('输入框的光', 'Light of the message box')}</h3>
        <div className="tg-card">
          <Looks title={t('新对话页面', 'New conversation')} note={t('还没有消息时', 'Before the first message')} value={looks.start} set={(start) => setLooks({ start })} start />
          <Looks title={t('对话页面', 'Conversation')} note={t('选「关闭」时，回答也不从光里出来', 'When off, answers do not come out of light either')} value={looks.chat} set={(chat) => setLooks({ chat })} />
        </div>
      </section>
      <section>
        <h3>{t('回答', 'Answers')}</h3>
        <div className="tg-card">
          <div className="tg-row">
            <div>{t('真实照片', 'Real photos')}<small>{t('照片的名称会发给维基百科。对所有对话生效，从下一条消息起', 'Names of photos are sent to Wikipedia. For all conversations, from the next message on')}</small></div>
            <button type="button" role="switch" className="tg-switch" aria-checked={photos} aria-label={t('真实照片', 'Real photos')} disabled={!ready} onClick={flip}><i aria-hidden="true" /></button>
          </div>
          {error && <p role="alert">{error}</p>}
        </div>
      </section>
      <p className="tg-hint">{t(`Tideglow 按对话开关：点输入框右侧的波浪按钮${key ? `，或按 ${key}` : ''}。关掉后，这个对话只用文字回答，光也熄灭。`,
        `Tideglow is switched for each conversation: press the wave button next to the message box${key ? `, or ${key}` : ''}. When off, that conversation is answered in plain text and the light is out.`)}</p>
    </div>
  )
}

function Looks({ title, note, value, set, start }) {
  const id = useId()
  return (
    <div className="tg-choice">
      <div id={id}>{title}<small>{note}</small></div>
      <div className="tg-looks" role="radiogroup" aria-labelledby={id}>
        {LOOKS.map((k) => (
          <label key={k}>
            <input type="radio" name={id} checked={value === k} onChange={() => set(k)} />
            <span className="tg-mini" data-look={k} data-start={start || undefined} aria-hidden="true"><b /></span>
            {NAMES[k]()}
          </label>
        ))}
      </div>
    </div>
  )
}
