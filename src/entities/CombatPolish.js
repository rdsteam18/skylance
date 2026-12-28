import * as T from 'three'
import { PI, V } from '../core/kit.js'

/**
 * Combat Feel & Visual Polish:
 *  - Curved glowing 3D Blade Slash Ribbon Trails attached to Kestrel's swings
 *  - Floating screen-space Damage Numbers (normal, crit, parry, hurt)
 *  - Enemy Target Lock-On reticle (`[Tab]`)
 */
export class CombatPolish {
  ribbons = []
  popups = []
  lockTarget = null

  constructor(scene) {
    this.scene = scene
    this.layer = document.createElement('div')
    this.layer.id = 'dmgLayer'
    document.body.appendChild(this.layer)

    this.reticle = document.createElement('div')
    this.reticle.id = 'lockon'
    this.reticle.hidden = true
    this.reticle.innerHTML = '<i></i>'
    document.body.appendChild(this.reticle)

    // Reusable ribbon arc geometry
    this.arcGeo = new T.RingGeometry(1.15, 2.05, 18, 1, -PI * 0.45, PI * 0.9)
  }

  spawnSlash(pos, yaw, color = 0x38e8ff, tilt = 0.25) {
    const mat = new T.MeshBasicMaterial({
      color,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    const mesh = new T.Mesh(this.arcGeo, mat)
    mesh.position.set(pos.x, pos.y + 1.28, pos.z)
    mesh.rotation.set(PI * 0.5 + tilt, yaw, 0)
    this.scene.add(mesh)
    this.ribbons.push({ mesh, life: 0.24, maxLife: 0.24 })
  }

  popup(worldPos, text, kind = 'hit') {
    const el = document.createElement('span')
    el.className = 'dmg ' + kind
    el.textContent = text
    this.layer.appendChild(el)
    this.popups.push({
      el,
      pos: V(worldPos.x, worldPos.y + 1.9, worldPos.z),
      vy: 1.9,
      life: 0.85,
      maxLife: 0.85,
    })
  }

  toggleLockOn(game) {
    if (this.lockTarget) {
      this.lockTarget = null
      return false
    }
    const candidates = []
    for (const e of game.enemies || []) {
      if (e.root?.visible && e.hp > 0) candidates.push({ obj: e.root, hp: () => e.hp, name: 'boss' })
    }
    for (const b of game.regionalBosses?.bosses || []) {
      if (b.alive) candidates.push({ obj: b.root, hp: () => b.hp, name: b.name })
    }
    for (const m of game.nightMonsters?.monsters || []) {
      if (m.alive) candidates.push({ obj: m.root, hp: () => m.hp, name: m.kind })
    }
    let best = null,
      bestD = 36
    for (const c of candidates) {
      const d = c.obj.position.distanceTo(game.pos)
      if (d < bestD) {
        bestD = d
        best = c
      }
    }
    this.lockTarget = best
    if (best) game.sound?.play?.('clear')
    return !!best
  }

  update(dt, camera, game) {
    // 1. Slash ribbons fade & spin
    for (let i = this.ribbons.length - 1; i >= 0; i--) {
      const r = this.ribbons[i]
      r.life -= dt
      if (r.life <= 0) {
        r.mesh.removeFromParent()
        r.mesh.material.dispose()
        this.ribbons.splice(i, 1)
        continue
      }
      const t = r.life / r.maxLife
      r.mesh.material.opacity = t * 0.88
      r.mesh.scale.setScalar(1 + (1 - t) * 0.25)
    }

    // 2. Floating damage popups
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]
      p.life -= dt
      if (p.life <= 0) {
        p.el.remove()
        this.popups.splice(i, 1)
        continue
      }
      p.pos.y += p.vy * dt
      p.vy *= 0.94
      const proj = p.pos.clone().project(camera)
      if (proj.z < 1 && proj.z > -1) {
        p.el.style.left = (proj.x * 0.5 + 0.5) * innerWidth + 'px'
        p.el.style.top = (-proj.y * 0.5 + 0.5) * innerHeight + 'px'
        p.el.style.opacity = String(Math.min(1, (p.life / p.maxLife) * 1.6))
        p.el.hidden = false
      } else {
        p.el.hidden = true
      }
    }

    // 3. Target Lock-On tracking + reticle
    if (this.lockTarget) {
      const tgt = this.lockTarget
      const d = tgt.obj.position.distanceTo(game.pos)
      if (tgt.hp() <= 0 || d > 44 || !tgt.obj.visible) {
        this.lockTarget = null
        this.reticle.hidden = true
      } else {
        const proj = V(tgt.obj.position.x, tgt.obj.position.y + 1.6, tgt.obj.position.z).project(camera)
        if (proj.z < 1 && proj.z > -1) {
          this.reticle.style.left = (proj.x * 0.5 + 0.5) * innerWidth + 'px'
          this.reticle.style.top = (-proj.y * 0.5 + 0.5) * innerHeight + 'px'
          this.reticle.hidden = false
        } else {
          this.reticle.hidden = true
        }
        // Softly turn player camera yaw toward locked target
        if (!game.panel && game.view === 'play') {
          const dx = tgt.obj.position.x - game.pos.x
          const dz = tgt.obj.position.z - game.pos.z
          const desired = Math.atan2(-dx, -dz)
          let diff = desired - game.input.yaw
          while (diff > PI) diff -= PI * 2
          while (diff < -PI) diff += PI * 2
          game.input.yaw += diff * Math.min(1, dt * 4.5)
        }
      }
    } else {
      this.reticle.hidden = true
    }
  }

  dispose() {
    this.arcGeo.dispose()
    this.layer.remove()
    this.reticle.remove()
  }
}
