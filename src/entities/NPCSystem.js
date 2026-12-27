import * as T from 'three'
import { floorAt } from '../world/terrain.js'
import { disposeObject } from '../stability/dispose.mjs'

/**
 * Updates ragdoll collapse physics for defeated NPCs (pelvis launch, tumbling
 * angular momentum, sloped terrain bounce via floorAt/BVH, 15s persistence,
 * and safe GPU disposal after fade-out).
 */
export class RagdollManager {
  bodies = []

  spawnCollapse(npc, impactDir, speed = 7.5) {
    npc.alive = false
    npc.ragdoll = true
    const vx = impactDir.x * speed
    const vz = impactDir.z * speed
    const vy = Math.min(6.5, 2.2 + speed * 0.35)
    this.bodies.push({
      root: npc.root,
      vx,
      vy,
      vz,
      rotX: 0,
      rotZ: 0,
      spinX: (Math.random() > 0.5 ? 1 : -1) * (4.5 + Math.random() * 3.0),
      spinZ: (Math.random() - 0.5) * 4.0,
      settled: false,
      timer: 15.0,
    })
  }

  update(dt) {
    for (let i = this.bodies.length - 1; i >= 0; i--) {
      const b = this.bodies[i]
      const r = b.root
      if (!b.settled) {
        b.vy -= 18.0 * dt
        r.position.x += b.vx * dt
        r.position.y += b.vy * dt
        r.position.z += b.vz * dt
        b.rotX += b.spinX * dt
        b.rotZ += b.spinZ * dt

        // Clamp tilt to lie naturally on ground
        const groundY = floorAt(r.position.x, r.position.z) + 0.28
        if (r.position.y <= groundY) {
          r.position.y = groundY
          if (Math.abs(b.vy) > 1.8) {
            b.vy *= -0.28
            b.vx *= 0.55
            b.vz *= 0.55
            b.spinX *= 0.45
            b.spinZ *= 0.45
          } else {
            b.vy = 0
            b.vx *= 0.72
            b.vz *= 0.72
            b.spinX = 0
            b.spinZ = 0
            b.rotX = Math.sign(b.rotX || 1) * Math.min(Math.abs(b.rotX), Math.PI * 0.48)
            if (Math.hypot(b.vx, b.vz) < 0.08) b.settled = true
          }
        }
        r.rotation.x = b.rotX
        r.rotation.z = b.rotZ
      }

      b.timer -= dt
      if (b.timer < 1.5) {
        r.scale.setScalar(Math.max(0.01, b.timer / 1.5))
      }
      if (b.timer <= 0) {
        disposeObject(r)
        this.bodies.splice(i, 1)
      }
    }
  }

  dispose() {
    for (const b of this.bodies) disposeObject(b.root)
    this.bodies.length = 0
  }
}

/**
 * Simple fading ground impact decal pool (crimson hit splatter under struck NPCs).
 */
export class ImpactDecalPool {
  decals = []
  geometry = new T.CircleGeometry(0.65, 12).rotateX(-Math.PI / 2)

  constructor(scene, maxCount = 24) {
    this.scene = scene
    this.maxCount = maxCount
  }

  spawn(pos) {
    if (this.decals.length >= this.maxCount) {
      const oldest = this.decals.shift()
      oldest.mesh.removeFromParent()
      oldest.mesh.material.dispose()
    }
    const mat = new T.MeshBasicMaterial({
      color: 0x6b0f14,
      transparent: true,
      opacity: 0.72,
      depthWrite: false,
    })
    const mesh = new T.Mesh(this.geometry, mat)
    mesh.position.set(pos.x, floorAt(pos.x, pos.z) + 0.03, pos.z)
    mesh.scale.setScalar(0.75 + Math.random() * 0.55)
    this.scene.add(mesh)
    this.decals.push({ mesh, life: 8.0, total: 8.0 })
  }

  update(dt) {
    for (let i = this.decals.length - 1; i >= 0; i--) {
      const d = this.decals[i]
      d.life -= dt
      d.mesh.material.opacity = Math.max(0, (d.life / d.total) * 0.72)
      if (d.life <= 0) {
        d.mesh.removeFromParent()
        d.mesh.material.dispose()
        this.decals.splice(i, 1)
      }
    }
  }

  dispose() {
    for (const d of this.decals) {
      d.mesh.removeFromParent()
      d.mesh.material.dispose()
    }
    this.decals.length = 0
    this.geometry.dispose()
  }
}
