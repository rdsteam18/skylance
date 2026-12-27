import { defineConfig } from 'vite'
export default defineConfig({
  base: './',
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
