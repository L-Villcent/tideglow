let locale = null
export const listen = (service) => void (locale = service)
export const zh = () => /^zh/i.test(locale?.getLocale().active ?? 'zh')
export const t = (cn, en) => (zh() ? cn : en)
