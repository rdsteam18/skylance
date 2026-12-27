import * as T from 'three'
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js'
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js'
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js'
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js'
import { canvas } from '../core/kit.js'

let sharedHaloTex = null
function getHaloTexture() {
  if (sharedHaloTex) return sharedHaloTex
  sharedHaloTex = canvas(128, 128, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.22, 'rgba(255,236,195,0.55)')
    g.addColorStop(0.55, 'rgba(255,190,110,0.14)')
    g.addColorStop(1, 'rgba(0,0,0,0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  })
  return sharedHaloTex
}

/**
 * Lightweight additive emissive billboard halo for Mobile-Balanced / low-end tiers
 * and WebGPURenderer lamps/headlights/fireboxes.
 */
export function createEmissiveHalo(color = 0xffcf78, scale = 2.6, opacity = 0.55) {
  const mat = new T.SpriteMaterial({
    map: getHaloTexture(),
    color,
    transparent: true,
    opacity,
    blending: T.AdditiveBlending,
    depthWrite: false,
  })
  const sprite = new T.Sprite(mat)
  sprite.scale.set(scale, scale, 1)
  return sprite
}

/**
 * Physically calibrated Selective HDR Emissive Bloom pipeline:
 *  - threshold = 1.05 (daylight albedo [0.0..0.85] never blooms)
 *  - strength = 0.55, radius = 0.65
 *  - HalfFloatType HDR render target + ACES Filmic output
 * Automatically bypasses composer on Potato/Low tiers or WebGPURenderer.
 */
export class EmissiveBloomPipeline {
  constructor(renderer, scene, camera, { threshold = 1.05, strength = 0.55, radius = 0.65 } = {}) {
    this.renderer = renderer
    this.scene = scene
    this.camera = camera
    this.composer = null
    this.bloomPass = null

    if (renderer?.isWebGPURenderer) return

    const rt = new T.WebGLRenderTarget(Math.max(1, innerWidth), Math.max(1, innerHeight), {
      type: T.HalfFloatType,
    })
    this.composer = new EffectComposer(renderer, rt)
    this.composer.addPass(new RenderPass(scene, camera))
    const halfW = Math.max(1, Math.floor(innerWidth * 0.5))
    const halfH = Math.max(1, Math.floor(innerHeight * 0.5))
    this.bloomPass = new UnrealBloomPass(
      new T.Vector2(halfW, halfH),
      strength,
      radius,
      threshold,
    )
    this.addOutput = new OutputPass()
    this.composer.addPass(this.bloomPass)
    this.composer.addPass(this.addOutput)
  }

  resize(width, height) {
    if (!this.composer) return
    this.composer.setSize(width, height)
    this.bloomPass?.setSize(Math.max(1, Math.floor(width * 0.5)), Math.max(1, Math.floor(height * 0.5)))
  }

  render(tier = 1, enabled = true) {
    if (!this.composer || tier < 2 || !enabled) {
      this.renderer.render(this.scene, this.camera)
      return
    }
    this.composer.render()
  }

  dispose() {
    this.bloomPass?.dispose?.()
    this.composer?.renderTarget1?.dispose?.()
    this.composer?.renderTarget2?.dispose?.()
    this.composer = null
    this.bloomPass = null
  }
}
