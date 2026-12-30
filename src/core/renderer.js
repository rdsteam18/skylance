import * as T from 'three'
import { WebGPURenderer, PMREMGenerator as WebGPUPMREMGenerator } from 'three/webgpu'
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js'

/**
 * Initializes WebGPURenderer with automatic WebGL2 backend fallback.
 * If WebGPURenderer itself fails to initialize in a restricted environment,
 * falls back cleanly to THREE.WebGLRenderer (WebGL2).
 */
export async function createRenderer(canvas, { forceWebGL = false } = {}) {
  const preferWebGPU = !forceWebGL && typeof navigator !== 'undefined' && 'gpu' in navigator

  if (!forceWebGL) {
    try {
      const renderer = new WebGPURenderer({
        canvas,
        alpha: false,
        depth: true,
        stencil: false,
        antialias: true,
        powerPreference: 'high-performance',
        forceWebGL: !preferWebGPU,
      })
      if ('outputColorSpace' in renderer) renderer.outputColorSpace = T.SRGBColorSpace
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
        maxAnisotropy: Math.min(16, renderer.capabilities?.getMaxAnisotropy?.() || 8),
        floatTargets: true,
        gpuName: renderer.backend?.adapter?.info?.device || (isWebGPU ? 'WebGPU Adapter' : 'WebGL2 Node'),
      }
    } catch (err) {
      console.info('WebGPURenderer init failed, falling back to WebGLRenderer:', err?.message || err)
    }
  }

  const gl = canvas.getContext('webgl2', {
    alpha: false,
    depth: true,
    stencil: false,
    preserveDrawingBuffer: false,
    antialias: true,
    powerPreference: 'high-performance',
  })
  if (!gl) {
    throw new Error('WebGL 2 is unavailable. Enable hardware acceleration and reload.')
  }

  const renderer = new T.WebGLRenderer({
    canvas,
    context: gl,
    antialias: true,
    stencil: false,
    preserveDrawingBuffer: false,
  })
  if ('outputColorSpace' in renderer) renderer.outputColorSpace = T.SRGBColorSpace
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
    maxAnisotropy: Math.min(16, renderer.capabilities.getMaxAnisotropy() || 8),
    floatTargets,
    gpuName,
  }
}

/**
 * Generates an official Three.js RoomEnvironment PMREM texture for rich
 * fallback/interior PBR reflections when the sky PMREM is inactive.
 * Uses the backend-matched PMREMGenerator so it works safely on both
 * WebGPURenderer and WebGLRenderer without adding lights to the live scene.
 */
export function createStudioEnvironment(renderer, { sigma = 0.04, size = 256 } = {}) {
  if (!renderer) return null
  const isWebGPU = !!renderer.isWebGPURenderer
  const Generator = isWebGPU ? WebGPUPMREMGenerator : T.PMREMGenerator
  if (typeof Generator !== 'function') return null

  let room = null
  let pmrem = null
  try {
    pmrem = new Generator(renderer)
    // Skip baking before WebGPURenderer has finished init to avoid disposing an in-flight scene.
    if (isWebGPU && pmrem._hasInitialized === false) {
      pmrem.dispose?.()
      return null
    }
    room = new RoomEnvironment()
    const renderTarget = pmrem.fromScene(room, sigma, 0.1, 100, { size })
    room.dispose()
    pmrem.dispose()
    return {
      texture: renderTarget.texture,
      renderTarget,
      dispose() {
        renderTarget?.dispose?.()
      },
    }
  } catch (err) {
    room?.dispose?.()
    pmrem?.dispose?.()
    console.warn('createStudioEnvironment unavailable:', err?.message || err)
    return null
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
