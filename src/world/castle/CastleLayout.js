// src/world/castle/CastleLayout.js
// Single authoritative layout table matching castle_map.png (metres, +Z = south toward village).
// Placed north of the 31-house Village at (-220, -220) to stay 100% clear of the Iron Rail line.

export const CASTLE_ORIGIN = Object.freeze({ x: -220, z: -220 })

export const MOAT = Object.freeze({ x0: -63, x1: 63, z0: -68, z1: 68, width: 10, depth: 4 })
export const OUTER_WALL = Object.freeze({ x0: -52, x1: 52, z0: -57, z1: 57, height: 11, thick: 2.2 })
export const TOWERS = Object.freeze([
  { id: 'nw', x: -50, z: -55, r: 6, h: 16 },
  { id: 'ne', x: 50, z: -55, r: 6, h: 16 },
  { id: 'sw', x: -50, z: 55, r: 6, h: 16 },
  { id: 'se', x: 50, z: 55, r: 6, h: 16 },
])
export const GATEHOUSE = Object.freeze({ x: 0, z0: 52, z1: 69, width: 7, archH: 5.5 })
export const FOUNTAIN = Object.freeze({ x: 0, z: 31, r: 4.5 })
export const TRAINING_YARD = Object.freeze({ x0: 27, x1: 46, z0: 15, z1: 44 })
export const GARDEN = Object.freeze({ x0: -45, x1: 24, z0: 12, z1: 50 })

export const ROOMS = Object.freeze([
  { id: 'throne', name: 'Grand Throne Hall', x0: -14, x1: 14, z0: -38, z1: 8, h: 12, floorY: 0.2 },
  { id: 'barracks', name: 'Barracks', x0: -40, x1: -14, z0: -16, z1: 8, h: 6, floorY: 0.2 },
  { id: 'mess', name: 'Mess Hall', x0: -40, x1: -14, z0: -38, z1: -16, h: 6, floorY: 0.2 },
  { id: 'armory', name: 'Royal Armory', x0: 14, x1: 40, z0: -16, z1: 8, h: 6, floorY: 0.2 },
  { id: 'forge', name: 'Blacksmith Forge', x0: 14, x1: 40, z0: -38, z1: -16, h: 6, floorY: 0.2 },
  { id: 'library', name: 'Alchemist Library', x0: -40, x1: -9, z0: -50, z1: -38, h: 6, floorY: 0.2 },
  { id: 'study', name: 'Secret Study', x0: -9, x1: 9, z0: -50, z1: -38, h: 6, floorY: 0.2, secret: true },
  { id: 'vault', name: 'Treasury Vault', x0: 9, x1: 24, z0: -50, z1: -38, h: 6, floorY: 0.2, locked: true },
  { id: 'guest', name: 'Royal Guest Room', x0: 24, x1: 40, z0: -50, z1: -38, h: 6, floorY: 0.2 },
])

export const DUNGEON = Object.freeze({
  x0: -40, x1: -14, z0: -30, z1: 0, floorY: -5, cells: 6, exitX: -80, exitZ: 40,
})

// Walkable upper wall rampart deck (y = 8.0) & courtyard corner gallery bridges
export const RAMPART = Object.freeze({
  y: 11.0,
  width: 3.6,
  deckThick: 0.4,
  railH: 0.9,
})

// 4 corner courtyard-side helical spiral stairs (100% clear of outer walls, towers & rooms)
export const SPIRAL_STAIRS = Object.freeze([
  { id: 'nw', x: -45.0, z: -43.0, rIn: 0.65, rOut: 2.8, steps: 32, topY: 11.0, endAng: -Math.PI * 0.5, bridgeToZ: -46.0 },
  { id: 'ne', x: 45.0, z: -43.0, rIn: 0.65, rOut: 2.8, steps: 32, topY: 11.0, endAng: -Math.PI * 0.5, bridgeToZ: -46.0 },
  { id: 'sw', x: -45.0, z: 43.0, rIn: 0.65, rOut: 2.8, steps: 32, topY: 11.0, endAng: Math.PI * 0.5, bridgeToZ: 46.0 },
  { id: 'se', x: 45.0, z: 43.0, rIn: 0.65, rOut: 2.8, steps: 32, topY: 11.0, endAng: Math.PI * 0.5, bridgeToZ: 46.0 },
])

// Walkable underground dungeon stairwell cut through the west side of the Barracks floor
export const DUNGEON_STAIR = Object.freeze({
  x0: -38.5, x1: -34.5, z0: -9.5, z1: 4.5, topY: 0.2, botY: -5.0, steps: 16,
})

// Door descriptors (orange hinged doors + purple secret doors from castle_map.png)
export const DOORS = Object.freeze([
  { id: 'gate', x: 0, z: 56, w: 6.2, h: 5.0, axis: 'x', kind: 'portcullis' },
  { id: 'throne_s', x: 0, z: 8, w: 4.2, h: 4.2, axis: 'x', kind: 'hinged' },
  { id: 'barracks_s', x: -27, z: 8, w: 2.6, h: 3.0, axis: 'x', kind: 'hinged' },
  { id: 'armory_s', x: 27, z: 8, w: 2.6, h: 3.0, axis: 'x', kind: 'hinged' },
  { id: 'throne_w', x: -14, z: -4, w: 2.6, h: 3.0, axis: 'z', kind: 'hinged' },
  { id: 'throne_e', x: 14, z: -4, w: 2.6, h: 3.0, axis: 'z', kind: 'hinged' },
  { id: 'barracks_mess', x: -27, z: -16, w: 2.6, h: 3.0, axis: 'x', kind: 'hinged' },
  { id: 'armory_forge', x: 27, z: -16, w: 2.6, h: 3.0, axis: 'x', kind: 'hinged' },
  { id: 'mess_lib', x: -27, z: -38, w: 2.6, h: 3.0, axis: 'x', kind: 'hinged' },
  { id: 'forge_guest', x: 32, z: -38, w: 2.6, h: 3.0, axis: 'x', kind: 'hinged' },
  { id: 'lib_study', x: -9, z: -44, w: 2.4, h: 3.0, axis: 'z', kind: 'secret' },
  { id: 'throne_study', x: 0, z: -38, w: 2.6, h: 3.2, axis: 'x', kind: 'secret' },
  { id: 'study_vault', x: 9, z: -44, w: 2.4, h: 3.0, axis: 'z', kind: 'locked' },
])

/**
 * Lightweight 2D spatial grid for O(1) castle wall/floor queries.
 */
export class CastleSpatialGrid {
  cellSize = 10
  cells = new Map()
  all = []

  add(box) {
    this.all.push(box)
    const x0 = Math.floor(box[0] / this.cellSize)
    const x1 = Math.floor(box[3] / this.cellSize)
    const z0 = Math.floor(box[2] / this.cellSize)
    const z1 = Math.floor(box[5] / this.cellSize)
    for (let cx = x0; cx <= x1; cx++) {
      for (let cz = z0; cz <= z1; cz++) {
        const k = `${cx},${cz}`
        let arr = this.cells.get(k)
        if (!arr) { arr = []; this.cells.set(k, arr) }
        arr.push(box)
      }
    }
  }

  query(x, z) {
    return this.cells.get(`${Math.floor(x / this.cellSize)},${Math.floor(z / this.cellSize)}`) || this.all
  }
}
