// src/entities/DemodogMonsterSystem.js
// Loads the uploaded 3D Stranger Things Demodogs (scene.gltf) over HTTP/HTTPS and
// spawns a live stalking pack near the West Village outskirts & Wheeler House.
// Registers cleanly with CombatTargetRegistry so any sword/crossbow/vehicle hits them!
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import { floorAt } from '../world/terrain.js'

const SPAWN_POINTS = [
  { x: -192, z: -96 },
  { x: -248, z: -102 },
  { x: -215, z: -135 },
]

export class DemodogMonsterSystem {
  monsters = []
  loaded = false

  constructor(scene, game = null) {
    this.scene = scene
    this.game = game
    if (typeof location === 'undefined' || location.protocol === 'file:') return
    this._loadPack()
  }

  _loadPack() {
    const loader = new GLTFLoader()
    loader.load(
      './models/demodogs/scene.gltf',
      (gltf) => {
        const template = gltf.scene
        template.updateMatrixWorld(true)
        const box = new T.Box3().setFromObject(template)
        const size = box.getSize(new T.Vector3())
        const maxSpan = Math.max(size.x, size.y, size.z, 0.001)
        const scale = 2.6 / maxSpan

        for (let i = 0; i < SPAWN_POINTS.length; i++) {
          const sp = SPAWN_POINTS[i]
          const root = new T.Group()
          const clone = template.clone(true)
          clone.scale.setScalar(scale)
          clone.updateMatrixWorld(true)
          const cb = new T.Box3().setFromObject(clone)
          const cc = cb.getCenter(new T.Vector3())
          clone.position.set(-cc.x, -cb.min.y, -cc.z)

          clone.traverse((n) => {
            if (n.isMesh) {
              n.castShadow = true
              n.receiveShadow = true
              if (n.material && this.scene.environment && 'envMap' in n.material) {
                n.material.envMap = this.scene.environment
              }
            }
          })

          root.add(clone)
          root.position.set(sp.x, floorAt(sp.x, sp.z), sp.z)
          this.scene.add(root)

          const m = {
            kind: 'demodog',
            root,
            hp: 110,
            maxHp: 110,
            alive: true,
            attackCd: 0,
            home: { x: sp.x, z: sp.z },
            knock: new T.Vector3(),
            phase: Math.random() * Math.PI * 2,
          }
          this.monsters.push(m)

          // Register into unified CombatTargetRegistry for melee, crossbow & vehicle hits!
          this.game?.combatRegistry?.register?.({
            kind: 'demodog',
            radius: 1.0,
            isAlive: () => m.alive,
            getPos: () => m.root.position,
            takeDamage: ({ amount, hitPoint, dirX, dirZ, knockback, game: g }) => {
              if (!m.alive) return
              m.hp -= amount
              m.knock.set((dirX || 0) * (knockback || 8), 0, (dirZ || 0) * (knockback || 8))
              g?.sound?.play?.('hit')
              g?.dmgPopup?.(hitPoint, String(Math.round(amount)), 'hit')
              g?.vfx?.emitImpactBurst?.(hitPoint, { x: dirX || 0, z: dirZ || 1 }, 12)
              if (m.hp <= 0) {
                m.alive = false
                m.root.visible = false
                g?.economy?.earn?.(45, g, 'Demodog slain')
                g?.shards && (g.shards += 4)
                g?.say?.('Demodog defeated! +45 Gold, +4 Shards!', 3.2)
              }
            },
          })
        }
        this.loaded = true
      },
      undefined,
      (err) => console.warn('Demodogs GLTF load skipped:', err?.message || err),
    )
  }

  update(dt, time, game) {
    const pos = game?.pos
    if (!pos) return
    for (const m of this.monsters) {
      if (!m.alive) continue
      const p = m.root.position
      m.attackCd = Math.max(0, m.attackCd - dt)
      if (m.knock.lengthSq() > 0.01) {
        p.addScaledVector(m.knock, dt)
        m.knock.multiplyScalar(Math.exp(-dt * 8))
      }
      const dx = pos.x - p.x
      const dz = pos.z - p.z
      const d = Math.hypot(dx, dz)

      // Respect house sanctuary!
      if (d < 36 && !game.isIndoors) {
        if (d > 2.4) {
          const spd = 6.0
          p.x += (dx / d) * spd * dt
          p.z += (dz / d) * spd * dt
          m.root.position.y = floorAt(p.x, p.z) + Math.abs(Math.sin(time * 9 + m.phase)) * 0.14
        } else if (m.attackCd <= 0) {
          m.attackCd = 1.35
          if (game.a?.guard > 0) {
            game.sound?.play?.('parry')
            m.knock.set((-dx / d) * 9, 0, (-dz / d) * 9)
            game.dmgPopup?.(pos, 'PARRY!', 'parry')
          } else if (game.a?.dodge <= 0 && !game.settings?.godMode) {
            game.hp = Math.max(0, game.hp - 16)
            game.sound?.play?.('hit')
            game.dmgPopup?.(pos, '-16', 'hurt')
          }
        }
        m.root.rotation.y = Math.atan2(dx, dz)
      } else {
        p.y = floorAt(p.x, p.z)
      }
    }
  }

  dispose() {
    for (const m of this.monsters) m.root.removeFromParent()
    this.monsters.length = 0
  }
}
