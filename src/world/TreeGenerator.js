import * as T from 'three'
import { canvas, group, random, PI, hypot, abs } from '../core/kit.js'
import { gust } from '../shaders/surfaces.js'
import { floorAt, ground } from '../world/terrain.js'
import { road, rail } from '../world/layout.js'

let sharedLeafTex = null
let sharedWillowTex = null
function getAlphaLeafCardTexture() {
  if (sharedLeafTex) return sharedLeafTex
  sharedLeafTex = canvas(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    const r = random(717)
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * PI * 2 + r(-0.2, 0.2)
      const dist = r(8, 34)
      const lx = w * 0.5 + Math.cos(a) * dist
      const ly = h * 0.5 + Math.sin(a) * dist
      c.save()
      c.translate(lx, ly)
      c.rotate(a)
      c.fillStyle = i % 3 === 0 ? '#558732' : i % 3 === 1 ? '#72a83c' : '#c0bc3e'
      c.beginPath()
      c.ellipse(0, 0, r(18, 28), r(8, 13), 0, 0, PI * 2)
      c.fill()
      c.strokeStyle = 'rgba(34,54,18,0.45)'
      c.lineWidth = 1.5
      c.beginPath()
      c.moveTo(-18, 0)
      c.lineTo(18, 0)
      c.stroke()
      c.restore()
    }
  })
  return sharedLeafTex
}

function getWillowCurtainTexture() {
  if (sharedWillowTex) return sharedWillowTex
  sharedWillowTex = canvas(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    const r = random(919)
    for (let s = 0; s < 14; s++) {
      const sx = 12 + (s / 13) * (w - 24) + r(-3, 3)
      c.strokeStyle = s % 2 ? '#4d823b' : '#6ea447'
      c.lineWidth = 2.4
      c.beginPath()
      c.moveTo(sx, 2)
      c.quadraticCurveTo(sx + r(-6, 6), h * 0.5, sx + r(-8, 8), h - r(4, 24))
      c.stroke()
      for (let y = 12; y < h - 14; y += 14) {
        c.fillStyle = y % 28 === 0 ? '#5fa047' : '#80bd54'
        c.beginPath()
        c.ellipse(sx + r(-4, 4), y, 4.5, 9, r(-0.3, 0.3), 0, PI * 2)
        c.fill()
      }
    }
  })
  return sharedWillowTex
}

/**
 * Generates multi-species branching trees with flared root bases, forked limbs,
 * and alpha-tested foliage cards:
 *   - 'oak'    (golden-warm broadleaf oak)
 *   - 'pine'   (tall alpine cedar/pine)
 *   - 'palm'   (coastal palm/cypress)
 *   - 'willow' (drooping emerald lakeside willow framing Emerald/Azure Lakes & Silver River)
 */
