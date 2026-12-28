import * as T from 'three'

/**
 * MonsterVisualPolish — Procedural Canvas2D PBR texture upgrades for monsters & bosses.
 * Zero external URLs, zero THREE.PointLights, 100% null-safe & idempotent.
 *
 * Texture sets generated once per call (shared across matching monster archetypes):
 *  1. Obsidian Fur / Shadow Scale (Shadow Wolves, Lycagon)
 *     - bumpMap: directional fur tufts layered over diamond shadow-scale ridges
 *     - roughnessMap: matte dark crevices vs sleek scale sheen
 *     - emissiveMap: subtle crimson/violet vein tracery
 *  2. Cracked Ancient Stone / Moss-Rune (Crystal Golems, Elder Moss-Back Boar)
 *     - bumpMap: high-contrast fracture cracks, chisel grain & mossy clumps
 *     - roughnessMap: damp moss crevices vs worn stone flats
 *     - emissiveMap: subtle moss-emerald / amber fracture rune sheen
 *  3. Bioluminescent Abyssal Carapace (Abyssal Tide Weaver)
 *     - bumpMap: interlocking chitinous plates & fluted marine ribs
 *     - roughnessMap: slick wet specular carapace vs matte joints
 *     - emissiveMap: cyan-teal bioluminescent seam network
 */

const TEX_SIZE = 256
const TAG_KEY = '__monsterPBRApplied'

