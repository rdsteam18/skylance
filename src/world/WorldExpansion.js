import * as T from 'three'
import { box, cyl, group, glow, PI } from '../core/kit.js'
import { floorAt } from './terrain.js'

export const BOSS_ARENAS = Object.freeze([
  { id: 'tombguard', name: 'Ancient Tombguard Ruins', x: -27, z: -366, color: 0xff5a36 },
  { id: 'behemoth', name: 'Sunken Timber Gorge', x: -96, z: -210, color: 0x62e66b },
  { id: 'tideweaver', name: 'Moonlit Sea Shrine', x: 88, z: -260, color: 0x38d9ff },
])

/**
 * Builds visual arena landmarks for the two new regional Boss Arenas
 * (Sunken Timber Gorge & Moonlit Sea Shrine).
 */
export function buildRegionalArenas(scene) {
  const root = group(scene)
  for (const a of BOSS_ARENAS.slice(1)) {
    const y = floorAt(a.x, a.z)
    const g = group(root, a.x, y, a.z)
    // Stone ring dais
    cyl(g, 0x5c5358, 0, 0.15, 0, 14, 14.5, 0.3, 24)
    for (let i = 0; i < 8; i++) {
      const ang = (i / 8) * PI * 2
      const px = Math.sin(ang) * 13.5
      const pz = Math.cos(ang) * 13.5
      cyl(g, 0x45414c, px, 2.2, pz, 0.55, 0.85, 4.4, 8)
      box(g, glow(a.color, 2.4), px, 3.6, pz, 0.32, 0.85, 0.32)
    }
  }
  return root
}
