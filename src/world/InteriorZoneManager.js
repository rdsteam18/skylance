// src/world/InteriorZoneManager.js
// Zero-allocation zone-based rendering & occlusion culling manager for Skylance.
// Detects whether the player is outdoors ('exterior'), inside a village house ('house'),
// inside an enclosed Royal Castle room ('castle_interior'), or underground ('dungeon').
// Safely hides registered exterior scene groups and restores their exact original
// .visible flags, scene.fog, and scene.background when returning outdoors.
// Zero PointLights created.

import { Color } from 'three'
import { CASTLE_ORIGIN, ROOMS, DUNGEON, DUNGEON_STAIR } from './castle/CastleLayout.js'

// Matches STYLES heights in src/world/ArchitectureBuilder.js
const BLUEPRINT_HEIGHTS = Object.freeze({
  cottage: 3.2,
  family: 3.4,
  townhouse: 6.1,
  shop: 3.5,
  manor: 4.5,
})

// Matches PrisonSystem.js underground wing & escape tunnel (castle-local coords)
const PRISON_TUNNEL = Object.freeze({
  x0: -51.5,
  x1: -40.0,
  z0: -17.2,
  z1: -12.8,
})

// Matches VillageData.js constants
const WEST_VILLAGE_HALF = 92
const WEST_VILLAGE_FLOOR = 0.15
const WEST_VILLAGE_MINE_H = 5.8 // 2-story height above FLOOR (3.0 + 2.8)

// Default interior atmospheric presets (zero PointLights)
const DEFAULT_PRESETS = Object.freeze({
  house: Object.freeze({
    fogColor: 0x241a14,
    fogDensity: 0.022,
    fogNear: 8,
    fogFar: 32,
    bgColor: 0x1a120d,
  }),
  castle_interior: Object.freeze({
    fogColor: 0x181d26,
    fogDensity: 0.015,
    fogNear: 14,
    fogFar: 72,
    bgColor: 0x12161f,
  }),
  dungeon: Object.freeze({
    fogColor: 0x121015,
    fogDensity: 0.032,
    fogNear: 6,
    fogFar: 34,
    bgColor: 0x0b0a0e,
  }),
})

function hasVisibleFlag(obj) {
  return !!obj && typeof obj === 'object' && typeof obj.visible === 'boolean'
}

function isAncestorOf(maybeParent, child) {
  let cur = child
  while (cur) {
    if (cur === maybeParent) return true
    cur = cur.parent || null
  }
  return false
}

function matchesKeepList(obj, keepList) {
  for (let i = 0; i < keepList.length; i++) {
    const k = keepList[i]
    if (!k) continue
    if (obj === k || isAncestorOf(obj, k)) return true
  }
  return false
}

function inRoomBox(r, lx, ly, lz, enterPad, yPadBot, yPadTop) {
  return (
    lx >= r.x0 + enterPad &&
    lx <= r.x1 - enterPad &&
    lz >= r.z0 + enterPad &&
    lz <= r.z1 - enterPad &&
    ly >= r.floorY - yPadBot &&
    ly <= r.floorY + r.h + yPadTop
  )
}

function inDungeonFootprint(lx, ly, lz, pad, ceilingY, minY) {
  if (ly >= ceilingY || ly < minY) return false
  // Main dungeon wing (PrisonSystem + CastleBuilder basement)
  if (
    lx >= DUNGEON.x0 - pad &&
    lx <= DUNGEON.x1 + pad &&
    lz >= DUNGEON.z0 - pad &&
    lz <= DUNGEON.z1 + pad
  ) {
    return true
  }
  // Cracked-wall west escape tunnel
  if (
    lx >= PRISON_TUNNEL.x0 - pad &&
    lx <= PRISON_TUNNEL.x1 + pad &&
    lz >= PRISON_TUNNEL.z0 - pad &&
    lz <= PRISON_TUNNEL.z1 + pad
  ) {
    return true
  }
  // Barracks descending stairwell cut into floor
  if (
    lx >= DUNGEON_STAIR.x0 - pad &&
    lx <= DUNGEON_STAIR.x1 + pad &&
    lz >= DUNGEON_STAIR.z0 - pad &&
    lz <= DUNGEON_STAIR.z1 + pad
  ) {
    return true
  }
  return false
}

