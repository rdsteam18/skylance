import * as T from 'three'
import { PI, V, clamp } from '../core/kit.js'

const MAX_RIBBONS = 20
const MAX_POPUPS = 24

/**
 * Combat Feel & Visual Polish:
 *  - Curved glowing 3D Blade Slash Ribbon Trails attached to Kestrel's & bosses' swings
 *  - Floating screen-space Damage Numbers (normal, crit, parry, hurt)
 *  - Enemy Target Lock-On reticle (`[Tab]`)
 */
export class CombatPolish {
  ribbons = []
  popups = []
  lockTarget = null
  _tmpVec = new T.Vector3()
  _fwdVec = new T.Vector3()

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

  spawnSlash(pos, yaw, color = 0x38e8ff, tilt = 0.25, scale = 1, yOffset = 1.28) {
    if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.y) || !Number.isFinite(pos.z)) return
    if (this.ribbons.length >= MAX_RIBBONS) {
      const oldest = this.ribbons.shift()
      oldest.mesh.removeFromParent()
      oldest.mesh.material.dispose()
    }
    const mat = new T.MeshBasicMaterial({
      color,
      side: T.DoubleSide,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      blending: T.AdditiveBlending,
    })
    const mesh = new T.Mesh(this.arcGeo, mat)
    mesh.position.set(pos.x, pos.y + yOffset, pos.z)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.set(PI * 0.5 + tilt, Number.isFinite(yaw) ? yaw : 0, 0)
    mesh.scale.setScalar(scale)
    this.scene.add(mesh)
    this.ribbons.push({ mesh, life: 0.24, maxLife: 0.24, baseScale: scale })
  }

  popup(worldPos, text, kind = 'hit') {
    if (!worldPos || !Number.isFinite(worldPos.x) || !Number.isFinite(worldPos.y) || !Number.isFinite(worldPos.z)) return
    if (this.popups.length >= MAX_POPUPS) {
      const oldest = this.popups.shift()
      oldest.el.remove()
    }
    const el = document.createElement('span')
    el.className = 'dmg ' + kind
    el.textContent = String(text)
    this.layer.appendChild(el)
    const jitter = (Math.random() - 0.5) * 0.45
    this.popups.push({
      el,
      pos: V(worldPos.x + jitter, worldPos.y + 1.9, worldPos.z),
      vy: kind === 'crit' || kind === 'parry' ? 2.4 : 1.9,
      life: kind === 'crit' || kind === 'parry' ? 1.0 : 0.85,
      maxLife: kind === 'crit' || kind === 'parry' ? 1.0 : 0.85,
    })
  }

  toggleLockOn(game) {
    if (this.lockTarget) {
      this.lockTarget = null
      this.reticle.hidden = true
      return false
    }
    if (!game?.pos || !Number.isFinite(game.pos.x) || !Number.isFinite(game.pos.z)) return false

    const candidates = []
    for (const e of game.enemies || []) {
      if (e?.root?.visible && e.hp > 0) candidates.push({ obj: e.root, hp: () => e.hp, name: 'boss', yOffset: 2.2 })
    }
    if (game.abyssalBoss?.alive && game.abyssalBoss.root?.visible) {
      const b = game.abyssalBoss
      candidates.push({ obj: b.root, hp: () => b.hp, name: b.name, yOffset: 2.7 })
    }
    if (game.lycagon?.alive && game.lycagon.root?.visible) {
      const b = game.lycagon
      candidates.push({ obj: b.root, hp: () => b.hp, name: b.name, yOffset: 2.2 })
    }
    for (const b of game.regionalBosses?.bosses || []) {
      if (b?.alive && b.root?.visible) candidates.push({ obj: b.root, hp: () => b.hp, name: b.name, yOffset: 2.0 })
    }
    for (const m of game.nightMonsters?.monsters || []) {
      if (m?.alive && m.root?.visible) {
        candidates.push({ obj: m.root, hp: () => m.hp, name: m.kind, yOffset: m.kind === 'golem' ? 1.8 : 1.1 })
      }
    }

    const yaw = game.input?.yaw ?? game.yaw ?? 0
    this._fwdVec.set(-Math.sin(yaw), 0, -Math.cos(yaw))

    let best = null
    let bestScore = Infinity
    for (const c of candidates) {
      const d = c.obj.position.distanceTo(game.pos)
      if (!Number.isFinite(d) || d > 40) continue
      const dx = (c.obj.position.x - game.pos.x) / Math.max(0.01, d)
      const dz = (c.obj.position.z - game.pos.z) / Math.max(0.01, d)
      const align = this._fwdVec.x * dx + this._fwdVec.z * dz // 1 = straight ahead, -1 = behind
      const score = d * (1.25 - align * 0.45)
      if (score < bestScore) {
        bestScore = score
        best = c
      }
    }
    this.lockTarget = best
    this.reticle.hidden = !best
    if (best) game.sound?.play?.('clear')
    return !!best
  }

  update(dt, camera, game) {
    if (!camera || !game?.pos) return
    const step = clamp(dt || 0, 0, 0.1)

    // 1. Slash ribbons fade & sweep
    for (let i = this.ribbons.length - 1; i >= 0; i--) {
      const r = this.ribbons[i]
      r.life -= step
      if (r.life <= 0) {
        r.mesh.removeFromParent()
        r.mesh.material.dispose()
        this.ribbons.splice(i, 1)
        continue
      }
      const t = r.life / r.maxLife
      r.mesh.material.opacity = t * 0.88
      r.mesh.scale.setScalar(r.baseScale * (1 + (1 - t) * 0.28))
      r.mesh.rotation.z -= step * 3.2
    }

    // 2. Floating damage popups (reuse scratch vector for zero GC churn)
    for (let i = this.popups.length - 1; i >= 0; i--) {
      const p = this.popups[i]
      p.life -= step
      if (p.life <= 0) {
        p.el.remove()
        this.popups.splice(i, 1)
        continue
      }
      p.pos.y += p.vy * step
      p.vy *= Math.exp(-step * 3.6)
      const proj = this._tmpVec.copy(p.pos).project(camera)
      if (Number.isFinite(proj.x) && Number.isFinite(proj.y) && proj.z < 1 && proj.z > -1) {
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
      const tp = tgt.obj?.position
      const d = tp ? tp.distanceTo(game.pos) : Infinity
      if (!tgt.obj || !tgt.obj.parent || !tgt.obj.visible || tgt.hp() <= 0 || !Number.isFinite(d) || d > 44) {
        this.lockTarget = null
        this.reticle.hidden = true
      } else {
        const proj = this._tmpVec.set(tp.x, tp.y + (tgt.yOffset || 1.6), tp.z).project(camera)
        if (Number.isFinite(proj.x) && Number.isFinite(proj.y) && proj.z < 1 && proj.z > -1) {
          this.reticle.style.left = (proj.x * 0.5 + 0.5) * innerWidth + 'px'
          this.reticle.style.top = (-proj.y * 0.5 + 0.5) * innerHeight + 'px'
          this.reticle.hidden = false
        } else {
          this.reticle.hidden = true
        }
        // Softly turn player camera yaw toward locked target
        if (!game.panel && game.view === 'play' && game.input) {
          const dx = tp.x - game.pos.x
          const dz = tp.z - game.pos.z
          if (dx * dx + dz * dz > 1e-4) {
            const desired = Math.atan2(-dx, -dz)
            let diff = desired - game.input.yaw
            while (diff > PI) diff -= PI * 2
            while (diff < -PI) diff += PI * 2
            game.input.yaw += diff * Math.min(1, step * 4.5)
          }
        }
      }
    } else {
      this.reticle.hidden = true
    }
  }

  dispose() {
    for (const r of this.ribbons) {
      r.mesh.removeFromParent()
      r.mesh.material.dispose()
    }
    this.ribbons.length = 0
    for (const p of this.popups) p.el.remove()
    this.popups.length = 0
    this.lockTarget = null
    this.arcGeo.dispose()
    this.layer.remove()
    this.reticle.remove()
  }
}