function mulberry32(seed) {
  let a = seed >>> 0
  return function rand() {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

function hash2(ix, iy, px, py) {
  const x = ((ix % px) + px) % px
  const y = ((iy % py) + py) % py
  let n = (x * 374761393 + y * 668265263) ^ 0x5bf03635
  n = Math.imul(n ^ (n >>> 13), 1274126177)
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296
}

function tileNoise(u, v, fx, fy) {
  const x = u * fx
  const y = v * fy
  const ix = Math.floor(x)
  const iy = Math.floor(y)
  const tx = x - ix
  const ty = y - iy
  const sx = tx * tx * (3 - 2 * tx)
  const sy = ty * ty * (3 - 2 * ty)
  const n00 = hash2(ix, iy, fx, fy)
  const n10 = hash2(ix + 1, iy, fx, fy)
  const n01 = hash2(ix, iy + 1, fx, fy)
  const n11 = hash2(ix + 1, iy + 1, fx, fy)
  return (n00 + (n10 - n00) * sx) * (1 - sy) + (n01 + (n11 - n01) * sx) * sy
}

function tileFbm(u, v, baseFreq, octaves = 4) {
  let sum = 0
  let amp = 0.5
  let norm = 0
  let f = baseFreq
  for (let i = 0; i < octaves; i++) {
    sum += tileNoise(u, v, f, f) * amp
    norm += amp
    f *= 2
    amp *= 0.5
  }
  return sum / (norm || 1)
}

function clamp01(x) {
  return x < 0 ? 0 : x > 1 ? 1 : x
}

function makeCanvas(size = TEX_SIZE) {
  if (typeof document === 'undefined' || !document.createElement) return null
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  return c
}

function finishTexture(canvas, { colorSpace = T.NoColorSpace, repeatX = 2, repeatY = 2 } = {}) {
  const tex = new T.CanvasTexture(canvas)
  tex.wrapS = T.RepeatWrapping
  tex.wrapT = T.RepeatWrapping
  tex.repeat.set(repeatX, repeatY)
  tex.colorSpace = colorSpace
  tex.needsUpdate = true
  return tex
}

/**
 * Tileable Voronoi edge distance (F2 - F1) for cracks, stone plates & carapace seams.
 */
function voronoiEdge(u, v, cells, jitter = 0.78) {
  const x = u * cells
  const y = v * cells
  const cx = Math.floor(x)
  const cy = Math.floor(y)
  let f1 = 1e9
  let f2 = 1e9
  for (let oy = -1; oy <= 1; oy++) {
    for (let ox = -1; ox <= 1; ox++) {
      const nx = cx + ox
      const ny = cy + oy
      const jx = (hash2(nx, ny, cells, cells) - 0.5) * jitter
      const jy = (hash2(nx + 17, ny + 31, cells, cells) - 0.5) * jitter
      const dx = nx + 0.5 + jx - x
      const dy = ny + 0.5 + jy - y
      const d = Math.hypot(dx, dy)
      if (d < f1) {
        f2 = f1
        f1 = d
      } else if (d < f2) {
        f2 = d
      }
    }
  }
  return { f1, f2, edge: f2 - f1 }
}

/**
 * 1. Obsidian Fur / Shadow Scale PBR set (Shadow Wolves & Lycagon).
 */
function createObsidianFurSet() {
  const bCanvas = makeCanvas()
  const rCanvas = makeCanvas()
  const eCanvas = makeCanvas()
  if (!bCanvas || !rCanvas || !eCanvas) return null

  const bCtx = bCanvas.getContext('2d')
  const rCtx = rCanvas.getContext('2d')
  const eCtx = eCanvas.getContext('2d')
  if (!bCtx || !rCtx || !eCtx) return null

  const bImg = bCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const eImg = eCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const rand = mulberry32(0x19ca600d)

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE
      const p = (y * TEX_SIZE + x) * 4

      // Directional fur strands flowing down v
      const strandWarp = tileNoise(u, v, 8, 4) * 0.08
      const furStrands = tileNoise(u + strandWarp, v, 42, 8)
      const furMicro = tileNoise(u, v, 64, 16)

      // Overlapping diamond shadow-scale pattern
      const su = (u * 8) % 1
      const row = Math.floor(v * 8)
      const suShift = (su + (row & 1) * 0.5) % 1
      const sv = (v * 8) % 1
      const scaleDist = Math.abs(suShift - 0.5) * 2.0 + Math.abs(sv - 0.5) * 2.0
      const scaleRidge = clamp01(1.0 - Math.abs(scaleDist - 0.88) * 6.5)
      const scaleBody = clamp01(1.0 - scaleDist * 0.72)

      // Subtle shadow vein mask (concentrated along scale seams + organic warp)
      const veinNoise = tileFbm(u, v, 6, 3)
      const veinMask = clamp01(scaleRidge * (0.45 + 0.55 * veinNoise) - 0.28) * 1.45

      const noise = (rand() - 0.5) * 0.06
      const bump = clamp01(0.18 + furStrands * 0.42 + furMicro * 0.16 + scaleBody * 0.24 - scaleRidge * 0.22 + noise)
      const rough = clamp01(0.86 - scaleBody * 0.34 - furStrands * 0.14 + scaleRidge * 0.1 + noise)

      const bv = Math.round(bump * 255)
      bImg.data[p] = bv
      bImg.data[p + 1] = bv
      bImg.data[p + 2] = bv
      bImg.data[p + 3] = 255

      const rv = Math.round(rough * 255)
      rImg.data[p] = rv
      rImg.data[p + 1] = rv
      rImg.data[p + 2] = rv
      rImg.data[p + 3] = 255

      // Crimson-violet shadow vein sheen in emissive map
      const crimson = clamp01(veinNoise * 1.2)
      eImg.data[p] = Math.round(veinMask * (185 + 65 * crimson))
      eImg.data[p + 1] = Math.round(veinMask * (24 + 28 * (1 - crimson)))
      eImg.data[p + 2] = Math.round(veinMask * (145 + 95 * (1 - crimson)))
      eImg.data[p + 3] = 255
    }
  }

  bCtx.putImageData(bImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)
  eCtx.putImageData(eImg, 0, 0)

  return {
    bumpMap: finishTexture(bCanvas, { repeatX: 2, repeatY: 2 }),
    roughnessMap: finishTexture(rCanvas, { repeatX: 2, repeatY: 2 }),
    emissiveMap: finishTexture(eCanvas, { colorSpace: T.SRGBColorSpace, repeatX: 2, repeatY: 2 }),
    bumpScale: 0.085,
    emissiveHex: 0xc02678,
    emissiveIntensity: 0.42,
  }
}

