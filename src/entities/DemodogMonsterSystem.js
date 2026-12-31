// src/entities/DemodogMonsterSystem.js
// Loads the uploaded 3D Stranger Things Demodogs (scene.gltf) over HTTP/HTTPS and
// spawns a live stalking pack near the West Village outskirts & Wheeler House.
// Registers cleanly with CombatTargetRegistry so any sword/crossbow/vehicle hits them!
import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import packURL from '../../models/dogs.glb?url'
import { floorAt } from '../world/terrain.js'

const SPAWN_POINTS = [
  // Visible straight ahead across the plains from Firstia Outpost spawn (0, 88)
  { x: 24, z: 58 },
  { x: -26, z: 56 },
  // Stalking pack around Your House (Wheeler House) / West Village outskirts
  { x: -192, z: -96 },
  { x: -248, z: -102 },
  { x: -215, z: -135 },
]

const ACTIVE_RADIUS = 90.0
const ACTIVE_RADIUS_SQ = ACTIVE_RADIUS * ACTIVE_RADIUS
const CHASE_RADIUS = 36.0
const CHASE_RADIUS_SQ = CHASE_RADIUS * CHASE_RADIUS
const CULL_RADIUS = 120.0
const CULL_RADIUS_SQ = CULL_RADIUS * CULL_RADIUS

export class DemodogMonsterSystem {
  monsters = []
  loaded = false

  constructor(scene, game = null) {
    this.scene = scene
    this.game = game
    this._flowDir = { x: 0, z: 0 }
    this._sep = { x: 0, z: 0 }
    this._loadPack()
  }

