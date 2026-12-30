import { build } from 'esbuild'
import { readFileSync, writeFileSync, mkdirSync, cpSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')

// Stub optional WASM packages & binary font imports so the single-file IIFE bundle
// has ZERO external fetches, ZERO module imports, and runs directly over file://
const fileSafePlugin = {
  name: 'file-safe-standalone',
  setup(b) {
    b.onLoad({ filter: /\.glb$/ }, ({path}) => ({contents:readFileSync(path),loader:'dataurl'}))
    const wasmStubs = new Set([
      'jolt-physics',
      'recast-navigation',
      'recast-navigation/generators',
      'meshoptimizer',
    ])
    b.onResolve({ filter: /.*/ }, (args) => {
      if (wasmStubs.has(args.path)) {
        return { path: args.path, namespace: 'wasm-stub' }
      }
      if (args.path.endsWith('.woff2') || args.path.endsWith('.woff')) {
        return { path: args.path, namespace: 'font-stub' }
      }
    })
    b.onLoad({ filter: /.*/, namespace: 'wasm-stub' }, () => ({
      contents: 'export default async () => { throw new Error("WASM skipped on file://"); }; export const init = async () => {}; export const NavMeshQuery = class {}; export const generateSoloNavMesh = () => ({ success: false }); export const MeshoptEncoder = { supported: false };',
      loader: 'js',
    }))
    b.onLoad({ filter: /.*/, namespace: 'font-stub' }, () => ({
      contents: '',
      loader: 'empty',
    }))
    // Strip import.meta.env references cleanly for IIFE
  },
}

mkdirSync(resolve(root, '.artifacts'), { recursive: true })

// 1. Bundle CSS separately
const cssResult = await build({
  entryPoints: [resolve(root, 'src/ui/hud.css')],
  bundle: true,
  minify: true,
  write: false,
  plugins: [fileSafePlugin],
  loader: { '.woff': 'empty', '.woff2': 'empty' },
})
const inlineCSS = cssResult.outputFiles[0].text.replace(/<\/style>/gi, '<\\/style>')

// 2. Bundle JS as a classic IIFE (no ES modules, no import/export!)
const jsResult = await build({
  entryPoints: [resolve(root, 'src/main.js')],
  bundle: true,
  format: 'iife',
  target: ['es2020'],
  minify: true,
  write: false,
  define: {
    'import.meta.env.DEV': 'false',
    'import.meta.env.PROD': 'true',
  },
  plugins: [fileSafePlugin],
  loader: { '.css': 'empty', '.woff': 'empty', '.woff2': 'empty' },
})
const inlineJS = jsResult.outputFiles[0].text.replace(/<\/script>/gi, '<\\/script>')

// 3. Build single self-contained HTML file
const html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="UTF-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover"
    />
    <meta name="theme-color" content="#101d2b" />
    <meta name="mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-capable" content="yes" />
    <meta name="apple-mobile-web-app-status-bar-style" content="black-translucent" />
    <meta name="apple-mobile-web-app-title" content="Skylance" />
    <link rel="manifest" href="./manifest.webmanifest" />
    <link rel="apple-touch-icon" href="./icon.svg" />
    <link
      rel="icon"
      href="./icon.svg"
      type="image/svg+xml"
    />
    <title>Skylance · Operation Iron Rail</title>
    <style>
      html,
      body {
        margin: 0;
        padding: 0;
        width: 100%;
        height: 100%;
        overflow: hidden;
        background: #102032;
        color: white;
      }
      #game {
        display: block;
        width: 100vw;
        height: 100vh;
        touch-action: none;
      }
      #loading {
        position: fixed;
        inset: 0;
        display: grid;
        place-content: center;
        background: radial-gradient(ellipse at top, #24455d, #0c1522);
        text-align: center;
        z-index: 100;
        transition: opacity 0.5s;
        font: 14px system-ui, -apple-system, sans-serif;
      }
      #loading h1 {
        letter-spacing: 0.22em;
        font-size: clamp(30px, 6vw, 72px);
        margin: 0;
      }
      #loading b {
        letter-spacing: 0.27em;
        color: #ffd579;
      }
      #loading section {
        margin: 30px auto 12px;
        background: #ffffff22;
        height: 3px;
        width: 85%;
      }
      #progress {
        background: #ffcb6b;
        width: 5%;
        height: 100%;
        transition: width 0.36s;
      }
      #loading small {
        max-width: 90vw;
      }
      #loading button {
        margin: 18px auto 0;
        padding: 9px 22px;
        border: 1px solid #ffcb6b88;
        background: #1a3147;
        color: #ffd579;
        border-radius: 6px;
        cursor: pointer;
        font: inherit;
      }
    </style>
    <style>${inlineCSS}</style>
  </head>
  <body>
    <!-- Model credits (rescaled, converted and optimized for the game)
    ${['dogs','house','samurai','room'].map(id=>readFileSync(resolve(root,'models',id+'.txt'),'utf8')).join('\n')}
    -->
    <canvas id="game" aria-label="Skylance game world"></canvas>
    <div id="loading">
      <b>◆ &nbsp; IRON RAIL &nbsp; ◆</b>
      <h1>SKYLANCE</h1>
      <section><div id="progress"></div></section>
      <small id="status">Preparing Firstia Outpost…</small>
      <div id="offlineBadge" hidden style="display:inline-flex;align-items:center;gap:6px;margin:12px auto 0;padding:4px 12px;border-radius:999px;border:1px solid rgba(104,245,221,.6);background:rgba(14,42,48,.82);color:#7efae2;font:600 11.5px system-ui,sans-serif;letter-spacing:.04em;">Offline Ready ✓</div>
    </div>
    <div id="ui"></div>
    <script>${inlineJS}</script>
    <script>
      if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
        window.addEventListener('load', function () {
          navigator.serviceWorker.register('./sw.js').then(function (reg) {
            if (reg.active) {
              var b = document.getElementById('offlineBadge');
              if (b) b.hidden = false;
            }
          }).catch(function () {});
        });
      }
    </script>
  </body>
</html>
`

const outPath = resolve(root, 'index.html')
writeFileSync(outPath, html, 'utf8')
mkdirSync(resolve(root, 'dist'), { recursive: true })
writeFileSync(resolve(root, 'dist', 'index.html'), html, 'utf8')
for (const asset of ['manifest.webmanifest', 'sw.js', 'icon.svg']) {
  const pub = resolve(root, 'public', asset)
  const src = existsSync(pub) ? pub : resolve(root, asset)
  writeFileSync(resolve(root, 'dist', asset), readFileSync(src))
}
const modelsDir = resolve(root, 'models')
if (existsSync(modelsDir)) {
  cpSync(modelsDir, resolve(root, 'dist', 'models'), { recursive: true })
}
const assetsDir = resolve(root, 'assets')
if (existsSync(assetsDir)) {
  cpSync(assetsDir, resolve(root, 'dist', 'assets'), { recursive: true })
}
console.log(`Built single deploy-ready ${outPath} & dist/index.html + PWA assets (${(Buffer.byteLength(html, 'utf8') / 1024 / 1024).toFixed(2)} MB)`)