/**
 * 2. Cracked Ancient Stone / Moss-Rune PBR set (Crystal Golems & Elder Moss-Back Boar).
 */
function createAncientStoneSet() {
  const bCanvas = makeCanvas()
  const rCanvas = makeCanvas()
  const eCanvas = makeCanvas()
  if (!bCanvas || !rCanvas || !eCanvas) return null

  const bCtx = bCanvas.getContext('2d')
  const rCtx = rCanvas.getContext('2d')
  const eCtx = eCanvas.getContext('2d')
  if (!bCtx || !rCtx || !eCtx) return null

  const bImg = bCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const eImg = eCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const rand = mulberry32(0x5704e80a)

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE
      const p = (y * TEX_SIZE + x) * 4

      const macro = tileFbm(u, v, 5, 4)
      const grain = tileNoise(u, v, 32, 32)
      const warpU = u + (macro - 0.5) * 0.045
      const warpV = v + (grain - 0.5) * 0.025

      const cell = voronoiEdge(warpU, warpV, 6, 0.85)
      const subCell = voronoiEdge(u, v, 12, 0.7)
      const majorCrack = clamp01(1.0 - cell.edge * 13.0)
      const fineCrack = clamp01(1.0 - subCell.edge * 18.0) * 0.55
      const crack = clamp01(Math.max(majorCrack, fineCrack))

      // Mossy clumps settling in cracks and low pockets
      const mossMask = clamp01((macro - 0.42) * 2.2 + crack * 0.35)
      const chip = (rand() - 0.5) * 0.08

      // High-contrast bump: raised beveled stone blocks, deep fracture fissures
      const bump = clamp01(0.68 + grain * 0.18 + (macro - 0.5) * 0.22 - crack * 0.72 + chip)
      // Roughness: matte damp moss & cracks vs slightly worn stone faces
      const rough = clamp01(0.64 + mossMask * 0.26 + crack * 0.24 - grain * 0.08)

      const bv = Math.round(bump * 255)
      bImg.data[p] = bv
      bImg.data[p + 1] = bv
      bImg.data[p + 2] = bv
      bImg.data[p + 3] = 255

      const rv = Math.round(rough * 255)
      rImg.data[p] = rv
      rImg.data[p + 1] = rv
      rImg.data[p + 2] = rv
      rImg.data[p + 3] = 255

      // Faint rune glow inside deep major cracks
      const runePulse = clamp01(majorCrack * majorCrack * (0.45 + 0.55 * tileNoise(u, v, 10, 10)))
      eImg.data[p] = Math.round(runePulse * 115)
      eImg.data[p + 1] = Math.round(runePulse * 225)
      eImg.data[p + 2] = Math.round(runePulse * 110)
      eImg.data[p + 3] = 255
    }
  }

  bCtx.putImageData(bImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)
  eCtx.putImageData(eImg, 0, 0)

  // Subtle carved geometric moss-rune sigils on bump & emissive
  bCtx.save()
  eCtx.save()
  bCtx.strokeStyle = 'rgba(20, 20, 20, 0.75)'
  eCtx.strokeStyle = 'rgba(98, 230, 107, 0.65)'
  bCtx.lineWidth = 2.5
  eCtx.lineWidth = 1.6
  for (let i = 0; i < 4; i++) {
    const cx = ((i * 67 + 42) % (TEX_SIZE - 48)) + 24
    const cy = ((i * 93 + 50) % (TEX_SIZE - 48)) + 24
    const r = 14 + (i % 2) * 5
    bCtx.beginPath()
    eCtx.beginPath()
    bCtx.moveTo(cx, cy - r)
    bCtx.lineTo(cx + r * 0.75, cy)
    bCtx.lineTo(cx, cy + r)
    bCtx.lineTo(cx - r * 0.75, cy)
    bCtx.closePath()
    bCtx.stroke()
    eCtx.moveTo(cx, cy - r)
    eCtx.lineTo(cx + r * 0.75, cy)
    eCtx.lineTo(cx, cy + r)
    eCtx.lineTo(cx - r * 0.75, cy)
    eCtx.closePath()
    eCtx.stroke()
  }
  bCtx.restore()
  eCtx.restore()

  return {
    bumpMap: finishTexture(bCanvas, { repeatX: 2, repeatY: 2 }),
    roughnessMap: finishTexture(rCanvas, { repeatX: 2, repeatY: 2 }),
    emissiveMap: finishTexture(eCanvas, { colorSpace: T.SRGBColorSpace, repeatX: 2, repeatY: 2 }),
    bumpScale: 0.12,
    emissiveHex: 0x4cd964,
    emissiveIntensity: 0.34,
  }
}

