import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { spawn } from 'node:child_process'
const root = new URL('./dist/', import.meta.url)
const mime = {
  html: 'text/html;charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  woff: 'font/woff',
  woff2: 'font/woff2',
  wasm: 'application/wasm',
}
let port = Number(process.env.PORT || 4173)
createServer(async (req, res) => {
  try {
    const file = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html'
    if (!/^(index\.html|assets\/[a-zA-Z0-9_.-]+)$/.test(file)) throw Error()
    const body = await readFile(new URL(file, root))
    res.writeHead(200, {
      'Content-Type': mime[file.split('.').pop()] || 'application/octet-stream',
      'X-Content-Type-Options': 'nosniff',
    })
    res.end(body)
  } catch {
    res.writeHead(404)
    res.end('File not found')
  }
})
  .on('error', function (error) {
    if (error.code === 'EADDRINUSE' && port < 4183) this.listen(++port, '127.0.0.1')
    else throw error
  })
  .on('listening', () => {
    const url = 'http://127.0.0.1:' + port + '/'
    console.log(
      'Skylance running at ' + url + '\nKeep this window open while playing. Press Ctrl+C to stop.',
    )
    if (process.argv.includes('--open') && process.platform === 'win32')
      spawn('explorer.exe', [url], { windowsHide: true }).on('error', () =>
        console.log('Open ' + url + ' in your browser.'),
      )
  })
  .listen(port, '127.0.0.1')
