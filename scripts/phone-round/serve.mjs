// Static server for the built app (`nuxt generate`): every address that is no file gets the SPA shell.
// node serve.mjs <dir> <port>. Plain HTTP; the tunnel adds the HTTPS.
import { createServer } from 'node:http'
import { readFile, stat } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'

const [dir, port] = [process.argv[2], Number(process.argv[3])]
const types = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css',
  '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.ico': 'image/x-icon', '.woff2': 'font/woff2', '.map': 'application/json',
  '.txt': 'text/plain',
}

async function file(path) {
  try {
    return (await stat(path)).isFile() ? path : null
  } catch {
    return null
  }
}

createServer(async (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname)
  const safe = normalize(pathname).replace(/^(\.\.[/\\])+/, '')
  const path = (await file(join(dir, safe))) ?? (await file(join(dir, safe, 'index.html'))) ?? join(dir, '200.html')
  const ext = extname(path)
  const headers = { 'content-type': types[ext] ?? 'application/octet-stream' }
  // The service worker and the shell must never be stale: the tunnel URL changes every round.
  if (/\/sw\.js$|\.html$|manifest/.test(path)) headers['cache-control'] = 'no-cache'
  try {
    res.writeHead(200, headers).end(await readFile(path))
  } catch {
    res.writeHead(404).end('not found')
  }
}).listen(port, '127.0.0.1', () => console.log(`serving ${dir} on ${port}`))
