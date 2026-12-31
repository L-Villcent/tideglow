// KaTeX and its style sheet, without the addresses of its fonts (build.mjs takes them out, fonts.ts brings the fonts). A file of its own, loaded with
// the first formula
import katex from 'katex'
import css from 'katex/dist/katex.min.css'

export { katex, css }