export class InteriorZoneManager {
  /**
   * @param {import('three').Scene} scene
   * @param {object} game
   * @param {object} [options]
   * @param {number} [options.enterMargin=0.25] Inward margin (m) to enter a zone.
   * @param {number} [options.exitMargin=0.40] Outward margin (m) to exit a zone (hysteresis).
   * @param {number} [options.dungeonCeilingEnter=-0.55] Castle-local Y below which dungeon activates.
   * @param {number} [options.dungeonCeilingExit=-0.15] Castle-local Y above which dungeon exits.
   * @param {number} [options.dungeonMinY=-8.5] Lower castle-local Y safety bound for dungeon.
   * @param {Array} [options.exteriorGroups] Optional default exterior groups list.
   * @param {object} [options.presets] Optional overrides for zone fog/background presets.
   * @param {boolean} [options.manageFog=true] Toggle cozy interior fog/background swapping.
   */
  constructor(scene, game = null, options = {}) {
    this.scene = scene || null
    this.game = game || null

    this.enterMargin = options.enterMargin ?? 0.25
    this.exitMargin = options.exitMargin ?? 0.4
    this.dungeonCeilingEnter = options.dungeonCeilingEnter ?? -0.55
    this.dungeonCeilingExit = options.dungeonCeilingExit ?? -0.15
    this.dungeonMinY = options.dungeonMinY ?? -8.5
    this.manageFog = options.manageFog !== false
    this._defaultExteriorGroups = options.exteriorGroups || null

    const p = options.presets || {}
    this.presets = {
      house: { ...DEFAULT_PRESETS.house, ...p.house },
      castle_interior: { ...DEFAULT_PRESETS.castle_interior, ...p.castle_interior },
      dungeon: { ...DEFAULT_PRESETS.dungeon, ...p.dungeon },
    }

    // Active zone state
    this.zone = 'exterior'
    this.name = ''
    this._activeHouse = null
    this._activeWestHouse = null
    this._activeRoom = null
    this._activeHomeModal = false

    // Saved exterior visibility state (object -> original boolean)
    this._savedVisible = new Map()
    this._isCulled = false
    this._activeKeepList = []

    // Saved exterior fog & background state
    this._hasSavedAtmosphere = false
    this._savedFogRef = null
    this._savedFogIsExp2 = false
    this._savedFogColorHex = 0
    this._savedFogDensity = 0
    this._savedFogNear = 0
    this._savedFogFar = 0
    this._savedBgRef = null
    this._savedBgIsColor = false
    this._savedBgHex = 0
    this._savedBgColorObj = null
    this._interiorBgColor = new Color()

    // Reusable scratch fields (zero per-frame allocations)
    this._nextZone = 'exterior'
    this._nextName = ''
    this._nextHouse = null
    this._nextWestHouse = null
    this._nextRoom = null
    this._nextHomeModal = false
  }

  _checkRegionalHouse(h, px, py, pz, margin) {
    const wp = h?.worldPos
    if (!wp) return false
    const dx = px - wp.x
    const dz = pz - wp.z
    // Fast broadphase reject (largest manor diagonal half-extent is ~7.52m)
    if (dx > 10 || dx < -10 || dz > 10 || dz < -10) return false

    const fp = h.footprint
    const hw = (fp ? fp[0] : 8.0) * 0.5
    const hd = (fp ? fp[1] : 6.5) * 0.5
    const height = BLUEPRINT_HEIGHTS[h.blueprint] || 3.5

    const ly = py - wp.y
    const yBot = margin > 0 ? -0.4 : -0.7
    const yTop = margin > 0 ? height - 0.1 : height + 0.35
    if (ly < yBot || ly > yTop) return false

    // Inverse rotate world delta by -root.rotation.y into house-local space
    const angle = h.root ? h.root.rotation.y : 0
    let lx = dx
    let lz = dz
    if (angle !== 0) {
      const c = Math.cos(angle)
      const s = Math.sin(angle)
      lx = dx * c - dz * s
      lz = dx * s + dz * c
    }

    const limX = hw - margin
    const limZ = hd - margin
    return lx >= -limX && lx <= limX && lz >= -limZ && lz <= limZ
  }

  _checkWestHouse(wh, lx, ly, lz, margin) {
    const d = wh?.data
    if (!d || wh.replaced) return false
    const b = d.bounds
    if (!b) return false

    const h = d.mine ? WEST_VILLAGE_MINE_H : (d.spec?.h ?? 3.2)
    const yBot = margin > 0 ? -0.35 : -0.7
    const yTop = margin > 0 ? WEST_VILLAGE_FLOOR + h - 0.08 : WEST_VILLAGE_FLOOR + h + 0.35
    if (ly < yBot || ly > yTop) return false

    return (
      lx >= b[0] + margin &&
      lx <= b[2] - margin &&
      lz >= b[1] + margin &&
      lz <= b[3] - margin
    )
  }

