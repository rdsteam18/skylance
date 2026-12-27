import * as T from 'three'
import { WebGPURenderer } from 'three/webgpu'

/**
 * Initializes WebGPURenderer with automatic WebGL2 backend fallback.
 * If WebGPURenderer itself fails to initialize in a restricted environment,
 * falls back cleanly to THREE.WebGLRenderer (WebGL2).
 */
export async function createRenderer(canvas, { forceWebGL = false } = {}) {
  const preferWebGPU = !forceWebGL && typeof navigator !== 'undefined' && 'gpu' in navigator

  if (preferWebGPU || !forceWebGL) {
    try {
      const renderer = new WebGPURenderer({
        canvas,
        antialias: true,
        powerPreference: 'high-performance',
        forceWebGL: !preferWebGPU,
      })
      renderer.toneMapping = T.ACESFilmicToneMapping
      renderer.toneMappingExposure = 1.15
      renderer.shadowMap.enabled = true
      renderer.shadowMap.type = T.PCFSoftShadowMap
      renderer.info.autoReset = false
      await renderer.init()

      const isWebGPU = !!renderer.backend?.isWebGPUBackend
      return {
        renderer,
        isWebGPURenderer: true,
        backend: isWebGPU ? 'webgpu' : 'webgl2-node',
        maxAnisotropy: renderer.capabilities?.getMaxAnisotropy?.() || 8,
        floatTargets: true,
        gpuName: renderer.backend?.adapter?.info?.device || (isWebGPU ? 'WebGPU Adapter' : 'WebGL2 Node'),
      }
    } catch (err) {
      console.info('WebGPURenderer init failed, falling back to WebGLRenderer:', err?.message || err)
    }
  }

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    antialias: true,
    powerPreference: 'high-performance',
  })
  if (!gl) {
    throw new Error('WebGL 2 is unavailable. Enable hardware acceleration and reload.')
  }

  const renderer = new T.WebGLRenderer({ canvas, context: gl, antialias: true })
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = T.PCFSoftShadowMap
  renderer.toneMapping = T.ACESFilmicToneMapping
  renderer.toneMappingExposure = 1.15
  renderer.info.autoReset = false
  renderer.debug.onShaderError = (ctx, p, vs, fs) => {
    throw new Error(
      'Shader error ' +
        ctx.getProgramInfoLog(p) +
        ctx.getShaderInfoLog(vs) +
        ctx.getShaderInfoLog(fs),
    )
  }

  const ext = gl.getExtension('WEBGL_debug_renderer_info')
  const gpuName = ext ? gl.getParameter(ext.UNMASKED_RENDERER_WEBGL) : ''
  const floatTargets = !!gl.getExtension('EXT_color_buffer_float')

  return {
    renderer,
    isWebGPURenderer: false,
    backend: 'webgl2',
    maxAnisotropy: renderer.capabilities.getMaxAnisotropy() || 8,
    floatTargets,
    gpuName,
  }
}

/**
 * Zero-stutter shader pre-compilation run during the loading screen.
 * Works with both WebGPURenderer and WebGLRenderer.
 */
export async function precompileScene(renderer, scene, camera) {
  if (typeof renderer.compileAsync === 'function') {
    await renderer.compileAsync(scene, camera)
  } else if (typeof renderer.compile === 'function') {
    renderer.compile(scene, camera)
  }
}