/**
 * 3. Bioluminescent Abyssal Carapace PBR set (Abyssal Tide Weaver).
 */
function createAbyssalCarapaceSet() {
  const bCanvas = makeCanvas()
  const rCanvas = makeCanvas()
  const eCanvas = makeCanvas()
  if (!bCanvas || !rCanvas || !eCanvas) return null

  const bCtx = bCanvas.getContext('2d')
  const rCtx = rCanvas.getContext('2d')
  const eCtx = eCanvas.getContext('2d')
  if (!bCtx || !rCtx || !eCtx) return null

  const bImg = bCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const rImg = rCtx.createImageData(TEX_SIZE, TEX_SIZE)
  const eImg = eCtx.createImageData(TEX_SIZE, TEX_SIZE)

  for (let y = 0; y < TEX_SIZE; y++) {
    const v = y / TEX_SIZE
    for (let x = 0; x < TEX_SIZE; x++) {
      const u = x / TEX_SIZE
      const p = (y * TEX_SIZE + x) * 4

      // Interlocking chitin plates + marine fluted ribs
      const cell = voronoiEdge(u, v, 7, 0.62)
      const seam = clamp01(1.0 - cell.edge * 12.0)
      const rib = 0.5 + 0.5 * Math.sin((u * 28 + tileNoise(u, v, 6, 6) * 1.6) * Math.PI * 2)
      const detail = tileFbm(u, v, 8, 3)

      // Smooth curved glossy plates separated by recessed matte joints
      const bump = clamp01(0.62 + rib * 0.14 + (detail - 0.5) * 0.12 - seam * 0.58)
      // Slick wet specular carapace (0.14..0.30) with rougher seams (0.68)
      const rough = clamp01(0.16 + seam * 0.52 + (1 - rib) * 0.08 + detail * 0.06)

      // Bioluminescent cyan-teal veins pulsing along seams and sparse dots
      const nodeNoise = tileNoise(u, v, 14, 14)
      const bio = clamp01(seam * (0.45 + 0.75 * nodeNoise))

      const bv = Math.round(bump * 255)
      bImg.data[p] = bv
      bImg.data[p + 1] = bv
      bImg.data[p + 2] = bv
      bImg.data[p + 3] = 255

      const rv = Math.round(rough * 255)
      rImg.data[p] = rv
      rImg.data[p + 1] = rv
      rImg.data[p + 2] = rv
      rImg.data[p + 3] = 255

      eImg.data[p] = Math.round(bio * 36)
      eImg.data[p + 1] = Math.round(bio * 218)
      eImg.data[p + 2] = Math.round(bio * 245)
      eImg.data[p + 3] = 255
    }
  }

  bCtx.putImageData(bImg, 0, 0)
  rCtx.putImageData(rImg, 0, 0)
  eCtx.putImageData(eImg, 0, 0)

  return {
    bumpMap: finishTexture(bCanvas, { repeatX: 2, repeatY: 2 }),
    roughnessMap: finishTexture(rCanvas, { repeatX: 2, repeatY: 2 }),
    emissiveMap: finishTexture(eCanvas, { colorSpace: T.SRGBColorSpace, repeatX: 2, repeatY: 2 }),
    bumpScale: 0.095,
    emissiveHex: 0x22d3ee,
    emissiveIntensity: 0.55,
  }
}