export function buildHeroTrees(scene, { mobile = false } = {}) {
  const leafTex = mobile ? null : getAlphaLeafCardTexture()
  const willowTex = mobile ? null : getWillowCurtainTexture()
  const barkMat = new T.MeshStandardMaterial({ color: 0x56392c, roughness: 0.92 })
  const rootMat = new T.MeshStandardMaterial({ color: 0x452d22, roughness: 0.95 })
  const oakMat = gust(
    mobile
      ? new T.MeshStandardMaterial({ color: 0xc99c3c, roughness: 0.85, transparent: false, alphaTest: 0 })
      : new T.MeshStandardMaterial({ map: leafTex, alphaTest: 0.44, side: T.DoubleSide, color: 0xffd27a, roughness: 0.78 }),
  )
  const pineMat = gust(
    mobile
      ? new T.MeshStandardMaterial({ color: 0x427042, roughness: 0.88, transparent: false, alphaTest: 0 })
      : new T.MeshStandardMaterial({ map: leafTex, alphaTest: 0.44, side: T.DoubleSide, color: 0x5a9156, roughness: 0.82 }),
  )
  const palmMat = gust(
    mobile
      ? new T.MeshStandardMaterial({ color: 0x6ba64c, roughness: 0.85, transparent: false, alphaTest: 0 })
      : new T.MeshStandardMaterial({ map: leafTex, alphaTest: 0.44, side: T.DoubleSide, color: 0x80bd60, roughness: 0.75 }),
  )
  const willowMat = gust(
    mobile
      ? new T.MeshStandardMaterial({ color: 0x74b856, roughness: 0.86, transparent: false, alphaTest: 0 })
      : new T.MeshStandardMaterial({ map: willowTex, alphaTest: 0.36, side: T.DoubleSide, color: 0x9ae072, roughness: 0.76 }),
  )

  const cardGeo = new T.PlaneGeometry(3.4, 3.4)
  const frondGeo = new T.PlaneGeometry(2.8, 3.6)
  const railPts = rail.getSpacedPoints(120)
  const root = group(scene)
  root.name = 'HeroTrees'

  function isClear(x, z) {
    if (ground(x, z) < -0.55) return false
    if (abs(x - road(z)) < 8.5) return false
    if (abs(x + 220) < 96 && abs(z + 30) < 96) return false
    if (abs(x + 220) < 74 && abs(z + 220) < 78) return false
    if (hypot(x + 85, z + 305) < 28) return false
    for (let i = 0; i < railPts.length; i++) {
      if (hypot(x - railPts[i].x, z - railPts[i].z) < 6.5) return false
    }
    return true
  }

  function spawnTree(x, z, species = 'oak', scale = 1, force = false) {
    if (!force && !isClear(x, z)) return
    const y = floorAt(x, z)
    if (y < -0.6) return
    const g = group(root, x, y, z)
    g.scale.setScalar(scale)

    const h = species === 'pine' ? 8.2 : species === 'palm' ? 7.2 : species === 'willow' ? 6.0 : 5.6
    // Main trunk + flared roots
    const trunk = new T.Mesh(new T.CylinderGeometry(0.14, 0.42, h, 8), barkMat)
    trunk.position.y = h * 0.5 - 0.1
    trunk.castShadow = trunk.receiveShadow = true
    if (species === 'palm') trunk.rotation.z = 0.14
    g.add(trunk)
    for (let rIdx = 0; rIdx < 3; rIdx++) {
      const a = (rIdx / 3) * PI * 2 + 0.4
      const buttress = new T.Mesh(new T.CylinderGeometry(0.08, 0.24, 1.3, 6), rootMat)
      buttress.position.set(Math.cos(a) * 0.28, 0.35, Math.sin(a) * 0.28)
      buttress.rotation.z = -Math.cos(a) * 0.55
      buttress.rotation.x = Math.sin(a) * 0.55
      g.add(buttress)
    }

    // Forked upper branches for oak & willow
    if (species === 'oak' || species === 'willow') {
      for (let b = 0; b < 3; b++) {
        const a = (b / 3) * PI * 2 + 0.9
        const limb = new T.Mesh(new T.CylinderGeometry(0.07, 0.15, 2.4, 6), barkMat)
        limb.position.set(Math.cos(a) * 0.65, h * 0.72, Math.sin(a) * 0.65)
        limb.rotation.z = -Math.cos(a) * 0.72
        limb.rotation.x = Math.sin(a) * 0.72
        g.add(limb)
      }
    }

    const mat = species === 'pine' ? pineMat : species === 'palm' ? palmMat : species === 'willow' ? willowMat : oakMat
    const geo = species === 'willow' ? frondGeo : cardGeo
    const layers = species === 'pine' ? 7 : 6
    for (let i = 0; i < layers; i++) {
      const card = new T.Mesh(geo, mat)
      const ratio = i / layers
      if (species === 'willow') {
        const a = (i / layers) * PI * 2
        card.position.set(Math.cos(a) * 1.45, h * 0.62, Math.sin(a) * 1.45)
        card.rotation.set(0.08, a + PI * 0.5, 0)
        card.scale.set(1.15, 1.35, 1)
      } else {
        card.position.set(
          Math.sin(i * 2.15) * (species === 'pine' ? 0.45 : species === 'palm' ? 0.95 : 1.25),
          h * (species === 'pine' ? 0.44 + ratio * 0.56 : species === 'palm' ? 0.86 + ratio * 0.14 : 0.70 + ratio * 0.30),
          Math.cos(i * 2.15) * (species === 'pine' ? 0.45 : species === 'palm' ? 0.95 : 1.25),
        )
        card.rotation.set(species === 'palm' ? -0.58 + ratio * 0.18 : -0.35 + ratio * 0.25, i * 1.15, 0)
        card.scale.setScalar(species === 'pine' ? 1.45 - ratio * 0.8 : 1.28 - ratio * 0.18)
      }
      card.castShadow = false
      g.add(card)
    }
  }

  // Firstia Golden Plains Broadleaf Oaks
  for (const [x, z, s] of [
    [-22, 68, 1.1],
    [22, 62, 1.2],
    [-24, 86, 1.0],
    [20, 44, 1.15],
    [-46, 86, 1.25],
    [44, 68, 1.15],
  ]) spawnTree(x, z, 'oak', s, true)

  // Aetherwind Tall Pines / Cedars
  for (const [x, z, s] of [
    [-82, -124, 1.3],
    [-64, -122, 1.15],
    [-84, -148, 1.25],
    [-60, -145, 1.2],
    [-98, -116, 1.15],
    [-54, -158, 1.2],
  ]) spawnTree(x, z, 'pine', s)

  // Tidewatch Coastal Palms / Cypress
  for (const [x, z, s] of [
    [58, -74, 1.05],
    [76, -72, 1.15],
    [58, -98, 1.1],
    [76, -98, 1.0],
    [104, -76, 1.18],
    [114, -96, 1.22],
  ]) spawnTree(x, z, 'palm', s)

  // Scenic Lakeside Willows framing Emerald Lake (-56, -54)
  for (const [x, z, s] of [
    [-80, -48, 1.2],
    [-76, -68, 1.1],
    [-34, -46, 1.25],
    [-42, -70, 1.15],
    [-64, -36, 1.05],
  ]) spawnTree(x, z, 'willow', s)

  // Lakeside Willows & Coastal Oaks framing Azure Lake (48, -18) & Silver River banks
  for (const [x, z, s] of [
    [28, -14, 1.2],
    [34, -34, 1.15],
    [60, -2, 1.1],
    [78, -8, 1.05],
    [108, -12, 1.1],
    [116, -38, 1.2],
  ]) spawnTree(x, z, 'willow', s)

  // Castle Approach Avenues (outside moat apron)
  for (const [x, z, s] of [
    [-236, -138, 1.25],
    [-204, -138, 1.25],
    [-296, -210, 1.2],
    [-144, -210, 1.2],
  ]) spawnTree(x, z, 'oak', s)

  return root
}
