// Five files and one address for the chat. No bundler: the browser loads the packages as they are.
import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { chat } from '../shared/chat.mjs'

const FILES = {
  '/': [new URL('index.html', import.meta.url), 'text/html'],
  '/main.js': [new URL('main.js', import.meta.url), 'text/javascript'],
  '/style.css': [new URL('../shared/style.css', import.meta.url), 'text/css'],
  '/tideglow/light.js': [new URL(import.meta.resolve('@tideglow/light')), 'text/javascript'],
  '/tideglow/ui.js': [new URL(import.meta.resolve('@tideglow/ui')), 'text/javascript'],
  '/tideglow/pictures.js': [new URL(import.meta.resolve('@tideglow/ui/pictures')), 'text/javascript'],
  // The engine. ui.js looks for it next to itself
  '/tideglow/worker.js': [new URL(import.meta.resolve('@tideglow/ui/worker.js')), 'text/javascript'],
}

const port = Number(process.env.PORT ?? 3000)
createServer(async (req, res) => {
  const { pathname } = new URL(req.url, 'http://localhost')
  if (pathname === '/api/chat' && req.method === 'POST') return chat(req, res)
  if (!Object.hasOwn(FILES, pathname)) return res.writeHead(404).end()
  const [file, type] = FILES[pathname]
  res.writeHead(200, { 'content-type': `${type}; charset=utf-8` }).end(await readFile(file))
}).listen(port, '127.0.0.1', () => console.log(`http://localhost:${port}`))