function isUpgradeableMaterial(mat, { skipBright = false } = {}) {
  if (!mat || !mat.isMaterial) return false
  if (mat.userData?.[TAG_KEY]) return false
  if (!mat.isMeshStandardMaterial && !mat.isMeshPhysicalMaterial) return false
  // Skip transparent rings/auras/clones/effects
  if (mat.transparent && (mat.opacity ?? 1) < 0.95) return false
  // Preserve dedicated emissive glows (eyes, cores, blades, fins, runes, visors)
  if ((mat.emissiveIntensity ?? 0) >= 1.2) return false
  // Optionally preserve bright ivory tusks on Elder Moss-Back Boar
  if (skipBright && mat.color) {
    const lum = mat.color.r * 0.299 + mat.color.g * 0.587 + mat.color.b * 0.114
    if (lum > 0.72) return false
  }
  return true
}

function applySetToMaterial(mat, set, opts = {}) {
  if (!isUpgradeableMaterial(mat, opts) || !set) return false

  mat.bumpMap = set.bumpMap
  mat.bumpScale = opts.bumpScale ?? set.bumpScale
  mat.roughnessMap = set.roughnessMap
  // Keep scalar roughness at 1.0 when roughnessMap drives the exact range,
  // unless caller wants a tighter glossy specular clamp (carapace).
  if (opts.roughness !== undefined) mat.roughness = opts.roughness
  else mat.roughness = 1.0

  if (set.emissiveMap && opts.useEmissive !== false) {
    mat.emissiveMap = set.emissiveMap
    if (mat.emissive && mat.emissive.setHex) {
      mat.emissive.setHex(opts.emissiveHex ?? set.emissiveHex)
    }
    mat.emissiveIntensity = opts.emissiveIntensity ?? set.emissiveIntensity
  }

  if (opts.metalness !== undefined && mat.metalness !== undefined) {
    mat.metalness = opts.metalness
  }

  mat.userData = mat.userData || {}
  mat.userData[TAG_KEY] = true
  mat.needsUpdate = true
  return true
}

function applySetToObject(root, set, opts = {}) {
  let count = 0
  if (!root || typeof root.traverse !== 'function' || !set) return count
  root.traverse((obj) => {
    if (!obj?.isMesh || !obj.material) return
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material]
    for (let i = 0; i < mats.length; i++) {
      if (applySetToMaterial(mats[i], set, opts)) count++
    }
  })
  return count
}

function disposeSet(set) {
  if (!set) return
  set.bumpMap?.dispose?.()
  set.roughnessMap?.dispose?.()
  set.emissiveMap?.dispose?.()
}

/**
 * Safely upgrades PBR materials on all existing monsters & bosses in `game`.
 * Null-safe, idempotent, zero external URLs, zero PointLights.
 *
 * @param {object} game
 * @returns {{ appliedCount: number, textures: object, dispose: () => void }}
 */
