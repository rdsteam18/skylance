import * as T from 'three'

/**
 * VehicleRoadPolish — WebGL2-safe highway showroom polish:
 *  1. Weathered asphalt & wet road strip (z: -120..40) with procedural Canvas2D
 *     trim-sheet PBR textures (albedo, puddle/wear roughness dropping to 0.06,
 *     tangent-space normal map, yellow/white dashed lane lines).
 *  2. Object-pooled volumetric exhaust smoke & heat-haze billboards (36 pre-allocated
 *     sprites — zero per-frame GC allocations).
 *  3. Subtle golden-hour god-ray light shafts (additive translucent crepuscular
 *     cones aligned with GoldenHourRig, zero ShaderMaterial risk, zero PointLights).
 */

const ROAD_Z_MIN = -120
const ROAD_Z_MAX = 40
const ROAD_WIDTH = 10.6
const ROAD_SEGMENTS_Z = 80
const POOL_SIZE = 36

// Deterministic PRNG so textures always bake identically across runs
function mulberry32(seed) {
  let a = seed >>> 0
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

// Smooth tileable 2D value noise for puddles & asphalt wear
function hash2(ix, iy, periodX, periodY) {
  const x = ((ix % periodX) + periodX) % periodX
  const y = ((iy % periodY) + periodY) % periodY
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function tileNoise(u, v, freqX, freqY) {
  const fx = u * freqX
  const fy = v * freqY
  const ix = Math.floor(fx)
  const iy = Math.floor(fy)
  const tx = fx - ix
  const ty = fy - iy
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)
  const n00 = hash2(ix, iy, freqX, freqY)
  const n10 = hash2(ix + 1, iy, freqX, freqY)
  const n01 = hash2(ix, iy + 1, freqX, freqY)
  const n11 = hash2(ix + 1, iy + 1, freqX, freqY)
  const nx0 = n00 + (n10 - n00) * sx
  const nx1 = n01 + (n11 - n01) * sx
  return nx0 + (nx1 - nx0) * sy
}

function tileFbm(u, v, baseFreq) {
  let sum = 0
  let amp = 0.5
  let f = baseFreq
  for (let i = 0; i < 4; i++) {
    sum += tileNoise(u, v, f, f) * amp
    f *= 2
    amp *= 0.5
  }
  return sum
}

/**
 * Generates a 512x512 Canvas2D PBR trim-sheet set for weathered highway asphalt.
 * U runs across road width (0..1), V tiles seamlessly along road length.
 */
function createAsphaltPBRSet() {
  const size = 512
  const rand = mulberry32(481516)

  const albedoCanvas = document.createElement('canvas')
  albedoCanvas.width = size
  albedoCanvas.height = size
  const aCtx = albedoCanvas.getContext('2d')

  const roughCanvas = document.createElement('canvas')
  roughCanvas.width = size
  roughCanvas.height = size
  const rCtx = roughCanvas.getContext('2d')

  const normalCanvas = document.createElement('canvas')
  normalCanvas.width = size
  normalCanvas.height = size
  const nCtx = normalCanvas.getContext('2d')

  const aImg = aCtx.createImageData(size, size)
  const rImg = rCtx.createImageData(size, size)
  const nImg = nCtx.createImageData(size, size)
  const height = new Float32Array(size * size)

  const aData = aImg.data
  const rData = rImg.data

  for (let y = 0; y < size; y++) {
    const v = y / size
    for (let x = 0; x < size; x++) {
      const u = x / size
      const idx = y * size + x
      const p = idx * 4

      const fbm = tileFbm(u, v, 4)
      const fine = tileNoise(u, v, 64, 64)
      const micro = rand()

      // Tire wear tracks at ~22%, 38%, 62%, 78% across road width
      const w1 = Math.exp(-Math.pow((u - 0.22) / 0.065, 2))
      const w2 = Math.exp(-Math.pow((u - 0.37) / 0.065, 2))
      const w3 = Math.exp(-Math.pow((u - 0.63) / 0.065, 2))
      const w4 = Math.exp(-Math.pow((u - 0.78) / 0.065, 2))
      const wear = Math.min(1, w1 + w2 + w3 + w4)

      // Subtle edge shoulder fade alpha (so strip blends seamlessly into terrain)
      const edgeDist = Math.min(u, 1 - u)
      const edgeAlpha = Math.max(0, Math.min(1, (edgeDist - 0.015) / 0.045))
      const shoulderDust = Math.max(0, 1 - edgeDist / 0.09)

      // Base asphalt aggregate albedo (dark cool charcoal + subtle mineral speckle)
      let base = 42 + fbm * 22 + fine * 12 + (micro - 0.5) * 14
      base -= wear * 9
      // Slight warm sandy dust near road shoulders
      let r = base + shoulderDust * 34
      let g = base + shoulderDust * 26
      let b = base + 3 + shoulderDust * 12

      // Puddle basin mask (depressed areas drop roughness to 0.06)
      const puddleNoise = tileFbm(u + 0.17, v + 0.31, 3)
      const puddleZone = (puddleNoise > 0.57 && edgeDist > 0.08)
        ? Math.min(1, (puddleNoise - 0.57) / 0.12)
        : 0
      const trackPuddle = wear * (puddleNoise > 0.50 ? Math.min(1, (puddleNoise - 0.50) / 0.14) : 0)
      const puddle = Math.min(1, Math.max(puddleZone, trackPuddle * 0.85))

      // Slight darkening inside damp/puddle basins
      const dampDark = 1 - puddle * 0.38
      r *= dampDark
      g *= dampDark
      b *= dampDark

      // Roughness: dry aggregate 0.82-0.94, worn tracks ~0.62, puddles down to 0.06
      let rough = 0.80 + (fbm - 0.5) * 0.16 + (micro - 0.5) * 0.08 - wear * 0.18
      rough = rough * (1 - puddle) + 0.06 * puddle
      rough = Math.max(0.06, Math.min(0.98, rough))

      // Height for tangent-space normal map (flattens inside puddles)
      let h = (fbm * 0.35 + fine * 0.35 + micro * 0.30) * (1 - puddle * 0.9)
      h -= wear * 0.12
      height[idx] = h

      aData[p] = Math.max(0, Math.min(255, r))
      aData[p + 1] = Math.max(0, Math.min(255, g))
      aData[p + 2] = Math.max(0, Math.min(255, b))
      aData[p + 3] = Math.round(edgeAlpha * 255)

      const rv = Math.round(rough * 255)
      rData[p] = rv
      rData[p + 1] = rv
      rData[p + 2] = rv
      rData[p + 3] = 255
    }
  }

  aCtx.putImageData(aImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)

  // Paint weathered cracks & tar-sealed fissures on albedo + roughness + height
  const drawCracks = () => {
    aCtx.lineCap = 'round'
    rCtx.lineCap = 'round'
    for (let c = 0; c < 18; c++) {
      let cx = (0.09 + rand() * 0.82) * size
      let cy = rand() * size
      const steps = 6 + Math.floor(rand() * 10)
      const width = 0.8 + rand() * 1.4
      const pts = [[cx, cy]]
      for (let s = 0; s < steps; s++) {
        cx += (rand() - 0.5) * 26
        cy += (rand() - 0.35) * 34
        pts.push([cx, cy])
      }
      // Dark crack interior on albedo
      aCtx.strokeStyle = `rgba(14, 15, 18, ${(0.55 + rand() * 0.35).toFixed(2)})`
      aCtx.lineWidth = width
      aCtx.beginPath()
      aCtx.moveTo(pts[0][0], pts[0][1])
      for (let s = 1; s < pts.length; s++) aCtx.lineTo(pts[s][0], pts[s][1])
      aCtx.stroke()

      // Tar-sealed cracks are slightly glossier (~0.28)
      rCtx.strokeStyle = 'rgba(72, 72, 72, 0.7)'
      rCtx.lineWidth = width + 0.8
      rCtx.beginPath()
      rCtx.moveTo(pts[0][0], pts[0][1])
      for (let s = 1; s < pts.length; s++) rCtx.lineTo(pts[s][0], pts[s][1])
      rCtx.stroke()

      // Carve crack trough into height buffer for crisp normal shading
      for (let s = 1; s < pts.length; s++) {
        const x0 = pts[s - 1][0]
        const y0 = pts[s - 1][1]
        const x1 = pts[s][0]
        const y1 = pts[s][1]
        const dist = Math.hypot(x1 - x0, y1 - y0)
        const nSteps = Math.max(1, Math.ceil(dist))
        for (let k = 0; k <= nSteps; k++) {
          const t = k / nSteps
          const px = ((Math.round(x0 + (x1 - x0) * t) % size) + size) % size
          const py = ((Math.round(y0 + (y1 - y0) * t) % size) + size) % size
          height[py * size + px] -= 0.55
        }
      }
    }
  }
  drawCracks()

  // Paint dashed yellow center lines + white dashed lane dividers + solid white edge lines
  const drawLaneMarkings = () => {
    // Solid faded white edge lines
    const edgeL = Math.round(size * 0.085)
    const edgeR = Math.round(size * 0.915)
    aCtx.fillStyle = 'rgba(218, 214, 202, 0.78)'
    aCtx.fillRect(edgeL - 3, 0, 6, size)
    aCtx.fillRect(edgeR - 3, 0, 6, size)

    // Dashed yellow double center lines
    const center = size * 0.5
    const dashLen = 84
    const dashGap = 44
    aCtx.fillStyle = 'rgba(232, 182, 54, 0.88)'
    for (let y = 16; y < size; y += dashLen + dashGap) {
      const h = Math.min(dashLen, size - y)
      aCtx.fillRect(center - 11, y, 6, h)
      aCtx.fillRect(center + 5, y, 6, h)
    }

    // Subtle white dashed inner lane markers (for 4-lane showroom highway feel)
    aCtx.fillStyle = 'rgba(222, 220, 212, 0.52)'
    const innerL = Math.round(size * 0.295)
    const innerR = Math.round(size * 0.705)
    for (let y = 32; y < size; y += 128) {
      aCtx.fillRect(innerL - 2, y, 4, 52)
      aCtx.fillRect(innerR - 2, y, 4, 52)
    }

    // Weathering scuffs over painted lines so they look aged, not plastic
    aCtx.fillStyle = 'rgba(42, 43, 46, 0.32)'
    for (let i = 0; i < 480; i++) {
      const sx = rand() * size
      const sy = rand() * size
      aCtx.fillRect(sx, sy, 2 + rand() * 5, 1 + rand() * 4)
    }

    // Paint lines are slightly smoother than raw aggregate (~0.48 roughness)
    rCtx.fillStyle = 'rgba(122, 122, 122, 0.45)'
    rCtx.fillRect(edgeL - 3, 0, 6, size)
    rCtx.fillRect(edgeR - 3, 0, 6, size)
    for (let y = 16; y < size; y += dashLen + dashGap) {
      const h = Math.min(dashLen, size - y)
      rCtx.fillRect(center - 11, y, 6, h)
      rCtx.fillRect(center + 5, y, 6, h)
    }
  }
  drawLaneMarkings()

  // Compute tangent-space normal map from heightfield (Sobel-like wrap)
  const nData = nImg.data
  const strength = 2.6
  for (let y = 0; y < size; y++) {
    const ym = (y - 1 + size) % size
    const yp = (y + 1) % size
    for (let x = 0; x < size; x++) {
      const xm = (x - 1 + size) % size
      const xp = (x + 1) % size
      const dx = (height[y * size + xp] - height[y * size + xm]) * strength
      const dy = (height[yp * size + x] - height[ym * size + x]) * strength
      const invLen = 1 / Math.sqrt(dx * dx + dy * dy + 1)
      const p = (y * size + x) * 4
      nData[p] = Math.round(((-dx * invLen) * 0.5 + 0.5) * 255)
      nData[p + 1] = Math.round(((-dy * invLen) * 0.5 + 0.5) * 255)
      nData[p + 2] = Math.round((invLen * 0.5 + 0.5) * 255)
      nData[p + 3] = 255
    }
  }
  nCtx.putImageData(nImg, 0, 0)

  const configure = (canvas, isColor) => {
    const tex = new T.CanvasTexture(canvas)
    tex.wrapS = T.RepeatWrapping
    tex.wrapT = T.RepeatWrapping
    tex.repeat.set(1, 10)
    tex.anisotropy = 8
    tex.colorSpace = isColor ? T.SRGBColorSpace : T.NoColorSpace
    tex.needsUpdate = true
    return tex
  }

  return {
    map: configure(albedoCanvas, true),
    roughnessMap: configure(roughCanvas, false),
    normalMap: configure(normalCanvas, false),
  }
}

/**
 * Generates a soft wispy exhaust smoke puff Canvas2D texture.
 */
function createSmokeTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')
  const rand = mulberry32(90210)

  ctx.clearRect(0, 0, size, size)
  // Soft layered lobes for organic volumetric puff silhouette
  for (let i = 0; i < 6; i++) {
    const ox = size * 0.5 + (rand() - 0.5) * 26
    const oy = size * 0.5 + (rand() - 0.5) * 26
    const r = 28 + rand() * 26
    const g = ctx.createRadialGradient(ox, oy, 2, ox, oy, r)
    g.addColorStop(0, 'rgba(232, 224, 212, 0.42)')
    g.addColorStop(0.45, 'rgba(204, 198, 190, 0.22)')
    g.addColorStop(1, 'rgba(180, 176, 172, 0.0)')
    ctx.fillStyle = g
    ctx.beginPath()
    ctx.arc(ox, oy, r, 0, Math.PI * 2)
    ctx.fill()
  }

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Generates a subtle warm heat-haze shimmer Canvas2D texture.
 */
function createHeatHazeTexture() {
  const size = 128
  const canvas = document.createElement('canvas')
  canvas.width = size
  canvas.height = size
  const ctx = canvas.getContext('2d')

  const g = ctx.createRadialGradient(size * 0.5, size * 0.5, 4, size * 0.5, size * 0.5, size * 0.46)
  g.addColorStop(0, 'rgba(255, 224, 176, 0.28)')
  g.addColorStop(0.5, 'rgba(255, 206, 148, 0.10)')
  g.addColorStop(1, 'rgba(255, 195, 130, 0.0)')
  ctx.fillStyle = g
  ctx.fillRect(0, 0, size, size)

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Generates a silky vertical + soft-beam alpha gradient for god-ray shafts.
 */
function createGodRayTexture() {
  const w = 128
  const h = 256
  const canvas = document.createElement('canvas')
  canvas.width = w
  canvas.height = h
  const ctx = canvas.getContext('2d')

  const img = ctx.createImageData(w, h)
  const d = img.data
  for (let y = 0; y < h; y++) {
    const v = y / (h - 1) // 0 = top (sun side), 1 = bottom (ground fade)
    const vFade = Math.sin(v * Math.PI) * Math.pow(1 - v * 0.55, 1.35)
    for (let x = 0; x < w; x++) {
      const u = x / (w - 1)
      const hStreak = 0.72 + 0.28 * Math.sin(u * Math.PI * 6)
      const alpha = Math.max(0, Math.min(1, vFade * hStreak))
      const p = (y * w + x) * 4
      d[p] = 255
      d[p + 1] = 216
      d[p + 2] = 148
      d[p + 3] = Math.round(alpha * 255)
    }
  }
  ctx.putImageData(img, 0, 0)

  const tex = new T.CanvasTexture(canvas)
  tex.colorSpace = T.SRGBColorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Builds a highway road ribbon geometry following roadX(z) and groundY(x, z).
 */
function createRoadRibbonGeometry(roadX, groundY) {
  const cols = 4
  const rows = ROAD_SEGMENTS_Z
  const vertCount = (cols + 1) * (rows + 1)
  const positions = new Float32Array(vertCount * 3)
  const uvs = new Float32Array(vertCount * 2)
  const indices = new Uint32Array(cols * rows * 6)

  let vi = 0
  let ui = 0
  for (let r = 0; r <= rows; r++) {
    const v = r / rows
    const z = ROAD_Z_MIN + v * (ROAD_Z_MAX - ROAD_Z_MIN)
    const cx = roadX(z)
    for (let c = 0; c <= cols; c++) {
      const u = c / cols
      const x = cx + (u - 0.5) * ROAD_WIDTH
      // Slight crown at center of road for realistic drainage & specular roll
      const crown = Math.cos((u - 0.5) * Math.PI) * 0.035
      const y = groundY(x, z) + 0.045 + crown
      positions[vi++] = x
      positions[vi++] = y
      positions[vi++] = z
      uvs[ui++] = u
      uvs[ui++] = v
    }
  }

  let ii = 0
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * (cols + 1) + c
      const b = a + 1
      const d = a + (cols + 1)
      const e = d + 1
      indices[ii++] = a
      indices[ii++] = d
      indices[ii++] = b
      indices[ii++] = b
      indices[ii++] = d
      indices[ii++] = e
    }
  }

  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(positions, 3))
  geo.setAttribute('uv', new T.BufferAttribute(uvs, 2))
  geo.setIndex(new T.BufferAttribute(indices, 1))
  geo.computeVertexNormals()
  return geo
}

