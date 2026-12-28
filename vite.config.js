import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
  plugins: [{
    name: 'iron-rail-dev-entry',
    apply: 'serve',
    transformIndexHtml: {
      order: 'pre',
      handler(html, ctx) {
        if (ctx.path !== '/index.html') return html
        return html.replace(/<script[\s\S]*?<\/script>/g, '') +
          '<script type="module" src="/src/main.js"></script>'
      },
    },
  }],
  optimizeDeps: {
    exclude: [
      'jolt-physics',
      'recast-navigation',
      '@recast-navigation/wasm',
      '@recast-navigation/core',
      '@recast-navigation/generators',
    ],
  },
  build: { target: 'es2022', chunkSizeWarningLimit: 2500 },
})