export function applyMonsterTextures(game) {
  let disposed = false
  let appliedCount = 0

  const emptyHandle = {
    appliedCount: 0,
    textures: {},
    dispose() {
      disposed = true
    },
  }

  if (!game) return emptyHandle

  const obsidianFur = createObsidianFurSet()
  const ancientStone = createAncientStoneSet()
  const abyssalCarapace = createAbyssalCarapaceSet()

  if (!obsidianFur && !ancientStone && !abyssalCarapace) return emptyHandle

  if(game.nightMonsters){
    game.nightMonsters.textureBeast=(mat,stone)=>applySetToMaterial(mat,stone?ancientStone:obsidianFur)
    game.nightMonsters.sharedMaps=[obsidianFur,ancientStone].flatMap(set=>
      set?[set.bumpMap,set.roughnessMap,set.emissiveMap]:[])
  }

  // 1. Night Monsters (Shadow Wolves & Crystal Golems)
  const nightMonsters = game.nightMonsters?.monsters
  if (Array.isArray(nightMonsters)) {
    for (let i = 0; i < nightMonsters.length; i++) {
      const m = nightMonsters[i]
      if (!m || !m.root || m.skeleton) continue
      if (m.kind === 'wolf') {
        appliedCount += applySetToObject(m.root, obsidianFur, {
          bumpScale: 0.085,
          emissiveHex: 0xff2c48,
          emissiveIntensity: 0.32,
        })
      } else {
        appliedCount += applySetToObject(m.root, ancientStone, {
          bumpScale: 0.125,
          emissiveHex: 0xffa624,
          emissiveIntensity: 0.28,
        })
      }
    }
  }

  // 2. Regional Bosses (Elder Moss-Back Boar & optional Tide Weaver)
  const regionalBosses = game.regionalBosses?.bosses
  if (Array.isArray(regionalBosses)) {
    for (let i = 0; i < regionalBosses.length; i++) {
      const b = regionalBosses[i]
      if (!b || !b.root) continue
      if (b.id === 'behemoth') {
        appliedCount += applySetToObject(b.root, ancientStone, {
          skipBright: true,
          bumpScale: 0.14,
          emissiveHex: 0x62e66b,
          emissiveIntensity: 0.36,
        })
      } else if (b.id === 'tideweaver') {
        appliedCount += applySetToObject(b.root, abyssalCarapace, {
          bumpScale: 0.095,
          roughness: 0.85,
          metalness: 0.62,
          emissiveHex: 0x38e8ff,
          emissiveIntensity: 0.45,
        })
      }
    }
  }

  // 3. Act 2 Climax Boss: Abyssal Tide Weaver
  const abyssal = game.abyssalBoss
  if (abyssal?.root) {
    if (abyssal.armorMat) {
      if (
        applySetToMaterial(abyssal.armorMat, abyssalCarapace, {
          bumpScale: 0.1,
          roughness: 0.72,
          metalness: 0.85,
          emissiveHex: 0x38e8ff,
          emissiveIntensity: 0.48,
        })
      ) {
        appliedCount++
      }
    }
    appliedCount += applySetToObject(abyssal.root, abyssalCarapace, {
      bumpScale: 0.09,
      roughness: 0.75,
      emissiveHex: 0x22d3ee,
      emissiveIntensity: 0.42,
    })
  }

  // 4. Act 3 Grand Finale Boss: Lycagon the Nightslayer
  const lycagon = game.lycagon
  if (lycagon?.root) {
    if (lycagon.furMat) {
      if (
        applySetToMaterial(lycagon.furMat, obsidianFur, {
          bumpScale: 0.11,
          emissiveHex: 0xd946ef,
          emissiveIntensity: 0.45,
        })
      ) {
        appliedCount++
      }
    }
    appliedCount += applySetToObject(lycagon.root, obsidianFur, {
      bumpScale: 0.095,
      emissiveHex: 0xd946ef,
      emissiveIntensity: 0.36,
    })
  }

  const textures = {
    obsidianFur,
    ancientStone,
    abyssalCarapace,
  }

  return {
    appliedCount,
    textures,
    dispose() {
      if (disposed) return
      disposed = true
      disposeSet(obsidianFur)
      disposeSet(ancientStone)
      disposeSet(abyssalCarapace)
    },
  }
}
