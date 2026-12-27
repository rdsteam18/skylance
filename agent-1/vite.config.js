import { defineConfig } from 'vite'

export default defineConfig({
  base: './',
  build: {
    target: 'es2022',
    rollupOptions: {
      output: {
        manualChunks(id) {
          if (id.includes('/three/build/three.core')) return 'three-core'
          if (id.includes('/three/build/three.webgpu')) return 'renderer'
          if (id.includes('/three-mesh-bvh/')) return 'terrain-bvh'
        },
      },
    },
  },
})
