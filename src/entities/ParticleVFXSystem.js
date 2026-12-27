import * as T from 'three'
import { canvas } from '../core/kit.js'
import { ParticlePool } from '../core/pool.js'

/**
 * Procedural soft-radial smoke/glow sprite texture (zero external PNGs).
 */
function makeProceduralSprite() {
  return canvas(64, 64, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h / 2, 1, w / 2, h / 2, w / 2)
    g.addColorStop(0, 'rgba(255,255,255,1)')
    g.addColorStop(0.35, 'rgba(255,255,255,0.68)')
    g.addColorStop(0.75, 'rgba(255,255,255,0.18)')
    g.addColorStop(1, 'rgba(255,255,255,0)')
    c.fillStyle = g
    c.fillRect(0, 0, w, h)
  })
}

export const VFX_TIER_CAPACITIES = Object.freeze([250, 400, 1500, 3500])

/**
 * Zero-allocation, object-pooled GPU particle system inspired by Effekseer.
 * Supports sparks, steam plumes, volumetric fire/embers, dust/mud/water wakes,
 * and storm atmosphere motes with wind drift and clean GPU disposal.
 */
export class ParticleVFXSystem {
  constructor(scene, tier = 1) {
    this.capacity = VFX_TIER_CAPACITIES[Math.max(0, Math.min(3, tier))]
    this.pool = new ParticlePool(this.capacity)
    this.posAttr = new T.BufferAttribute(new Float32Array(this.capacity * 3), 3)
    this.colAttr = new T.BufferAttribute(new Float32Array(this.capacity * 3), 3)
    this.sizeAttr = new T.BufferAttribute(new Float32Array(this.capacity), 1)
    this.geometry = new T.BufferGeometry()
    this.geometry.setAttribute('position', this.posAttr)
    this.geometry.setAttribute('color', this.colAttr)

    this.texture = makeProceduralSprite()
    this.material = new T.PointsMaterial({
      size: 0.42,
      map: this.texture,
      vertexColors: true,
      transparent: true,
      depthWrite: false,
      blending: T.NormalBlending,
      opacity: 0.82,
    })

    this.points = new T.Points(this.geometry, this.material)
    this.points.frustumCulled = false
    this.points.renderOrder = 10
    scene.add(this.points)
  }

  emitSparks(pt, count = 12, color = 0xffe066) {
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2
      const sp = 2.5 + Math.random() * 5.5
      this.pool.spawn(
        pt.x,
        pt.y + 0.4,
        pt.z,
        color,
        0.24,
        Math.cos(a) * sp,
        2.0 + Math.random() * 4.0,
        Math.sin(a) * sp,
        0.28 + Math.random() * 0.25,
      )
    }
  }

  emitSteam(pt, count = 3) {
    for (let i = 0; i < count; i++) {
      this.pool.spawn(
        pt.x + (Math.random() - 0.5) * 0.4,
        pt.y,
        pt.z + (Math.random() - 0.5) * 0.4,
        0xf7efe4,
        1.4 + Math.random() * 1.1,
        (Math.random() - 0.5) * 0.8,
        2.4 + Math.random() * 1.6,
        (Math.random() - 0.5) * 0.8,
        1.6 + Math.random() * 0.9,
      )
    }
  }

  emitFire(pt, count = 4) {
    for (let i = 0; i < count; i++) {
      const hot = Math.random() > 0.35
      this.pool.spawn(
        pt.x + (Math.random() - 0.5) * 0.35,
        pt.y + Math.random() * 0.2,
        pt.z + (Math.random() - 0.5) * 0.35,
        hot ? 0xff9422 : 0xffd566,
        0.55 + Math.random() * 0.4,
        (Math.random() - 0.5) * 0.5,
        1.8 + Math.random() * 1.4,
        (Math.random() - 0.5) * 0.5,
        0.45 + Math.random() * 0.35,
      )
    }
  }

  emitDust(pt, color = 0xdcb986, count = 2) {
    for (let i = 0; i < count; i++) {
      this.pool.spawn(
        pt.x + (Math.random() - 0.5) * 0.6,
        pt.y + 0.08,
        pt.z + (Math.random() - 0.5) * 0.6,
        color,
        0.45 + Math.random() * 0.3,
        (Math.random() - 0.5) * 1.2,
        0.4 + Math.random() * 0.6,
        (Math.random() - 0.5) * 1.2,
        0.5 + Math.random() * 0.35,
      )
    }
  }

  emitSplash(pt, count = 6) {
    this.emitDust(pt, 0xe8f9ff, count)
  }

  emitImpactBurst(pt, dir, count = 14) {
    const dx = dir?.x || 0,
      dz = dir?.z || 1
    for (let i = 0; i < count; i++) {
      const spread = (Math.random() - 0.5) * 2.8
      const sp = 3.2 + Math.random() * 4.5
      this.pool.spawn(
        pt.x,
        pt.y + 1.15,
        pt.z,
        i % 3 === 0 ? 0xd92626 : 0x8f1119,
        0.26 + Math.random() * 0.16,
        dx * sp + spread,
        1.2 + Math.random() * 2.8,
        dz * sp + (Math.random() - 0.5) * 2.8,
        0.35 + Math.random() * 0.25,
      )
    }
  }

  update(dt, windX = 0.25, windZ = 0.08) {
    const p = this.pool
    for (let i = 0; i < p.activeCount; i++) {
      p.vx[i] += windX * dt * 0.45
      p.vz[i] += windZ * dt * 0.45
    }
    const active = p.step(dt, this.posAttr.array, this.colAttr.array, this.sizeAttr.array)
    this.geometry.setDrawRange(0, active)
    this.posAttr.needsUpdate = true
    this.colAttr.needsUpdate = true
  }

  dispose() {
    this.points.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
    this.texture.dispose()
  }
}
