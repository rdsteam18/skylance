import * as T from 'three'
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js'

const KEEP_REAL_BONES = 10
const MAX_VAT_INSTANCES = 192
const VAT_FRAMES = 64
const VAT_PARTS = 5 // 0=torso/head, 1=left leg, 2=right leg, 3=left arm, 4=right arm
const MAX_VAT_DIST = 220
const MAX_VAT_DIST_SQ = MAX_VAT_DIST * MAX_VAT_DIST

/**
 * Bakes a 64-frame procedural walk/stride animation into a compact RGBA8 DataTexture (VAT).
 * Works uniformly across WebGL2, SwiftShader, Adreno, Mali, and WebGPU without float extensions.
 *
 * Texel layout: width = VAT_FRAMES (64), height = VAT_PARTS (5)
 *   R = forward/back swing Z displacement mapped [-0.55, +0.55] -> [0, 255]
 *   G = vertical bob/lift Y displacement mapped [-0.25, +0.25] -> [0, 255]
 *   B = lateral sway X displacement mapped [-0.15, +0.15] -> [0, 255]
 *   A = part rotation pitch angle mapped [-0.9, +0.9] -> [0, 255]
 */
function bakeWalkVATTexture() {
  const data = new Uint8Array(VAT_FRAMES * VAT_PARTS * 4)
  const enc = (val, range) => Math.max(0, Math.min(255, Math.round(((val / range) * 0.5 + 0.5) * 255)))

  for (let part = 0; part < VAT_PARTS; part++) {
    for (let f = 0; f < VAT_FRAMES; f++) {
      const phase = (f / VAT_FRAMES) * Math.PI * 2
      const s = Math.sin(phase)
      const c = Math.cos(phase)
      let dz = 0
      let dy = 0
      let dx = 0
      let pitch = 0

      if (part === 0) {
        // Torso + head subtle stride bob and forward lean
        dy = Math.abs(s) * 0.08
        dx = c * 0.02
        pitch = 0.08 + Math.abs(s) * 0.04
      } else if (part === 1) {
        // Left leg forward/back swing + foot lift
        dz = s * 0.34
        dy = Math.max(0, s) * 0.14
        pitch = s * 0.65
      } else if (part === 2) {
        // Right leg opposite phase
        dz = -s * 0.34
        dy = Math.max(0, -s) * 0.14
        pitch = -s * 0.65
      } else if (part === 3) {
        // Left arm counter-swing
        dz = -s * 0.24
        dy = Math.abs(s) * 0.06
        pitch = -s * 0.55
      } else if (part === 4) {
        // Right arm counter-swing
        dz = s * 0.24
        dy = Math.abs(s) * 0.06
        pitch = s * 0.55
      }

      const idx = (part * VAT_FRAMES + f) * 4
      data[idx] = enc(dz, 0.55)
      data[idx + 1] = enc(dy, 0.25)
      data[idx + 2] = enc(dx, 0.15)
      data[idx + 3] = enc(pitch, 0.9)
    }
  }

  const tex = new T.DataTexture(data, VAT_FRAMES, VAT_PARTS, T.RGBAFormat, T.UnsignedByteType)
  tex.minFilter = T.LinearFilter
  tex.magFilter = T.LinearFilter
  tex.wrapS = T.RepeatWrapping
  tex.wrapT = T.ClampToEdgeWrapping
  tex.needsUpdate = true
  return tex
}

function tagPart(geo, partId) {
  const nonIdx = geo.index ? geo.toNonIndexed() : geo
  const count = nonIdx.attributes.position.count
  const arr = new Float32Array(count)
  arr.fill(partId)
  nonIdx.setAttribute('aPartId', new T.BufferAttribute(arr, 1))
  if (!nonIdx.attributes.normal) nonIdx.computeVertexNormals()
  return nonIdx
}