  _detectZone(game, px, py, pz) {
    this._nextZone = 'exterior'
    this._nextName = ''
    this._nextHouse = null
    this._nextWestHouse = null
    this._nextRoom = null
    this._nextHomeModal = false

    // Castle origin & local player coordinates
    const origin = game?.castle?.origin || game?.prisonSystem?.origin || CASTLE_ORIGIN
    const ox = origin.x
    const oz = origin.z
    const castleBaseY =
      game?.castle?.baseY ??
      game?.castle?.group?.position?.y ??
      game?.prisonSystem?.groundY ??
      0
    const clx = px - ox
    const cly = py - castleBaseY
    const clz = pz - oz

    // 1. Dungeon check (jail state takes absolute priority)
    const isJailed =
      game?.lawSystem?.state === 'JAILED' ||
      game?.law?.state === 'JAILED' ||
      game?.prisonSystem?.imprisoned === true
    if (isJailed) {
      this._nextZone = 'dungeon'
      this._nextName = 'Bastion Prison'
      return
    }

    const wasDungeon = this.zone === 'dungeon'
    if (
      inDungeonFootprint(
        clx,
        cly,
        clz,
        wasDungeon ? this.exitMargin : -this.enterMargin,
        wasDungeon ? this.dungeonCeilingExit : this.dungeonCeilingEnter,
        this.dungeonMinY,
      )
    ) {
      this._nextZone = 'dungeon'
      this._nextName = 'Castle Dungeon'
      return
    }

    // 2. Wheeler House "My Room" modal active
    if (game?.home?.active) {
      this._nextZone = 'house'
      this._nextName = 'My Room'
      this._nextHomeModal = true
      return
    }

    // 3. Hysteresis: stay in current regional house until outside exitMargin
    if (this._activeHouse && this._checkRegionalHouse(this._activeHouse, px, py, pz, -this.exitMargin)) {
      this._nextZone = 'house'
      this._nextName = this._activeHouse.id || 'House'
      this._nextHouse = this._activeHouse
      return
    }

    // 4. Hysteresis: stay in current westVillage house until outside exitMargin
    const wv = game?.westVillage
    const wvPos = wv?.group?.position
    let wlx = 0
    let wly = 0
    let wlz = 0
    const nearWestVillage = !!wvPos && Math.abs((wlx = px - wvPos.x)) <= WEST_VILLAGE_HALF && Math.abs((wlz = pz - wvPos.z)) <= WEST_VILLAGE_HALF
    if (nearWestVillage) wly = py - wvPos.y

    if (nearWestVillage && this._activeWestHouse && this._checkWestHouse(this._activeWestHouse, wlx, wly, wlz, -this.exitMargin)) {
      this._nextZone = 'house'
      this._nextName = this._activeWestHouse.data?.name || 'Village House'
      this._nextWestHouse = this._activeWestHouse
      return
    }

    // 5. Hysteresis: castle interior rooms (seamless room-to-room with zero doorway flicker)
    if (this._activeRoom) {
      // Check if player walked into an adjacent castle room first so name updates cleanly
      for (let i = 0; i < ROOMS.length; i++) {
        const r = ROOMS[i]
        if (r !== this._activeRoom && inRoomBox(r, clx, cly, clz, 0, 0.7, 0.25)) {
          this._nextZone = 'castle_interior'
          this._nextName = r.name
          this._nextRoom = r
          return
        }
      }
      // Otherwise remain in current room within exitMargin
      if (inRoomBox(this._activeRoom, clx, cly, clz, -this.exitMargin, 0.7, 0.25)) {
        this._nextZone = 'castle_interior'
        this._nextName = this._activeRoom.name
        this._nextRoom = this._activeRoom
        return
      }
    }

    // 6. Fresh entry: castle rooms (fast outer-bounds reject: rooms live in x:[-40,40], z:[-50,8])
    if (clx >= -42 && clx <= 42 && clz >= -52 && clz <= 10 && cly >= -0.8 && cly <= 13) {
      for (let i = 0; i < ROOMS.length; i++) {
        const r = ROOMS[i]
        if (inRoomBox(r, clx, cly, clz, this.enterMargin, 0.65, -0.15)) {
          this._nextZone = 'castle_interior'
          this._nextName = r.name
          this._nextRoom = r
          return
        }
      }
    }

    // 7. Fresh entry: regional houses (game.houses)
    const houses = game?.houses
    if (houses && houses.length) {
      for (let i = 0; i < houses.length; i++) {
        const h = houses[i]
        if (this._checkRegionalHouse(h, px, py, pz, this.enterMargin)) {
          this._nextZone = 'house'
          this._nextName = h.id || 'House'
          this._nextHouse = h
          return
        }
      }
    }

    // 8. Fresh entry: westVillage houses
    if (nearWestVillage && wv.houses && wv.houses.length) {
      for (let i = 0; i < wv.houses.length; i++) {
        const wh = wv.houses[i]
        if (this._checkWestHouse(wh, wlx, wly, wlz, this.enterMargin)) {
          this._nextZone = 'house'
          this._nextName = wh.data?.name || 'Village House'
          this._nextWestHouse = wh
          return
        }
      }
    }
  }