  _loadPack() {
    const loader = new GLTFLoader()
    loader.load(
      packURL,
      (gltf) => {
        const template = gltf.scene
        template.updateMatrixWorld(true)
        const box = new T.Box3().setFromObject(template)
        const size = box.getSize(new T.Vector3())
        const maxSpan = Math.max(size.x, size.y, size.z, 0.001)
        const scale = 3.2 / maxSpan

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

          const limbs=[]
          clone.traverse(n=>{
            if(/_(Arm|Leg)_Limb_/.test(n.name)) limbs.push({
              node:n,rest:n.quaternion.clone(),side:n.name.startsWith('Left')?1:-1,
              front:n.name.includes('Arm')
            })
          })
          root.add(clone)
          // Exported limb origins are offset. Swing around the shoulder/hip instead.
          root.updateMatrixWorld(true)
          for(const limb of limbs){
            const bounds=new T.Box3().setFromObject(limb.node,true)
            const pivot=new T.Group()
            bounds.getCenter(pivot.position)
            pivot.position.y=bounds.max.y-.08
            root.add(pivot)
            pivot.attach(limb.node)
            limb.originZ=pivot.position.z
            limb.node=pivot
            limb.rest=pivot.quaternion.clone()
          }
          root.position.set(sp.x, floorAt(sp.x, sp.z), sp.z)
          this.scene.add(root)

          const m = {
            kind: 'demodog',
            root,
            limbs, clone, baseZ:clone.position.z,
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
          m.combatTarget = this.game?.combatRegistry?.register?.({
            kind: 'demodog',
            radius: 1.0,
            isAlive: () => m.alive,
            getPos: () => m.root.position,
            takeDamage: ({ amount, hitPoint, dirX, dirZ, knockback, game: g }) => {
              if (!m.alive) return
              m.hp = Math.max(0,m.hp-amount)
              m.knock.set((dirX || 0) * (knockback || 8), 0, (dirZ || 0) * (knockback || 8))
              g?.sound?.play?.('hit')
              g?.dmgPopup?.(hitPoint, String(Math.round(amount)), 'hit')
              g?.vfx?.emitImpactBurst?.(hitPoint, { x: dirX || 0, z: dirZ || 1 }, 12)
              if (m.hp <= 0) {
                m.alive = false
                m.root.visible = false
                g?.economy?.earn?.(45, g, 'Demodog slain')
                if (g) g.shards = (g.shards || 0) + 4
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
    const playerInside = !!(
      game.inInterior === true ||
      game.isIndoors === true ||
      game.castle?.belowGround?.(pos.x, pos.z, pos.y)
    )
    for (let i = 0; i < this.monsters.length; i++) {
      const m = this.monsters[i]
      if (!m.alive) continue
      const p = m.root.position
      const dx = pos.x - p.x
      const dz = pos.z - p.z
      const dSq = dx * dx + dz * dz

      if (dSq > CULL_RADIUS_SQ) {
        m.root.visible = false
        continue
      }
      m.root.visible = true

      // Pause outdoor AI, limb updates, and floorAt queries when indoors or outside ACTIVE_RADIUS
      if (playerInside || dSq > ACTIVE_RADIUS_SQ) {
        if (!m._resting) {
          m._resting = true
          m.clone.position.z = m.baseZ
          for (let li = 0; li < m.limbs.length; li++) {
            const limb = m.limbs[li]
            limb.node.quaternion.copy(limb.rest)
            limb.node.position.z = limb.originZ
          }
          p.y = floorAt(p.x, p.z)
        }
        continue
      }
      m._resting = false

      m.attackCd = Math.max(0, m.attackCd - dt)
      if (m.knock.lengthSq() > 0.01) {
        p.addScaledVector(m.knock, dt)
        m.knock.multiplyScalar(Math.exp(-dt * 8))
      }
      const d = Math.sqrt(dSq)

      const walking = d < CHASE_RADIUS && d > 2.4
      const bite = d < CHASE_RADIUS + 4 ? Math.sin(Math.PI * Math.min(1, Math.max(0, (1.35 - m.attackCd) / 0.36))) : 0
      const swing = walking ? Math.sin(time * 10 + m.phase) * 0.33 : 0
      if (walking || bite > 0.001) {
        for (let li = 0; li < m.limbs.length; li++) {
          const limb = m.limbs[li]
          limb.node.quaternion.copy(limb.rest)
          limb.node.rotateX(swing * limb.side * (limb.front ? 1 : -1) + (limb.front ? bite * 0.22 : 0))
          limb.node.position.z = limb.originZ + bite * 0.52
        }
        m.clone.position.z = m.baseZ + bite * 0.52
      } else if (m.clone.position.z !== m.baseZ) {
        m.clone.position.z = m.baseZ
        for (let li = 0; li < m.limbs.length; li++) {
          const limb = m.limbs[li]
          limb.node.quaternion.copy(limb.rest)
          limb.node.position.z = limb.originZ
        }
      }

      if (d < CHASE_RADIUS) {
        if (d > 2.4) {
          const spd = 6.0
          let mx = dx / d
          let mz = dz / d
          if (game.flowField?.sample?.(p.x, p.z, this._flowDir)) {
            mx = this._flowDir.x
            mz = this._flowDir.z
          }
          if (game.enemyGrid?.computeSeparation?.(m, p.x, p.z, 3.4, this._sep)) {
            mx += this._sep.x * 0.6
            mz += this._sep.z * 0.6
            const ml = Math.hypot(mx, mz)
            if (ml > 1e-4) {
              mx /= ml
              mz /= ml
            }
          }
          p.x += mx * spd * dt
          p.z += mz * spd * dt
          p.y = floorAt(p.x, p.z) + Math.abs(Math.sin(time * 9 + m.phase)) * 0.14
        } else {
          p.y = floorAt(p.x, p.z)
          if (m.attackCd <= 0) {
            m.attackCd = 1.35
            if (game.a?.guard > 0) {
              game.sound?.play?.('parry')
              m.knock.set((-dx / (d || 1)) * 9, 0, (-dz / (d || 1)) * 9)
              game.dmgPopup?.(pos, 'PARRY!', 'parry')
            } else if (game.a?.dodge <= 0 && !game.settings?.godMode) {
              game.hp = Math.max(0, game.hp - 16)
              if (game.sound?.playEnemy) game.sound.playEnemy('hit', p)
              else game.sound?.play?.('hit')
              game.dmgPopup?.(pos, '-16', 'hurt')
            }
          }
        }
        m.root.rotation.y = Math.atan2(dx, dz)
      } else if (m.knock.lengthSq() > 0.01) {
        p.y = floorAt(p.x, p.z)
      }
    }
  }

  dispose() {
    for (const m of this.monsters) m.root.removeFromParent()
    this.monsters.length = 0
  }
}
