// Dependency-free local server for the prebuilt game. Serve only the
// packaged index and its assets. No access to source or parent directories.
import { createServer } from 'node:http'
import { readFileSync, readdirSync } from 'node:fs'
const root = new URL('./dist/', import.meta.url)
const files = new Map()
files.set('/', ['text/html', readFileSync(new URL('index.html',root))])
files.set('/index.html', files.get('/'))
for (const name of readdirSync(new URL('assets/',root))) {
  const type = name.endsWith('.js') ? 'text/javascript' : name.endsWith('.css') ? 'text/css' : null
  if (type) files.set('/assets/'+name,[type,readFileSync(new URL('assets/'+name,root))])
}
const server = createServer((req,res) => {
  const file = files.get(req.url.split('?')[0])
  if (!file) { res.writeHead(404).end(); return }
  res.writeHead(200, { 'Content-Type':file[0]+'; charset=utf-8', 'Cache-Control':'no-store' })
  res.end(file[1])
})
server.listen(0,'127.0.0.1',()=>{
  console.log('Open http://127.0.0.1:'+server.address().port+'/')
  console.log('Press Ctrl+C to stop.')
})