  _buildKeepList(game, explicitKeep) {
    const list = this._activeKeepList
    list.length = 0

    // Always keep the player's own active interior parent group visible
    if (this.zone === 'house') {
      if (this._activeHouse?.root) list.push(this._activeHouse.root)
      else if (game?.westVillage?.group) list.push(game.westVillage.group)
    } else if (this.zone === 'castle_interior') {
      if (game?.castle?.group) list.push(game.castle.group)
    } else if (this.zone === 'dungeon') {
      if (game?.prisonSystem?.group) list.push(game.prisonSystem.group)
      if (game?.castle?.group) list.push(game.castle.group)
    }

    // Always include caller-supplied keepGroup (single Object3D or array)
    if (explicitKeep) {
      if (Array.isArray(explicitKeep)) {
        for (let i = 0; i < explicitKeep.length; i++) {
          if (explicitKeep[i]) list.push(explicitKeep[i])
        }
      } else {
        list.push(explicitKeep)
      }
    }
    return list
  }

  _hideEntry(obj, keepList) {
    if (!obj) return
    if (Array.isArray(obj)) {
      for (let i = 0; i < obj.length; i++) {
        this._hideEntry(obj[i], keepList)
      }
      return
    }
    if (!hasVisibleFlag(obj)) return

    if (matchesKeepList(obj, keepList)) {
      // Ensure active kept group is visible even if previously culled during another interior zone
      obj.visible = true
      return
    }

    // Record ORIGINAL exterior visibility only once so we never overwrite true->false
    if (!this._savedVisible.has(obj)) {
      this._savedVisible.set(obj, obj.visible)
    }
    if (obj.visible) obj.visible = false
  }

  _saveAtmosphere() {
    if (!this.manageFog || !this.scene || this._hasSavedAtmosphere) return
    this._hasSavedAtmosphere = true

    const fog = this.scene.fog
    this._savedFogRef = fog || null
    if (fog) {
      this._savedFogIsExp2 = typeof fog.density === 'number'
      this._savedFogColorHex = fog.color && typeof fog.color.getHex === 'function' ? fog.color.getHex() : 0
      if (this._savedFogIsExp2) {
        this._savedFogDensity = fog.density
      } else {
        this._savedFogNear = fog.near
        this._savedFogFar = fog.far
      }
    }

    const bg = this.scene.background
    this._savedBgRef = bg === undefined ? null : bg
    if (bg && bg.isColor && typeof bg.getHex === 'function') {
      this._savedBgIsColor = true
      this._savedBgHex = bg.getHex()
      this._savedBgColorObj = bg
    } else {
      this._savedBgIsColor = false
      this._savedBgHex = 0
      this._savedBgColorObj = null
    }
  }

  _applyInteriorAtmosphere(zone) {
    if (!this.manageFog || !this.scene) return
    const preset = this.presets[zone]
    if (!preset) return

    const fog = this.scene.fog
    if (fog) {
      if (fog.color && typeof fog.color.setHex === 'function') {
        fog.color.setHex(preset.fogColor)
      }
      if (typeof fog.density === 'number') {
        fog.density = preset.fogDensity
      } else {
        if (typeof fog.near === 'number') fog.near = preset.fogNear
        if (typeof fog.far === 'number') fog.far = preset.fogFar
      }
    }

    const bg = this.scene.background
    if (bg && bg.isColor && typeof bg.setHex === 'function' && bg !== this._interiorBgColor) {
      bg.setHex(preset.bgColor)
    } else if (this._savedBgColorObj) {
      this._savedBgColorObj.setHex(preset.bgColor)
      this.scene.background = this._savedBgColorObj
    } else {
      this._interiorBgColor.setHex(preset.bgColor)
      this.scene.background = this._interiorBgColor
    }
  }

