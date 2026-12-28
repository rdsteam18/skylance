import * as T from 'three'
import { canvas, group, random, PI } from '../core/kit.js'
import { gust } from '../shaders/surfaces.js'
import { floorAt } from '../world/terrain.js'

let sharedLeafTex = null
function getAlphaLeafCardTexture() {
  if (sharedLeafTex) return sharedLeafTex
  sharedLeafTex = canvas(128, 128, (c, w, h) => {
    c.clearRect(0, 0, w, h)
    const r = random(717)
    // Cluster of serrated leaves with central veins
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * PI * 2 + r(-0.2, 0.2)
      const dist = r(10, 34)
      const lx = w * 0.5 + Math.cos(a) * dist
      const ly = h * 0.5 + Math.sin(a) * dist
      c.save()
      c.translate(lx, ly)
      c.rotate(a)
      c.fillStyle = i % 3 === 0 ? '#5c8c38' : i % 3 === 1 ? '#78a83b' : '#b8b83a'
      c.beginPath()
      c.ellipse(0, 0, r(18, 28), r(8, 13), 0, 0, PI * 2)
      c.fill()
      c.strokeStyle = 'rgba(40,60,20,0.45)'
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

/**
 * Generates multi-species branching trees with dense alpha-tested leaf cluster
 * cards (Oak, Cedar/Pine, Coastal Palm/Cypress) — zero blocky cones or spheres.
 */
export function buildHeroTrees(scene) {
  const leafTex = getAlphaLeafCardTexture()
  const barkMat = new T.MeshStandardMaterial({ color: 0x56392c, roughness: 0.92 })
  const oakMat = gust(
    new T.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.45,
      side: T.DoubleSide,
      color: 0xffd17a,
      roughness: 0.78,
    }),
  )
  const pineMat = gust(
    new T.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.45,
      side: T.DoubleSide,
      color: 0x62965c,
      roughness: 0.82,
    }),
  )
  const palmMat = gust(
    new T.MeshStandardMaterial({
      map: leafTex,
      alphaTest: 0.45,
      side: T.DoubleSide,
      color: 0x80bd60,
      roughness: 0.75,
    }),
  )

  const cardGeo = new T.PlaneGeometry(3.2, 3.2)
  const root = group(scene)

  function spawnTree(x, z, species = 'oak', scale = 1) {
    const y = floorAt(x, z)
    const g = group(root, x, y, z)
    g.scale.setScalar(scale)

    const h = species === 'pine' ? 7.8 : species === 'palm' ? 6.8 : 5.4
    const trunk = new T.Mesh(new T.CylinderGeometry(0.14, 0.38, h, 8), barkMat)
    trunk.position.y = h * 0.5
    trunk.castShadow = trunk.receiveShadow = true
    g.add(trunk)

    const mat = species === 'pine' ? pineMat : species === 'palm' ? palmMat : oakMat
    const layers = species === 'pine' ? 6 : 5
    for (let i = 0; i < layers; i++) {
      const card = new T.Mesh(cardGeo, mat)
      const ratio = i / layers
      card.position.set(
        Math.sin(i * 2.1) * (species === 'pine' ? 0.5 : 1.15),
        h * (species === 'pine' ? 0.48 + ratio * 0.52 : 0.72 + ratio * 0.3),
        Math.cos(i * 2.1) * (species === 'pine' ? 0.5 : 1.15),
      )
      card.rotation.set(-0.35 + ratio * 0.25, i * 1.1, 0)
      card.scale.setScalar(species === 'pine' ? 1.4 - ratio * 0.75 : 1.25 - ratio * 0.2)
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
  ]) spawnTree(x, z, 'oak', s)

  // Aetherwind Tall Pines / Cedars
  for (const [x, z, s] of [
    [-82, -124, 1.3],
    [-64, -122, 1.15],
    [-84, -148, 1.25],
    [-60, -145, 1.2],
  ]) spawnTree(x, z, 'pine', s)

  // Tidewatch Coastal Palms / Cypress
  for (const [x, z, s] of [
    [58, -74, 1.05],
    [76, -72, 1.15],
    [58, -98, 1.1],
    [76, -98, 1.0],
  ]) spawnTree(x, z, 'palm', s)

  return root
}
