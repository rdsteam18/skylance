import * as T from 'three'
import { box, cyl, group, glow, PI, V } from '../core/kit.js'
import { floorAt } from './terrain.js'

export const BOSS_ARENAS = Object.freeze([
  { id: 'tombguard', name: 'Ancient Tombguard Ruins', x: -27, z: -366, color: 0xff5a36 },
  { id: 'behemoth', name: 'Sunken Timber Gorge', x: -96, z: -210, color: 0x62e66b },
  { id: 'tideweaver', name: 'Moonlit Sea Shrine', x: 88, z: -260, color: 0x38d9ff },
  { id: 'rabituza', name: 'Rabituza Sky Citadel', x: -85, z: -305, color: 0xd946ef },
])

/**
 * Builds visual arena landmarks for Sunken Timber Gorge, Moonlit Sea Shrine,
 * and the monumental Act 3 Rabituza Sky Citadel (with 3 destructible Eclipse
 * Seal Monoliths).
 */
export function buildRegionalArenas(scene) {
  const root = group(scene)
  const monoliths = []

  const addFlatRing = (parent, innerR, outerR, yPos, color, opacity = 0.45, segs = 36) => {
    const mesh = new T.Mesh(
      new T.RingGeometry(innerR, outerR, segs),
      new T.MeshBasicMaterial({
        color,
        side: T.DoubleSide,
        transparent: true,
        opacity,
        depthWrite: false,
      }),
    )
    mesh.rotation.x = -PI * 0.5
    mesh.position.y = yPos
    parent.add(mesh)
    return mesh
  }

  // Sunken Timber Gorge & Moonlit Sea Shrine
  for (const a of BOSS_ARENAS.slice(1, 3)) {
    const seaShrine = a.id === 'tideweaver'
    const y = seaShrine ? 0.2 : floorAt(a.x, a.z)
    const g = group(root, a.x, y, a.z)
    // Deep stone plinth so the shrine stays grounded into the seabed/slope
    cyl(g, 0x5c5358, 0, seaShrine ? -5.0 : -0.6, 0, 14.3, 15.8, seaShrine ? 10.0 : 1.8, 24)
    if (seaShrine) {
      // Decorative stone rim ring slightly above deck edge
      cyl(g, 0x3b4d5f, 0, -0.1, 0, 14.4, 14.4, 0.25, 24)
      // Glowing cyan water rings & inlaid shrine rune ring (zero PointLights)
      addFlatRing(g, 14.55, 15.15, -0.16, a.color, 0.55, 48)
      addFlatRing(g, 16.0, 16.45, -0.18, a.color, 0.28, 48)
      addFlatRing(g, 9.6, 10.2, 0.04, a.color, 0.42, 40)
      // Walkable stone causeway bridge connecting shrine south to mainland (z=-225)
      box(g, 0x5c5358, 0, -0.25, 23.5, 5.2, 0.5, 23)
      for (const pz of [16, 23.5, 31, 34.5]) {
        cyl(g, 0x45414c, -2.0, -5.0, pz, 0.45, 0.55, 10.0, 8)
        cyl(g, 0x45414c, 2.0, -5.0, pz, 0.45, 0.55, 10.0, 8)
      }
      for (const sx of [-2.4, 2.4]) {
        box(g, 0x3b4d5f, sx, 0.45, 23.5, 0.28, 0.9, 23)
        // Grounded lantern pedestals & caps (lantern sits flush on pedestal, zero floating)
        for (const pz of [15, 21, 27, 33]) {
          box(g, 0x45414c, sx, 1.05, pz, 0.42, 0.3, 0.42)
          box(g, glow(a.color, 2.2), sx, 1.37, pz, 0.32, 0.34, 0.32)
          box(g, 0x3b4d5f, sx, 1.6, pz, 0.44, 0.12, 0.44)
        }
      }
      // Shrine banners flanking the causeway entrance & mainland approach
      for (const pz of [12.3, 34.6]) {
        for (const sx of [-2.4, 2.4]) {
          cyl(g, 0x3b4d5f, sx, 2.1, pz, 0.08, 0.12, 4.4, 8)
          box(g, 0xd4a442, sx, 4.15, pz, 1.05, 0.1, 0.1)
          box(g, 0x165c7a, sx, 3.25, pz, 0.85, 1.65, 0.06)
          box(g, glow(a.color, 1.8), sx, 3.25, pz, 0.22, 1.25, 0.09)
        }
      }
    } else {
      // Subtle inlaid emerald rune circle on Sunken Timber Gorge stone plinth
      addFlatRing(g, 9.8, 10.45, 0.32, a.color, 0.36, 40)
    }
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * PI * 2
      const px = Math.sin(ang) * 13.5
      const pz = Math.cos(ang) * 13.5
      if (seaShrine && pz > 10) continue // keep causeway entrance clear
      // Grounded pillar base, shaft, protruding glowing rune collar, capstone & crystal finial
      cyl(g, 0x3b3844, px, seaShrine ? 0.18 : 0.42, pz, 0.95, 1.05, 0.4, 8)
      cyl(g, 0x45414c, px, 2.2, pz, 0.55, 0.85, 4.4, 8)
      cyl(g, glow(a.color, 2.4), px, 3.55, pz, 0.68, 0.72, 0.42, 8)
      box(g, 0x3b3844, px, 4.48, pz, 1.32, 0.22, 1.32)
      cyl(g, glow(a.color, 2.6), px, 4.86, pz, 0.1, 0.36, 0.56, 6)
    }
  }

  // Act 3 Landmark: Rabituza Sky Citadel (Stone & Gold Fortress + Eclipse Summit Arena)
  const cit = BOSS_ARENAS[3]
  const cy = floorAt(cit.x, cit.z) - 1.08
  const cg = group(root, cit.x, cy, cit.z)
  // Raised fortress courtyard & deep foundation plinth (zero floating corners)
  cyl(cg, 0x3c3844, 0, -0.5, 0, 22, 24.5, 3.0, 24)
  cyl(cg, 0xd4a442, 0, 1.02, 0, 18.2, 18.6, 0.12, 24)
  addFlatRing(cg, 11.1, 11.9, 1.11, 0xd946ef, 0.34, 48)
  // Monumental corner watchtowers & golden spires
  for (let i = 0; i < 6; i++) {
    const ang = (i / 6) * PI * 2
    const tx = Math.sin(ang) * 20.5
    const tz = Math.cos(ang) * 20.5
    box(cg, 0x2e2a36, tx, 4.0, tz, 3.2, 11.2, 3.2)
    // Protruding crossed glowing beacon bands visible on all 4 faces of each tower
    box(cg, glow(0xd946ef, 2.8), tx, 8.6, tz, 3.42, 1.4, 1.25)
    box(cg, glow(0xd946ef, 2.8), tx, 8.6, tz, 1.25, 1.4, 3.42)
    box(cg, 0x24202c, tx, 9.55, tz, 3.55, 0.34, 3.55)
    cyl(cg, 0xd4a442, tx, 11.35, tz, 0.18, 2.1, 3.4, 4).rotation.y = PI * 0.25
  }

  // 3 Destructible Eclipse Seal Monoliths inside the courtyard
  for (let i = 0; i < 3; i++) {
    const ang = (i / 3) * PI * 2 + 0.4
    const mx = cit.x + Math.sin(ang) * 11.5
    const mz = cit.z + Math.cos(ang) * 11.5
    const my = cy + 0.9
    const mg = group(root, mx, my, mz)
    // Grounded pedestal base + 4 corner struts framing an exposed glowing crystal core
    box(mg, 0x1e1a28, 0, 0.75, 0, 1.7, 1.5, 1.7)
    for (const sx of [-0.62, 0.62]) {
      for (const sz of [-0.62, 0.62]) {
        box(mg, 0x24202e, sx, 2.75, sz, 0.24, 2.6, 0.24)
      }
    }
    const core = box(mg, glow(0xff33aa, 3.4), 0, 2.75, 0, 0.98, 2.4, 0.98)
    box(mg, 0x1e1a28, 0, 4.25, 0, 1.6, 0.55, 1.6)
    cyl(mg, 0xd4a442, 0, 4.86, 0, 0.12, 0.85, 0.72, 4).rotation.y = PI * 0.25
    addFlatRing(mg, 1.35, 1.85, 0.22, 0xff33aa, 0.48, 24)
    monoliths.push({
      id: 'monolith_' + i,
      root: mg,
      core,
      pos: V(mx, my, mz),
      hp: 40,
      broken: false,
    })
  }

  return { root, monoliths }
}