  _restoreAtmosphere() {
    if (!this._hasSavedAtmosphere || !this.scene) return
    this._hasSavedAtmosphere = false

    if (this._savedFogRef) {
      this.scene.fog = this._savedFogRef
      if (this._savedFogRef.color && typeof this._savedFogRef.color.setHex === 'function') {
        this._savedFogRef.color.setHex(this._savedFogColorHex)
      }
      if (this._savedFogIsExp2) {
        this._savedFogRef.density = this._savedFogDensity
      } else {
        this._savedFogRef.near = this._savedFogNear
        this._savedFogRef.far = this._savedFogFar
      }
    } else {
      this.scene.fog = null
    }

    if (this._savedBgIsColor && this._savedBgColorObj) {
      this._savedBgColorObj.setHex(this._savedBgHex)
      this.scene.background = this._savedBgColorObj
    } else {
      this.scene.background = this._savedBgRef
    }

    this._savedFogRef = null
    this._savedBgRef = null
    this._savedBgColorObj = null
  }

  /**
   * Restores all saved exterior group visibility flags, scene.fog, and scene.background.
   */
  restore() {
    if (this._savedVisible.size > 0) {
      for (const [obj, wasVisible] of this._savedVisible) {
        if (hasVisibleFlag(obj)) {
          obj.visible = wasVisible
        }
      }
      this._savedVisible.clear()
    }
    this._restoreAtmosphere()
    this._isCulled = false
    this._activeKeepList.length = 0
  }

  /**
   * Updates zone detection and exterior occlusion culling.
   * Safe against null/undefined groups or objects lacking `.visible`.
   *
   * @param {object} game Game instance (`game.pos`, `game.houses`, `game.westVillage`, `game.castle`, `game.prisonSystem`, `game.lawSystem`).
   * @param {Array} [exteriorGroups] Exterior Object3Ds (or nested arrays) to hide when indoors.
   * @param {object|Array} [keepGroup] Additional Object3D (or array) to keep visible while indoors.
   * @returns {'exterior'|'house'|'castle_interior'|'dungeon'}
   */
  update(game, exteriorGroups = null, keepGroup = null) {
    const g = game || this.game
    if (!g) return this.zone

    const pos = g.pos || g.player?.position || g.hero?.root?.position
    if (!pos) return this.zone

    const prevZone = this.zone
    this._detectZone(g, pos.x, pos.y, pos.z)

    this.zone = this._nextZone
    this.name = this._nextName
    this._activeHouse = this._nextHouse
    this._activeWestHouse = this._nextWestHouse
    this._activeRoom = this._nextRoom
    this._activeHomeModal = this._nextHomeModal

    const inInterior = this.zone !== 'exterior'
    g.inInterior = inInterior
    g.interiorZone = this.zone
    g.interiorName = this.name

    const groups = exteriorGroups || this._defaultExteriorGroups

    if (!inInterior) {
      if (this._isCulled || prevZone !== 'exterior') {
        this.restore()
      }
      return this.zone
    }

    // Save atmosphere once on exterior -> interior transition
    if (!this._isCulled) {
      this._saveAtmosphere()
      this._isCulled = true
    }

    // Build list of objects that MUST stay visible for this zone
    const keepList = this._buildKeepList(g, keepGroup)

    // Ensure current regional house's interior furniture group stays visible
    if (this._activeHouse?.interiorGroup) {
      this._activeHouse.interiorGroup.visible = true
    }

    // Hide all registered exterior groups except kept interior groups (and their ancestors)
    if (groups) {
      for (let i = 0; i < groups.length; i++) {
        this._hideEntry(groups[i], keepList)
      }
    }

    // Enforce cozy interior fog/background every frame (overrides outdoor sky/dayNight updates)
    this._applyInteriorAtmosphere(this.zone)

    return this.zone
  }

  /**
   * Restores exterior visibility & atmosphere and clears references.
   */
  dispose() {
    this.restore()
    if (this.game) {
      this.game.inInterior = false
      this.game.interiorZone = 'exterior'
      this.game.interiorName = ''
    }
    this.zone = 'exterior'
    this.name = ''
    this._activeHouse = null
    this._activeWestHouse = null
    this._activeRoom = null
    this._activeHomeModal = false
    this._defaultExteriorGroups = null
    this.scene = null
    this.game = null
  }
}