function buildVATProxyGeometry() {
  const torso = new T.BoxGeometry(0.46, 0.62, 0.26)
  torso.translate(0, 1.15, 0)
  const head = new T.BoxGeometry(0.28, 0.28, 0.28)
  head.translate(0, 1.66, 0)
  const legL = new T.BoxGeometry(0.18, 0.72, 0.2)
  legL.translate(-0.13, 0.36, 0)
  const legR = new T.BoxGeometry(0.18, 0.72, 0.2)
  legR.translate(0.13, 0.36, 0)
  const armL = new T.BoxGeometry(0.14, 0.56, 0.16)
  armL.translate(-0.33, 1.12, 0)
  const armR = new T.BoxGeometry(0.14, 0.56, 0.16)
  armR.translate(0.33, 1.12, 0)

  const parts = [
    tagPart(torso, 0),
    tagPart(head, 0),
    tagPart(legL, 1),
    tagPart(legR, 2),
    tagPart(armL, 3),
    tagPart(armR, 4),
  ]
  const merged = mergeGeometries(parts, false)
  for (const p of parts) p.dispose()
  torso.dispose(); head.dispose(); legL.dispose(); legR.dispose(); armL.dispose(); armR.dispose()
  return merged
}

/**
 * Crowd VAT Batching + Full Frustum Culling System (Items #1 & #3):
 *  - Keeps FULL articulated bone rigs for the 10 nearest in-frustum actors (`keepRealBones = 10`).
 *  - Frustum-culls EVERY enemy, monster, soldier, and villager against `THREE.Frustum`.
 *  - Draws ALL far in-frustum actors in ONE SINGLE `InstancedMesh` batch animated
 *    directly on the GPU by sampling a baked 64-frame Vertex Animation Texture (`DataTexture`).
 *  - Uses render-scope `restoreFrame()` so no other system's `.visible` flag is ever corrupted.
 */
export class CrowdVATSystem {
  constructor(scene, { keepRealBones = KEEP_REAL_BONES, maxInstances = MAX_VAT_INSTANCES, enabled = true } = {}) {
    this.scene = scene
    this.keepRealBones = keepRealBones
    this.maxInstances = maxInstances
    this.enabled = enabled

    this.vatTexture = bakeWalkVATTexture()
    this.geometry = buildVATProxyGeometry()
    this._phaseArray = new Float32Array(maxInstances)
    this.geometry.setAttribute('aPhase', new T.InstancedBufferAttribute(this._phaseArray, 1))

    this.material = new T.ShaderMaterial({
      uniforms: {
        uVAT: { value: this.vatTexture },
        uTime: { value: 0 },
        uSunDir: { value: new T.Vector3(0.45, 0.78, 0.42).normalize() },
        uFogColor: { value: new T.Color(0xb8d0e8) },
        uFogNear: { value: 65 },
        uFogFar: { value: 260 },
      },
      vertexShader: /* glsl */ `
        attribute float aPartId;
        attribute float aPhase;
        uniform sampler2D uVAT;
        uniform float uTime;
        varying vec3 vNormal;
        varying vec3 vColor;
        varying float vFogDepth;

        void main() {
          float u = fract(uTime * 1.15 + aPhase);
          float v = (aPartId + 0.5) / 5.0;
          vec4 vat = texture2D(uVAT, vec2(u, v)) * 2.0 - 1.0;

          vec3 pos = position;
          pos.z += vat.r * 0.55;
          pos.y += vat.g * 0.25;
          pos.x += vat.b * 0.15;

          vec4 mvPos = modelViewMatrix * instanceMatrix * vec4(pos, 1.0);
          vFogDepth = -mvPos.z;
          vNormal = normalize(normalMatrix * mat3(instanceMatrix) * normal);
          #ifdef USE_INSTANCING_COLOR
            vColor = instanceColor;
          #else
            vColor = vec3(0.75, 0.65, 0.55);
          #endif
          gl_Position = projectionMatrix * mvPos;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform vec3 uSunDir;
        uniform vec3 uFogColor;
        uniform float uFogNear;
        uniform float uFogFar;
        varying vec3 vNormal;
        varying vec3 vColor;
        varying float vFogDepth;

        void main() {
          float ndl = max(dot(normalize(vNormal), normalize(uSunDir)), 0.0);
          vec3 col = vColor * (0.42 + 0.68 * ndl);
          float fogFactor = smoothstep(uFogNear, uFogFar, vFogDepth);
          col = mix(col, uFogColor, fogFactor);
          gl_FragColor = vec4(col, 1.0);
        }
      `,
      fog: false,
    })

    this.instancedMesh = new T.InstancedMesh(this.geometry, this.material, maxInstances)
    this.instancedMesh.count = 0
    this.instancedMesh.frustumCulled = false
    this.instancedMesh.castShadow = false
    this.instancedMesh.receiveShadow = false
    this.instancedMesh.name = 'CrowdVATBatch'
    this.scene?.add(this.instancedMesh)

    // Scratch objects (zero GC per frame)
    this._projScreen = new T.Matrix4()
    this._frustum = new T.Frustum()
    this._sphere = new T.Sphere()
    this._dummy = new T.Object3D()
    this._color = new T.Color()
    this._candidates = []
    this._hiddenRoots = []

    this._stats = {
      enabled: this.enabled,
      totalActors: 0,
      inFrustum: 0,
      frustumCulled: 0,
      realBones: 0,
      vatBatched: 0,
      drawCalls: 1,
    }
  }