export function buildVehicleRoadPolish(scene, { roadX = (z) => 0, groundY = (x, z) => 0 } = {}) {
  const root = new T.Group()
  root.name = 'vehicleRoadPolish'

  // ── 1. Weathered Asphalt & Wet Road Strip (z: -120..40) ──────────────────
  const roadTex = createAsphaltPBRSet()
  const roadGeo = createRoadRibbonGeometry(roadX, groundY)
  const roadMat = new T.MeshStandardMaterial({
    name: 'polishedShowroomAsphalt',
    map: roadTex.map,
    roughnessMap: roadTex.roughnessMap,
    normalMap: roadTex.normalMap,
    normalScale: new T.Vector2(0.85, 0.85),
    roughness: 0.92,
    metalness: 0.06,
    transparent: true,
    depthWrite: true,
    envMapIntensity: 1.05,
    polygonOffset: true,
    polygonOffsetFactor: -1,
    polygonOffsetUnits: -1,
  })
  const roadMesh = new T.Mesh(roadGeo, roadMat)
  roadMesh.name = 'showroomAsphaltStrip'
  roadMesh.receiveShadow = true
  roadMesh.castShadow = false
  root.add(roadMesh)

  // ── 2. Object-Pooled Volumetric Exhaust Smoke & Heat-Haze (36 sprites) ───
  const smokeTex = createSmokeTexture()
  const hazeTex = createHeatHazeTexture()
  const poolGroup = new T.Group()
  poolGroup.name = 'exhaustParticlePool'
  root.add(poolGroup)

  const pool = []
  for (let i = 0; i < POOL_SIZE; i++) {
    const isHaze = i % 5 === 0
    const mat = new T.SpriteMaterial({
      map: isHaze ? hazeTex : smokeTex,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: isHaze ? T.AdditiveBlending : T.NormalBlending,
      color: isHaze ? 0xffd7a3 : 0xe5dfd6,
      fog: true,
    })
    const sprite = new T.Sprite(mat)
    sprite.visible = false
    sprite.renderOrder = isHaze ? 3 : 2
    poolGroup.add(sprite)

    pool.push({
      sprite,
      mat,
      isHaze,
      active: false,
      age: 0,
      life: 1.2,
      vx: 0,
      vy: 0,
      vz: 0,
      baseScale: 0.3,
      growScale: 1.1,
      startOpacity: 0.35,
      spin: 0,
      phase: i * 1.73,
    })
  }

  let poolCursor = 0
  let spawnAccum = 0
  let rngState = 133791

  // Allocation-free inline PRNG for runtime particle spawns
  function nextRand() {
    rngState = (Math.imul(rngState, 1664525) + 1013904223) >>> 0
    return rngState / 4294967296
  }

  function spawnExhaust(px, py, pz, dirX, dirZ) {
    // Prefer an inactive slot; otherwise recycle the oldest cursor slot
    let slot = null
    for (let k = 0; k < POOL_SIZE; k++) {
      const idx = (poolCursor + k) % POOL_SIZE
      if (!pool[idx].active) {
        slot = pool[idx]
        poolCursor = (idx + 1) % POOL_SIZE
        break
      }
    }
    if (!slot) {
      slot = pool[poolCursor]
      poolCursor = (poolCursor + 1) % POOL_SIZE
    }

    slot.active = true
    slot.age = 0
    if (slot.isHaze) {
      slot.life = 0.55 + nextRand() * 0.35
      slot.baseScale = 0.42 + nextRand() * 0.16
      slot.growScale = 0.95 + nextRand() * 0.35
      slot.startOpacity = 0.18 + nextRand() * 0.08
      slot.vx = -dirX * (0.4 + nextRand() * 0.5) + (nextRand() - 0.5) * 0.15
      slot.vy = 0.38 + nextRand() * 0.25
      slot.vz = -dirZ * (0.4 + nextRand() * 0.5) + (nextRand() - 0.5) * 0.15
      slot.spin = (nextRand() - 0.5) * 0.4
    } else {
      slot.life = 1.15 + nextRand() * 0.95
      slot.baseScale = 0.28 + nextRand() * 0.18
      slot.growScale = 1.35 + nextRand() * 0.75
      slot.startOpacity = 0.26 + nextRand() * 0.14
      slot.vx = -dirX * (0.55 + nextRand() * 0.65) + (nextRand() - 0.5) * 0.22
      slot.vy = 0.32 + nextRand() * 0.32
      slot.vz = -dirZ * (0.55 + nextRand() * 0.65) + (nextRand() - 0.5) * 0.22
      slot.spin = (nextRand() - 0.5) * 0.9
    }

    slot.sprite.position.set(px, py, pz)
    slot.sprite.scale.set(slot.baseScale, slot.baseScale, 1)
    slot.mat.rotation = nextRand() * Math.PI * 2
    slot.mat.opacity = 0
    slot.sprite.visible = true
  }

  // ── 3. Subtle Golden-Hour God-Ray Shafts (WebGL2-safe additive cones) ────
  const godRayTex = createGodRayTexture()
  const rayGroup = new T.Group()
  rayGroup.name = 'goldenHourGodRays'
  root.add(rayGroup)

  // Aligned with GoldenHourRig sun vector: (0.162, tan(15°), -1) normalized
  const sunDir = new T.Vector3(0.162, Math.tan((15 * Math.PI) / 180), -1).normalize()
  const upAxis = new T.Vector3(0, 1, 0)
  const rayQuat = new T.Quaternion().setFromUnitVectors(upAxis, sunDir)

  const rayDefs = [
    { z: -98, offsetX: -4.5, rTop: 2.2, rBot: 8.6, len: 56, opacity: 0.062 },
    { z: -68, offsetX: 3.2, rTop: 1.8, rBot: 7.4, len: 52, opacity: 0.055 },
    { z: -36, offsetX: -2.8, rTop: 2.4, rBot: 9.2, len: 58, opacity: 0.068 },
    { z: -8, offsetX: 4.1, rTop: 1.9, rBot: 7.0, len: 48, opacity: 0.050 },
    { z: 20, offsetX: -3.6, rTop: 2.1, rBot: 8.2, len: 50, opacity: 0.048 },
  ]

  const rays = []
  for (let i = 0; i < rayDefs.length; i++) {
    const def = rayDefs[i]
    const geo = new T.CylinderGeometry(def.rTop, def.rBot, def.len, 14, 1, true)
    const mat = new T.MeshBasicMaterial({
      map: godRayTex,
      color: 0xffd089,
      transparent: true,
      opacity: def.opacity,
      blending: T.AdditiveBlending,
      depthWrite: false,
      side: T.DoubleSide,
      fog: false,
    })
    const mesh = new T.Mesh(geo, mat)
    const rx = roadX(def.z) + def.offsetX
    const ry = groundY(rx, def.z)
    // Position cone midpoint along the sun vector so base kisses the highway corridor
    mesh.position.set(
      rx + sunDir.x * (def.len * 0.42),
      ry + sunDir.y * (def.len * 0.42) + 1.5,
      def.z + sunDir.z * (def.len * 0.42),
    )
    mesh.quaternion.copy(rayQuat)
    mesh.renderOrder = 4
    rayGroup.add(mesh)
    rays.push({
      mesh,
      mat,
      geo,
      baseOpacity: def.opacity,
      phase: i * 1.37,
    })
  }

  if (scene) {
    scene.add(root)
  }

  // Reusable primitive scalars — zero per-frame object allocations
  let lastWetness = -1

  function update(dt, time, wetness = 0, vehiclePositions = null) {
    const safeDt = dt > 0 ? (dt > 0.1 ? 0.1 : dt) : 0
    const safeTime = time || 0
    const w = wetness < 0 ? 0 : wetness > 1 ? 1 : wetness

    // 1. Modulate road wetness response (only mutating when value meaningfully changes)
    if (Math.abs(w - lastWetness) > 0.002) {
      lastWetness = w
      // As road gets wet, drop overall roughness multiplier so puddle basins hit ~0.06 mirror sheen
      roadMat.roughness = 0.96 - w * 0.42
      roadMat.metalness = 0.05 + w * 0.24
      roadMat.envMapIntensity = 1.05 + w * 1.35
      // Subtle porous asphalt darkening when wet
      const shade = 1 - w * 0.34
      roadMat.color.setRGB(shade, shade, shade)
    }

    // 2. Spawn exhaust smoke / heat-haze puffs behind provided vehicle positions
    if (vehiclePositions && vehiclePositions.length > 0 && safeDt > 0) {
      spawnAccum += safeDt
      if (spawnAccum >= 0.11) {
        spawnAccum -= 0.11
        for (let i = 0; i < vehiclePositions.length; i++) {
          const vp = vehiclePositions[i]
          if (!vp) continue
          const px = vp.x !== undefined ? vp.x : 0
          const py = vp.y !== undefined ? vp.y : groundY(px, vp.z || 0) + 0.38
          const pz = vp.z !== undefined ? vp.z : 0
          const dx = vp.dirX !== undefined ? vp.dirX : 0
          const dz = vp.dirZ !== undefined ? vp.dirZ : 1
          spawnExhaust(
            px + (nextRand() - 0.5) * 0.14,
            py + 0.04,
            pz + (nextRand() - 0.5) * 0.14,
            dx,
            dz,
          )
        }
      }
    }

    // Advance active pooled particles (zero allocations)
    for (let i = 0; i < POOL_SIZE; i++) {
      const p = pool[i]
      if (!p.active) continue
      p.age += safeDt
      if (p.age >= p.life) {
        p.active = false
        p.sprite.visible = false
        continue
      }
      const t = p.age / p.life
      const sway = Math.sin(safeTime * 1.8 + p.phase) * 0.24 * safeDt
      const sp = p.sprite
      sp.position.x += p.vx * safeDt + sway
      sp.position.y += p.vy * safeDt
      sp.position.z += p.vz * safeDt
      const s = p.baseScale + p.growScale * t
      sp.scale.set(s, s, 1)
      p.mat.rotation += p.spin * safeDt

      // Smooth fade-in then long soft fade-out
      const fadeIn = t < 0.18 ? t / 0.18 : 1
      const fadeOut = (1 - t) * (1 - t)
      p.mat.opacity = p.startOpacity * fadeIn * fadeOut
    }

    // 3. Soft golden-hour god-ray breathing (dampened smoothly when wet/overcast)
    const dryFactor = 1 - w * 0.65
    for (let i = 0; i < rays.length; i++) {
      const r = rays[i]
      const pulse = 0.82 + 0.18 * Math.sin(safeTime * 0.55 + r.phase)
      r.mat.opacity = r.baseOpacity * pulse * dryFactor
    }
  }

  function dispose() {
    if (root.parent) root.parent.remove(root)
    roadGeo.dispose()
    roadMat.dispose()
    roadTex.map.dispose()
    roadTex.roughnessMap.dispose()
    roadTex.normalMap.dispose()

    for (let i = 0; i < pool.length; i++) {
      pool[i].mat.dispose()
    }
    smokeTex.dispose()
    hazeTex.dispose()

    for (let i = 0; i < rays.length; i++) {
      rays[i].geo.dispose()
      rays[i].mat.dispose()
    }
    godRayTex.dispose()
  }

  return { root, update, dispose }
}
