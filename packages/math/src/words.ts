// Every word the formula cards say by themselves. {x} is filled in.
export const en = {
  comma: ', ',
  /** On and above a derivation */
  play: 'Play',
  playAll: 'Play the derivation',
  stop: 'Stop',
  stopAll: 'Stop playing',
  /** How a formula is written: with letters or with numbers */
  ways: 'How the formula is written',
  letters: 'Letters',
  numbers: 'Numbers',
  /** Next to a quantity: work it out from the others */
  find: 'Find',
  findOne: 'Find: {name}',
  wanted: 'What to find',
  none: 'No solution',
  result: 'Result',
  // the menu of a formula
  menu: 'This formula',
  copyTex: 'Copy LaTeX',
  copyWord: 'Copy as Word formula',
  copied: 'Copied',
  notCopied: 'Could not copy',
  bad: 'This formula could not be typeset. This is its source',
}
export type Words = typeof en
export const zh: Words = {
  comma: '，',
  play: '播放',
  playAll: '播放推导',
  stop: '停止',
  stopAll: '停止播放',
  ways: '公式的写法',
  letters: '符号',
  numbers: '代入数字',
  find: '求',
  findOne: '求{name}',
  wanted: '要求的量',
  none: '无解',
  result: '结果',
  menu: '此公式',
  copyTex: '复制 LaTeX',
  copyWord: '复制为 Word 公式',
  copied: '已复制',
  notCopied: '无法复制',
  bad: '无法排版此公式，已显示源码',
}
export const wordsFor = (locale: string, own?: Partial<Words>): Words => ({ ...(/^zh/i.test(locale) ? zh : en), ...own })
export type Say = Words