  _collectActors(game, camX, camY, camZ) {
    const cands = this._candidates
    cands.length = 0
    let total = 0
    let frustumCulled = 0

    const consider = (root, alive, tint, phase, scaleY = 1, radius = 1.6) => {
      if (!root || !alive || !root.visible) return
      total++
      const p = root.position
      const dx = p.x - camX
      const dy = p.y - camY
      const dz = p.z - camZ
      const dSq = dx * dx + dy * dy + dz * dz
      if (dSq > MAX_VAT_DIST_SQ) {
        this._hiddenRoots.push(root)
        root.visible = false
        frustumCulled++
        return
      }
      this._sphere.center.set(p.x, p.y + 1.0, p.z)
      this._sphere.radius = radius
      if (!this._frustum.intersectsSphere(this._sphere)) {
        this._hiddenRoots.push(root)
        root.visible = false
        frustumCulled++
        return
      }
      cands.push({ root, dSq, tint, phase, scaleY })
    }

    const soldiers = game?.armyPatrol?.soldiers
    if (soldiers) {
      for (let i = 0; i < soldiers.length; i++) {
        const s = soldiers[i]
        const tint = s.archetype === 'royal' ? 0xc8a248 : s.archetype === 'peacekeeper' ? 0x3b6ea5 : 0x5c7258
        consider(s.root, s.alive !== false, tint, s.phase || i * 0.37, 1.02, 1.6)
      }
    }

    const crowd = game?.crowd
    if (crowd) {
      for (let i = 0; i < crowd.length; i++) {
        const c = crowd[i]
        consider(c.root, c.alive !== false, 0x8f7a62, i * 0.51, 0.98, 1.5)
      }
    }

    const enemies = game?.enemies
    if (enemies) {
      for (let i = 0; i < enemies.length; i++) {
        const e = enemies[i]
        consider(e.root, e.alive !== false && e.hp > 0, 0x8c2f39, i * 0.63, 1.28, 2.8)
      }
    }

    const night = game?.nightMonsters?.monsters
    if (night) {
      for (let i = 0; i < night.length; i++) {
        const m = night[i]
        const tint = m.kind === 'wolf' ? 0x4b2135 : m.kind === 'skeleton' ? 0x7fd4cf : 0x6b4f2b
        consider(m.root, m.alive !== false, tint, i * 0.41, m.kind === 'golem' ? 1.35 : 0.95, 2.2)
      }
    }

    const dogs = game?.demodogs?.monsters
    if (dogs) {
      for (let i = 0; i < dogs.length; i++) {
        const m = dogs[i]
        consider(m.root, m.alive !== false, 0x6d333c, m.phase || i * 0.29, 0.92, 2.2)
      }
    }

    this._stats.totalActors = total
    this._stats.frustumCulled = frustumCulled
    return cands
  }

  /**
   * Call right before `composite()` / `renderer.render()`.
   */
  update(camera, game, time = 0) {
    this._hiddenRoots.length = 0
    if (!this.enabled || !camera || !game || game.inInterior === true) {
      this.instancedMesh.count = 0
      this._stats.inFrustum = 0
      this._stats.realBones = 0
      this._stats.vatBatched = 0
      this._stats.frustumCulled = 0
      this._stats.drawCalls = 0
      return this._stats
    }

    camera.updateMatrixWorld()
    this._projScreen.multiplyMatrices(camera.projectionMatrix, camera.matrixWorldInverse)
    this._frustum.setFromProjectionMatrix(this._projScreen)

    const fog = this.scene?.fog
    if (fog?.color) this.material.uniforms.uFogColor.value.copy(fog.color)
    if (typeof fog?.near === 'number') this.material.uniforms.uFogNear.value = fog.near
    if (typeof fog?.far === 'number') this.material.uniforms.uFogFar.value = fog.far
    this.material.uniforms.uTime.value = time

    const cands = this._collectActors(game, camera.position.x, camera.position.y, camera.position.z)
    // Sort closest first so the 10 nearest ALWAYS keep full articulated bones
    cands.sort((a, b) => a.dSq - b.dSq)

    const realLimit = Math.min(this.keepRealBones, cands.length)
    let vatCount = 0
    const dummy = this._dummy
    const phaseAttr = this.geometry.attributes.aPhase

    for (let i = realLimit; i < cands.length && vatCount < this.maxInstances; i++) {
      const c = cands[i]
      // Swap high-cost bone rig out for the single-batch VAT proxy
      this._hiddenRoots.push(c.root)
      c.root.visible = false

      dummy.position.copy(c.root.position)
      dummy.rotation.set(0, c.root.rotation.y, 0)
      dummy.scale.set(1, c.scaleY, 1)
      dummy.updateMatrix()
      this.instancedMesh.setMatrixAt(vatCount, dummy.matrix)
      this._color.setHex(c.tint)
      this.instancedMesh.setColorAt(vatCount, this._color)
      this._phaseArray[vatCount] = c.phase
      vatCount++
    }

    this.instancedMesh.count = vatCount
    if (vatCount > 0) {
      this.instancedMesh.instanceMatrix.needsUpdate = true
      if (this.instancedMesh.instanceColor) this.instancedMesh.instanceColor.needsUpdate = true
      phaseAttr.needsUpdate = true
    }

    this._stats.inFrustum = cands.length
    this._stats.realBones = realLimit
    this._stats.vatBatched = vatCount
    this._stats.drawCalls = vatCount > 0 ? 1 : 0
    return this._stats
  }

  /**
   * Restores every actor root hidden during the render pass so AI/cullers
   * always observe clean visibility state between frames.
   */
  restoreFrame() {
    for (let i = 0; i < this._hiddenRoots.length; i++) {
      this._hiddenRoots[i].visible = true
    }
    this._hiddenRoots.length = 0
  }

  setEnabled(on) {
    this.enabled = !!on
    this._stats.enabled = this.enabled
    if (!this.enabled) {
      this.instancedMesh.count = 0
      this.restoreFrame()
    }
  }

  getStats() {
    return { ...this._stats }
  }

  dispose() {
    this.restoreFrame()
    this.instancedMesh.removeFromParent()
    this.geometry.dispose()
    this.material.dispose()
    this.vatTexture.dispose()
  }
}
