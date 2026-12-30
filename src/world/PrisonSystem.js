// src/world/PrisonSystem.js
// Underground Bastion Prison wing inside the Royal Castle.
// Features 6 iron-bar cells, 90° hinged cell door, cracked breakable escape wall
// leading to a moat/railway tunnel marker, glowing Evidence Chest holding
// confiscated Vorpal Blades, and emissive wall torch sconces (zero PointLights).

import * as THREE from 'three'
import { ground } from './terrain.js'

const CELL_HEIGHT = 4.6
const WING_X0 = -40
const WING_X1 = -14
const WING_Z0 = -30
const WING_Z1 = 0
const CORRIDOR_X0 = -31
const CORRIDOR_X1 = -23
const DOOR_OPEN_ANGLE = Math.PI * 0.5 // 90° swing
const BAIL_GOLD = 100
const BAIL_SHARDS = 50
const PIP_WAIT_SECONDS = 12
const WALL_MAX_HP = 30

function safeGroundY(x, z, fallback = 0) {
  try {
    const y = ground(x, z)
    return Number.isFinite(y) ? y : fallback
  } catch {
    return fallback
  }
}

function releaseControls(game) {
  if (!game) return
  game.mobileHud?.releaseAll?.()
  game.input?.clear?.()
  game.input?._resetTouch?.()
  if (game.input) game.input.attackHeld = false
  if (game.a) game.a.guard = 0
}

function unpauseGame(game) {
  if (!game) return
  if (game.panel) {
    if (typeof game.menu === 'function') game.menu('')
    else game.panel = ''
  }
  if (game.view && game.view !== 'play') game.view = 'play'
  const ownDesc = Object.getOwnPropertyDescriptor(game, 'paused')
  const protoDesc = Object.getOwnPropertyDescriptor(Object.getPrototypeOf(game) || {}, 'paused')
  const desc = ownDesc || protoDesc
  if (!desc || desc.set || ('value' in desc && desc.writable)) {
    try {
      game.paused = false
    } catch {}
  }
  if (game.hitStop > 0) game.hitStop = 0
  if (game.input?.uiOpen) game.input.setUIOpen?.(false)
}

function resetHeroPose(game) {
  const root = game?.hero?.hunter?.root || game?.hero?.root
  if (root) root.rotation.x = 0
}

function syncCrimeClear(game) {
  const crime = game?.crimeSystem
  if (!crime) return
  if (crime.state !== 'CLEAR' && typeof crime.clear === 'function') {
    crime.clear(game)
  } else {
    crime.state = 'CLEAR'
    crime.stars = 0
    crime.slowMoTimer = 0
    crime.timeScale = 1
    crime._captureFinalized = false
    crime._dragElapsed = 0
    crime.dragStage = null
    crime._syncKarmaHud?.(false)
  }
}

function disposeObject3D(root) {
  const geometries = new Set()
  const materials = new Set()
  root.traverse((obj) => {
    if (obj.geometry) geometries.add(obj.geometry)
    if (obj.material) {
      if (Array.isArray(obj.material)) {
        for (const m of obj.material) {
          if (m) materials.add(m)
        }
      } else {
        materials.add(obj.material)
      }
    }
  })
  for (const g of geometries) g.dispose?.()
  for (const m of materials) m.dispose?.()
}

export class PrisonSystem {
  constructor(scene, { origin = { x: -220, z: -220 } } = {}) {
    this.scene = scene || null
    this.origin = {
      x: origin?.x ?? -220,
      z: origin?.z ?? -220,
    }
    this.groundY = safeGroundY(this.origin.x, this.origin.z, 0)
    this.floorY = this.groundY - 5.0

    // Jail state
    this.state = 'CLEAR'
    this.imprisoned = false
    this.wallBroken = false
    this.wallHp = WALL_MAX_HP
    this.keyStolen = false
    this.doorOpen = false
    this.doorTargetAngle = 0
    this.doorAngle = 0
    this.chestOpen = false
    this.chestLidAngle = 0
    this.chestLidTarget = 0
    this.pipTimer = 0
    this.pipReady = false
    this.escapeMethod = null
    this.confiscatedWeapons = []

    // Coordinates (world space)
    this.playerCellSpawn = {
      x: this.origin.x - 35.5,
      y: this.floorY + 0.6,
      z: this.origin.z - 15,
    }
    this.corridorSpawn = {
      x: this.origin.x - 27,
      y: this.floorY + 0.6,
      z: this.origin.z - 15,
    }
    this.escapeExit = {
      x: this.origin.x - 76,
      y: safeGroundY(this.origin.x - 76, this.origin.z + 40, this.groundY),
      z: this.origin.z + 40,
    }
    this.courtyardExit = {
      x: this.origin.x,
      y: safeGroundY(this.origin.x, this.origin.z + 18, this.groundY),
      z: this.origin.z + 18,
    }

    // Tracked animated elements
    this._torchFlames = []
    this._torchHalos = []
    this._rubble = []
    this._vorpalBlades = []
    this._geometries = []
    this._materials = []

    this.group = new THREE.Group()
    this.group.name = 'BastionPrisonWing'
    this.group.position.set(this.origin.x, this.floorY, this.origin.z)
    this.scene?.add?.(this.group)

    this._buildSharedAssets()
    this._buildShell()
    this._buildCellsAndDoors()
    this._buildEscapeWallAndTunnel()
    this._buildEvidenceChest()
    this._buildGuardDeskAndKey()
    this._buildWallTorches()
  }

  _trackGeo(geo) {
    this._geometries.push(geo)
    return geo
  }

  _trackMat(mat) {
    this._materials.push(mat)
    return mat
  }

  _buildSharedAssets() {
    this.stoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x3b3f46,
      roughness: 0.92,
      metalness: 0.06,
    }))
    this.darkStoneMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x262930,
      roughness: 0.95,
      metalness: 0.08,
    }))
    this.floorMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x31343a,
      roughness: 0.88,
      metalness: 0.05,
    }))
    this.ironMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x2b3036,
      roughness: 0.42,
      metalness: 0.82,
    }))
    this.brassMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xd4a644,
      roughness: 0.28,
      metalness: 0.88,
    }))
    this.woodMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x563923,
      roughness: 0.84,
      metalness: 0.04,
    }))
    this.crackWallMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x4b4642,
      roughness: 0.96,
      metalness: 0.04,
    }))
    this.crackGlowMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffb366,
      emissive: 0xff7b29,
      emissiveIntensity: 1.4,
      roughness: 0.4,
      metalness: 0.1,
    }))
    this.tunnelMarkerMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x59e3ff,
      emissive: 0x1fb2e6,
      emissiveIntensity: 2.0,
      roughness: 0.25,
      metalness: 0.2,
    }))
    this.chestGlowMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0x7ef0ff,
      emissive: 0x25a8e8,
      emissiveIntensity: 2.2,
      roughness: 0.2,
      metalness: 0.3,
    }))
    this.bladeMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xdbeeff,
      emissive: 0x47b9ff,
      emissiveIntensity: 1.35,
      roughness: 0.18,
      metalness: 0.92,
    }))
    this.keyGlowMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffe066,
      emissive: 0xd99b1a,
      emissiveIntensity: 1.6,
      roughness: 0.22,
      metalness: 0.9,
    }))
    this.torchFlameMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xffd27a,
      emissive: 0xff8c1a,
      emissiveIntensity: 2.6,
      roughness: 0.3,
      metalness: 0.0,
    }))
    this.torchCoreMat = this._trackMat(new THREE.MeshStandardMaterial({
      color: 0xfff6cc,
      emissive: 0xffb833,
      emissiveIntensity: 3.1,
      roughness: 0.2,
      metalness: 0.0,
    }))
    this.torchHaloMat = this._trackMat(new THREE.MeshBasicMaterial({
      color: 0xff9d3b,
      transparent: true,
      opacity: 0.18,
      depthWrite: false,
      side: THREE.DoubleSide,
    }))

    // Reusable geometries
    this.barGeo = this._trackGeo(new THREE.CylinderGeometry(0.055, 0.055, CELL_HEIGHT - 0.5, 6))
    this.railGeo = this._trackGeo(new THREE.BoxGeometry(0.14, 0.12, 1))
    this.rubbleGeo = this._trackGeo(new THREE.BoxGeometry(0.55, 0.42, 0.48))
  }

  _addBox(w, h, d, x, y, z, mat, parent = this.group) {
    const geo = this._trackGeo(new THREE.BoxGeometry(w, h, d))
    const mesh = new THREE.Mesh(geo, mat)
    mesh.position.set(x, y, z)
    parent.add(mesh)
    return mesh
  }

  _buildShell() {
    const width = WING_X1 - WING_X0
    const depth = WING_Z1 - WING_Z0
    const cx = (WING_X0 + WING_X1) * 0.5
    const cz = (WING_Z0 + WING_Z1) * 0.5

    // Floor slab & ceiling slab
    this._addBox(width + 1.6, 0.5, depth + 1.6, cx, -0.25, cz, this.floorMat)
    this._addBox(width + 1.6, 0.5, depth + 1.6, cx, CELL_HEIGHT + 0.25, cz, this.darkStoneMat)

    // North & South outer walls
    this._addBox(width + 1.6, CELL_HEIGHT, 0.8, cx, CELL_HEIGHT * 0.5, WING_Z0 - 0.4, this.stoneMat)
    this._addBox(width + 1.6, CELL_HEIGHT, 0.8, cx, CELL_HEIGHT * 0.5, WING_Z1 + 0.4, this.stoneMat)

    // East outer wall (solid)
    this._addBox(0.8, CELL_HEIGHT, depth + 1.6, WING_X1 + 0.4, CELL_HEIGHT * 0.5, cz, this.stoneMat)

    // West outer wall split to leave a breakable opening at z ∈ [-16.6, -13.4]
    this._addBox(0.8, CELL_HEIGHT, 13.4, WING_X0 - 0.4, CELL_HEIGHT * 0.5, -23.3, this.stoneMat)
    this._addBox(0.8, CELL_HEIGHT, 13.4, WING_X0 - 0.4, CELL_HEIGHT * 0.5, -6.7, this.stoneMat)
    // Lintel above escape opening
    this._addBox(0.85, 1.4, 3.4, WING_X0 - 0.4, CELL_HEIGHT - 0.7, -15, this.darkStoneMat)

    // Stone ceiling cross-ribs for depth
    for (let z = -28; z <= -2; z += 6.5) {
      this._addBox(width, 0.36, 0.5, cx, CELL_HEIGHT - 0.18, z, this.darkStoneMat)
    }
  }

  _buildBarSegment(x, z0, z1, parent = this.group) {
    const len = Math.abs(z1 - z0)
    const midZ = (z0 + z1) * 0.5
    const group = new THREE.Group()
    group.position.set(x, 0, midZ)

    const count = Math.max(2, Math.floor(len / 0.48))
    const step = len / count
    for (let i = 0; i <= count; i++) {
      const bar = new THREE.Mesh(this.barGeo, this.ironMat)
      bar.position.set(0, (CELL_HEIGHT - 0.5) * 0.5 + 0.25, -len * 0.5 + i * step)
      group.add(bar)
    }

    for (const ry of [0.3, 1.75, 3.15, CELL_HEIGHT - 0.3]) {
      const rail = new THREE.Mesh(this.railGeo, this.ironMat)
      rail.scale.set(1, 1, len)
      rail.position.set(0, ry, 0)
      group.add(rail)
    }

    parent.add(group)
    return group
  }

  _buildHingedCellDoor(hingeX, hingeZ, dir = 1, isPlayerCell = false) {
    const doorW = 2.0
    const doorH = CELL_HEIGHT - 0.55
    const pivot = new THREE.Group()
    pivot.name = isPlayerCell ? 'PlayerCellDoorPivot' : 'CellDoorPivot'
    pivot.position.set(hingeX, 0, hingeZ)

    // Outer frame rails
    const topBar = new THREE.Mesh(this.railGeo, this.ironMat)
    topBar.scale.set(1.1, 1.2, doorW)
    topBar.position.set(0, doorH, dir * doorW * 0.5)
    pivot.add(topBar)

    const midBar = new THREE.Mesh(this.railGeo, this.ironMat)
    midBar.scale.set(1.1, 1.2, doorW)
    midBar.position.set(0, doorH * 0.5, dir * doorW * 0.5)
    pivot.add(midBar)

    const botBar = new THREE.Mesh(this.railGeo, this.ironMat)
    botBar.scale.set(1.1, 1.2, doorW)
    botBar.position.set(0, 0.32, dir * doorW * 0.5)
    pivot.add(botBar)

    // Vertical bars
    for (let i = 0; i <= 4; i++) {
      const bar = new THREE.Mesh(this.barGeo, this.ironMat)
      bar.position.set(0, doorH * 0.5 + 0.15, dir * (i / 4) * doorW)
      pivot.add(bar)
    }

    // Brass lock box on the latch side
    const lockGeo = this._trackGeo(new THREE.BoxGeometry(0.24, 0.38, 0.28))
    const lock = new THREE.Mesh(lockGeo, isPlayerCell ? this.brassMat : this.ironMat)
    lock.position.set(0, 1.32, dir * (doorW - 0.14))
    pivot.add(lock)

    this.group.add(pivot)
    return pivot
  }

  _buildCellsAndDoors() {
    // Divider masonry walls separating 3 cells per side
    for (const divZ of [-20, -10]) {
      this._addBox(CORRIDOR_X0 - WING_X0, CELL_HEIGHT, 0.55, (WING_X0 + CORRIDOR_X0) * 0.5, CELL_HEIGHT * 0.5, divZ, this.stoneMat)
      this._addBox(WING_X1 - CORRIDOR_X1, CELL_HEIGHT, 0.55, (CORRIDOR_X1 + WING_X1) * 0.5, CELL_HEIGHT * 0.5, divZ, this.stoneMat)
    }

    // Simple stone benches inside every cell
    const benchPositions = [
      [-37.5, -25], [-37.5, -18.3], [-37.5, -5],
      [-16.5, -25], [-16.5, -15], [-16.5, -5],
    ]
    for (const [bx, bz] of benchPositions) {
      this._addBox(1.8, 0.55, 3.2, bx, 0.275, bz, this.darkStoneMat)
      this._addBox(1.6, 0.12, 3.0, bx, 0.61, bz, this.woodMat)
    }

    // West cell iron bar fronts (player cell is middle: z ∈ [-20, -10])
    this._buildBarSegment(CORRIDOR_X0, -30, -26)
    this._buildBarSegment(CORRIDOR_X0, -24, -20)
    this._buildHingedCellDoor(CORRIDOR_X0, -26, 1, false)

    this._buildBarSegment(CORRIDOR_X0, -20, -16)
    this._buildBarSegment(CORRIDOR_X0, -14, -10)
    this.playerDoorPivot = this._buildHingedCellDoor(CORRIDOR_X0, -16, 1, true)

    this._buildBarSegment(CORRIDOR_X0, -10, -6)
    this._buildBarSegment(CORRIDOR_X0, -4, 0)
    this._buildHingedCellDoor(CORRIDOR_X0, -6, 1, false)

    // East cell iron bar fronts
    this._buildBarSegment(CORRIDOR_X1, -30, -26)
    this._buildBarSegment(CORRIDOR_X1, -24, -20)
    this._buildHingedCellDoor(CORRIDOR_X1, -26, 1, false)

    this._buildBarSegment(CORRIDOR_X1, -20, -16)
    this._buildBarSegment(CORRIDOR_X1, -14, -10)
    this._buildHingedCellDoor(CORRIDOR_X1, -16, 1, false)

    this._buildBarSegment(CORRIDOR_X1, -10, -6)
    this._buildBarSegment(CORRIDOR_X1, -4, 0)
    this._buildHingedCellDoor(CORRIDOR_X1, -6, 1, false)

    // Emul lockpick sparkle indicator by player cell lock (visible when pipReady)
    const sparkGeo = this._trackGeo(new THREE.OctahedronGeometry(0.18, 0))
    this.pipIndicator = new THREE.Mesh(sparkGeo, this.keyGlowMat)
    this.pipIndicator.position.set(CORRIDOR_X0 + 0.35, 1.35, -14.2)
    this.pipIndicator.visible = false
    this.group.add(this.pipIndicator)
  }

  _buildEscapeWallAndTunnel() {
    // Breakable cracked wall block in player cell west wall
    this.breakableWallGroup = new THREE.Group()
    this.breakableWallGroup.name = 'BreakableEscapeWall'
    this.breakableWallGroup.position.set(WING_X0 - 0.4, 1.6, -15)

    this._addBox(0.82, 3.2, 3.2, 0, 0, 0, this.crackWallMat, this.breakableWallGroup)

    // Glowing diagonal fissure cracks across inner face
    const crackAngles = [0.42, -0.58, 0.12, -0.22]
    const crackOffsets = [
      [0.44, 0.35, -0.45],
      [0.44, -0.2, 0.32],
      [0.44, 0.65, 0.52],
      [0.44, -0.75, -0.25],
    ]
    for (let i = 0; i < crackAngles.length; i++) {
      const crack = this._addBox(0.06, 0.11, 1.45, crackOffsets[i][0], crackOffsets[i][1], crackOffsets[i][2], this.crackGlowMat, this.breakableWallGroup)
      crack.rotation.x = crackAngles[i]
    }
    this.group.add(this.breakableWallGroup)

    // Escape tunnel shell stretching west toward moat/railway exit
    const tunnelLen = 10
    const tx = WING_X0 - 0.8 - tunnelLen * 0.5
    this._addBox(tunnelLen, 0.4, 3.6, tx, -0.2, -15, this.darkStoneMat)
    this._addBox(tunnelLen, 0.4, 3.6, tx, 3.3, -15, this.darkStoneMat)
    this._addBox(tunnelLen, 3.5, 0.45, tx, 1.55, -16.8, this.darkStoneMat)
    this._addBox(tunnelLen, 3.5, 0.45, tx, 1.55, -13.2, this.darkStoneMat)

    // Moat / Railway tunnel marker beacon at the far end of the tunnel
    const markerGroup = new THREE.Group()
    markerGroup.name = 'MoatRailwayTunnelMarker'
    markerGroup.position.set(WING_X0 - tunnelLen - 0.4, 1.6, -15)

    const ringGeo = this._trackGeo(new THREE.TorusGeometry(0.95, 0.09, 8, 24))
    this.tunnelMarkerRing = new THREE.Mesh(ringGeo, this.tunnelMarkerMat)
    this.tunnelMarkerRing.rotation.y = Math.PI * 0.5
    markerGroup.add(this.tunnelMarkerRing)

    const postGeo = this._trackGeo(new THREE.CylinderGeometry(0.08, 0.1, 2.2, 8))
    const post = new THREE.Mesh(postGeo, this.woodMat)
    post.position.set(0, -0.8, 1.15)
    markerGroup.add(post)

    const signGeo = this._trackGeo(new THREE.BoxGeometry(0.16, 0.42, 1.1))
    const sign = new THREE.Mesh(signGeo, this.tunnelMarkerMat)
    sign.position.set(0, 0.25, 1.15)
    markerGroup.add(sign)

    this.group.add(markerGroup)
  }

  _buildEvidenceChest() {
    this.evidenceChest = new THREE.Group()
    this.evidenceChest.name = 'EvidenceChest'
    // Seated clearly along the corridor east-center opposite the player cell
    this.evidenceChest.position.set(-24.6, 0, -15)
    this.evidenceChest.rotation.y = -Math.PI * 0.5

    // Chest body & iron straps
    this._addBox(1.85, 0.92, 1.1, 0, 0.46, 0, this.woodMat, this.evidenceChest)
    for (const sx of [-0.62, 0, 0.62]) {
      this._addBox(0.14, 0.96, 1.16, sx, 0.48, 0, this.ironMat, this.evidenceChest)
    }
    this._addBox(0.32, 0.3, 0.14, 0, 0.72, 0.58, this.chestGlowMat, this.evidenceChest)

    // Glowing aura ring beneath chest
    const auraGeo = this._trackGeo(new THREE.RingGeometry(0.95, 1.38, 24))
    this.chestAura = new THREE.Mesh(auraGeo, this.chestGlowMat)
    this.chestAura.rotation.x = -Math.PI * 0.5
    this.chestAura.position.y = 0.03
    this.evidenceChest.add(this.chestAura)

    // Hinged lid
    this.chestLidPivot = new THREE.Group()
    this.chestLidPivot.position.set(0, 0.92, -0.55)
    this._addBox(1.88, 0.28, 1.12, 0, 0.14, 0.55, this.woodMat, this.chestLidPivot)
    this._addBox(0.34, 0.18, 0.14, 0, 0.08, 1.12, this.brassMat, this.chestLidPivot)
    this.evidenceChest.add(this.chestLidPivot)

    // Two confiscated Vorpal Blades resting inside the chest
    this._vorpalBlades = []
    for (const offset of [-0.36, 0.36]) {
      const bladeGroup = new THREE.Group()
      bladeGroup.position.set(offset, 1.25, 0)
      bladeGroup.rotation.z = offset < 0 ? 0.28 : -0.28

      const blade = this._addBox(0.11, 1.15, 0.03, 0, 0.52, 0, this.bladeMat, bladeGroup)
      blade.castShadow = false
      this._addBox(0.36, 0.07, 0.1, 0, -0.05, 0, this.brassMat, bladeGroup)
      this._addBox(0.08, 0.28, 0.07, 0, -0.22, 0, this.woodMat, bladeGroup)

      bladeGroup.visible = true
      this.evidenceChest.add(bladeGroup)
      this._vorpalBlades.push(bladeGroup)
    }

    this.group.add(this.evidenceChest)
  }

  _buildGuardDeskAndKey() {
    const desk = new THREE.Group()
    desk.name = 'JailerGuardDesk'
    desk.position.set(-27, 0, -26.8)

    this._addBox(2.6, 0.95, 1.25, 0, 0.475, 0, this.woodMat, desk)
    this._addBox(2.75, 0.12, 1.38, 0, 1.0, 0, this.darkStoneMat, desk)

    // Jailer's golden key resting on desk
    this.jailerKeyMesh = new THREE.Group()
    this.jailerKeyMesh.position.set(0.65, 1.25, 0.1)

    const ringGeo = this._trackGeo(new THREE.TorusGeometry(0.16, 0.04, 8, 14))
    const ring = new THREE.Mesh(ringGeo, this.keyGlowMat)
    ring.position.y = 0.16
    this.jailerKeyMesh.add(ring)
    this._addBox(0.06, 0.34, 0.04, 0, -0.06, 0, this.keyGlowMat, this.jailerKeyMesh)
    this._addBox(0.14, 0.06, 0.04, 0.07, -0.18, 0, this.keyGlowMat, this.jailerKeyMesh)

    desk.add(this.jailerKeyMesh)
    this.group.add(desk)
  }

  _buildWallTorches() {
    // Emissive wall torch sconces only — strictly ZERO THREE.PointLights
    const placements = [
      { x: CORRIDOR_X0 + 0.25, y: 2.8, z: -20, side: 1 },
      { x: CORRIDOR_X0 + 0.25, y: 2.8, z: -10, side: 1 },
      { x: CORRIDOR_X1 - 0.25, y: 2.8, z: -20, side: -1 },
      { x: CORRIDOR_X1 - 0.25, y: 2.8, z: -10, side: -1 },
      { x: -27, y: 2.9, z: WING_Z0 + 0.25, side: 0 },
      { x: -27, y: 2.9, z: WING_Z1 - 0.25, side: 0 },
    ]

    const bracketGeo = this._trackGeo(new THREE.BoxGeometry(0.12, 0.42, 0.12))
    const handleGeo = this._trackGeo(new THREE.CylinderGeometry(0.045, 0.035, 0.65, 6))
    const flameGeo = this._trackGeo(new THREE.ConeGeometry(0.16, 0.44, 7))
    const coreGeo = this._trackGeo(new THREE.ConeGeometry(0.085, 0.26, 6))
    const haloGeo = this._trackGeo(new THREE.PlaneGeometry(0.95, 0.95))

    for (const p of placements) {
      const sconce = new THREE.Group()
      sconce.position.set(p.x, p.y, p.z)

      const bracket = new THREE.Mesh(bracketGeo, this.ironMat)
      sconce.add(bracket)

      const handle = new THREE.Mesh(handleGeo, this.woodMat)
      handle.position.set(p.side * 0.14, 0.22, 0)
      handle.rotation.z = -p.side * 0.28
      sconce.add(handle)

      const flame = new THREE.Mesh(flameGeo, this.torchFlameMat)
      flame.position.set(p.side * 0.24, 0.64, 0)
      sconce.add(flame)

      const core = new THREE.Mesh(coreGeo, this.torchCoreMat)
      core.position.set(p.side * 0.24, 0.56, 0)
      sconce.add(core)

      const halo = new THREE.Mesh(haloGeo, this.torchHaloMat)
      halo.position.set(p.side * 0.24, 0.62, 0)
      sconce.add(halo)

      this._torchFlames.push({ flame, core, phase: Math.random() * Math.PI * 2 })
      this._torchHalos.push({ halo, phase: Math.random() * Math.PI * 2 })
      this.group.add(sconce)
    }
  }

  _spawnRubble() {
    this._clearRubble()
    for (let i = 0; i < 12; i++) {
      const chunk = new THREE.Mesh(this.rubbleGeo, this.crackWallMat)
      const angle = (Math.random() - 0.5) * 1.4
      chunk.position.set(
        WING_X0 - 0.3 + (Math.random() - 0.35) * 2.2,
        1.0 + Math.random() * 1.6,
        -15 + Math.sin(angle) * (Math.random() * 1.4),
      )
      chunk.rotation.set(Math.random() * 3, Math.random() * 3, Math.random() * 3)
      this.group.add(chunk)
      this._rubble.push({
        mesh: chunk,
        vx: -2.2 - Math.random() * 3.0,
        vy: 1.5 + Math.random() * 2.8,
        vz: (Math.random() - 0.5) * 3.4,
        rotSpeed: (Math.random() - 0.5) * 6,
      })
    }
  }

  _clearRubble() {
    for (const r of this._rubble) {
      this.group.remove(r.mesh)
    }
    this._rubble.length = 0
  }

  _confiscateEvidence(game) {
    this.confiscatedWeapons = []
    const mgr = game?.weapons || game?.weaponManager
    if (mgr && Array.isArray(mgr.owned)) {
      this.confiscatedWeapons = mgr.owned.filter((w) => /vorpal/i.test(String(w?.id || w?.name || w)))
      if (this.confiscatedWeapons.length === 0 && mgr.equipped) {
        this.confiscatedWeapons = [mgr.equipped]
      }
      if (typeof mgr.confiscateVorpal === 'function') {
        mgr.confiscateVorpal()
      }
    }
    this.chestOpen = false
    this.chestLidTarget = 0
    for (const b of this._vorpalBlades) b.visible = true
  }

  _restoreEvidence(game) {
    const mgr = game?.weapons || game?.weaponManager
    if (mgr && typeof mgr.restoreVorpal === 'function') {
      mgr.restoreVorpal(this.confiscatedWeapons)
    }
    this.confiscatedWeapons = []
    this.chestOpen = true
    this.chestLidTarget = -Math.PI * 0.45
    for (const b of this._vorpalBlades) b.visible = false
  }

  _releaseTo(game, target, method, message) {
    this.imprisoned = false
    this.state = 'CLEAR'
    this.escapeMethod = method
    this.doorOpen = true
    this.doorTargetAngle = DOOR_OPEN_ANGLE
    this.pipTimer = 0
    this.pipReady = false
    if (this.pipIndicator) this.pipIndicator.visible = false

    this._restoreEvidence(game)

    if (game) {
      const y = safeGroundY(target.x, target.z, target.y ?? this.groundY)
      game.pos?.set?.(target.x, y, target.z)
      game.state?.relocate?.(game.pos)
      game.vy = 0
      game.velocity?.set?.(0, 0, 0)
      if (game.a) game.a.speed = 0
      if (game.cam) game.cam.snap = true
      if (game.maxHp != null) game.hp = game.maxHp
      if (game.lawSystem) {
        game.lawSystem.state = 'CLEAR'
        game.lawSystem.stars = 0
        game.lawSystem.reason = ''
        game.lawSystem.banner = ''
        game.lawSystem.bannerTimer = 0
        game.lawSystem.pipTimer = 0
        game.lawSystem.pipReadyNotified = false
        game.lawSystem.wallHp = WALL_MAX_HP
        game.lawSystem.hasKey = false
        game.lawSystem._clearOfficers?.()
      }
      if (game.law && game.law !== game.lawSystem) game.law.state = 'CLEAR'
      syncCrimeClear(game)
      resetHeroPose(game)
      releaseControls(game)
      unpauseGame(game)
      game.karma = 0
      game.say?.(message, 5.5)
    }
  }

  imprison(game) {
    this.imprisoned = true
    this.state = 'JAILED'
    this.escapeMethod = null
    this.wallBroken = false
    this.wallHp = WALL_MAX_HP
    this.keyStolen = false
    this.doorOpen = false
    this.doorTargetAngle = 0
    this.pipTimer = PIP_WAIT_SECONDS
    this.pipReady = false

    if (this.breakableWallGroup) this.breakableWallGroup.visible = true
    if (this.jailerKeyMesh) this.jailerKeyMesh.visible = true
    if (this.pipIndicator) this.pipIndicator.visible = false
    this._clearRubble()
    this._confiscateEvidence(game)

    releaseControls(game)
    resetHeroPose(game)

    if (game?.pos) {
      game.pos.set(this.playerCellSpawn.x, this.playerCellSpawn.y, this.playerCellSpawn.z)
    }
    if (game) {
      game.vy = 0
      game.velocity?.set?.(0, 0, 0)
      if (game.a) game.a.speed = 0
      if (game.cam) game.cam.snap = true
      if (game.lawSystem) {
        game.lawSystem.state = 'JAILED'
        game.lawSystem.stars = 0
        game.lawSystem.pipTimer = this.pipTimer
        game.lawSystem.pipReadyNotified = false
        game.lawSystem.wallHp = this.wallHp
        game.lawSystem.hasKey = false
        game.lawSystem.banner = 'BUSTED — ARRESTED BY ROYAL GUARD'
        game.lawSystem.bannerTimer = 8
        game.lawSystem._clearOfficers?.()
      }
      if (game.law && game.law !== game.lawSystem) game.law.state = 'JAILED'
      if (game.crimeSystem) {
        game.crimeSystem.state = 'CAPTURED'
        game.crimeSystem.stars = 0
        game.crimeSystem.timeScale = 1
        game.crimeSystem.slowMoTimer = 0
        game.crimeSystem._dragElapsed = 0
        game.crimeSystem.dragStage = null
        game.crimeSystem._captureFinalized = true
        game.crimeSystem._clearStandaloneSquad?.()
        game.crimeSystem._syncKarmaHud?.(false)
      }
      game.say?.(
        'Imprisoned in the Bastion Prison! Escape via (1) Break the cracked wall, (2) Steal the jailer key, (3) Wait for Emul\'s lockpick, or (4) Pay bail (100 Gold / 50 Shards).',
        8,
      )
    }
    return { ok: true, spawn: { ...this.playerCellSpawn } }
  }

  breakWall(game) {
    if (this.wallBroken) {
      return { ok: false, method: 'wall', message: 'Escape wall is already shattered.' }
    }
    this.wallBroken = true
    this.wallHp = 0
    if (this.breakableWallGroup) this.breakableWallGroup.visible = false
    this._spawnRubble()

    game?.sound?.play?.('burst')
    this._releaseTo(
      game,
      this.escapeExit,
      'wall',
      'You shattered the cracked wall and escaped through the moat/railway tunnel! Your Vorpal Blades were reclaimed.',
    )
    return { ok: true, method: 'wall', exit: { ...this.escapeExit } }
  }

  stealKey(game) {
    if (this.keyStolen) {
      return { ok: false, method: 'key', message: 'Jailer key already stolen.' }
    }
    this.keyStolen = true
    if (this.jailerKeyMesh) this.jailerKeyMesh.visible = false
    this.doorOpen = true
    this.doorTargetAngle = DOOR_OPEN_ANGLE

    game?.sound?.play?.('clear')
    this._releaseTo(
      game,
      this.courtyardExit,
      'key',
      'You stole the jailer\'s key, swung the iron door wide open, and reclaimed your Vorpal Blades!',
    )
    return { ok: true, method: 'key', exit: { ...this.courtyardExit } }
  }

  pipRescue(game) {
    if (this.imprisoned && this.pipTimer > 0) {
      const wait = Math.ceil(this.pipTimer)
      game?.say?.(`Hold tight! Emul needs ${wait}s more to slip the lockpick through the bars.`, 3.5)
      return { ok: false, method: 'pip', message: `Emul needs ${wait}s more.` }
    }
    this.doorOpen = true
    this.doorTargetAngle = DOOR_OPEN_ANGLE
    game?.sound?.play?.('pip')
    this._releaseTo(
      game,
      this.courtyardExit,
      'pip',
      'Emul picked the cell lock and cracked open the Evidence Chest — you\'re free!',
    )
    return { ok: true, method: 'pip', exit: { ...this.courtyardExit } }
  }

  emulRescue(game) {
    return this.pipRescue(game)
  }

  payBail(game) {
    let paid = false
    if (typeof game?.economy?.spend === 'function' && game.economy.spend(BAIL_GOLD)) {
      paid = true
    } else if ((game?.shards ?? 0) >= BAIL_SHARDS) {
      game.shards -= BAIL_SHARDS
      paid = true
    }
    if (!paid) {
      game?.say?.(`Bail costs ${BAIL_GOLD} Gold or ${BAIL_SHARDS} Shards.`, 4)
      return { ok: false, method: 'bail', message: 'Insufficient funds for bail.' }
    }
    this.doorOpen = true
    this.doorTargetAngle = DOOR_OPEN_ANGLE
    game?.sound?.play?.('clear')
    this._releaseTo(
      game,
      this.courtyardExit,
      'bail',
      'Bail paid! The guard unlocks the cell, returns your Vorpal Blades, and clears your record.',
    )
    return { ok: true, method: 'bail', exit: { ...this.courtyardExit } }
  }

  update(dt = 0.016, time = 0, game = null) {
    const safeDt = Math.min(Math.max(dt, 0), 0.1)

    // Emul rescue countdown while imprisoned
    if (this.imprisoned && this.pipTimer > 0) {
      this.pipTimer = Math.max(0, this.pipTimer - safeDt)
      if (this.pipTimer === 0 && !this.pipReady) {
        this.pipReady = true
        if (this.pipIndicator) this.pipIndicator.visible = true
        game?.say?.('Emul is at the bars with a lockpick! Trigger emulRescue() to break out.', 5)
      }
    }

    // Smooth 90° hinged cell door swing
    const doorStep = Math.min(1, safeDt * 5.5)
    this.doorAngle += (this.doorTargetAngle - this.doorAngle) * doorStep
    if (this.playerDoorPivot) {
      this.playerDoorPivot.rotation.y = this.doorAngle
    }

    // Evidence chest lid animation & floating Vorpal Blades
    this.chestLidAngle += (this.chestLidTarget - this.chestLidAngle) * Math.min(1, safeDt * 5)
    if (this.chestLidPivot) {
      this.chestLidPivot.rotation.x = this.chestLidAngle
    }
    if (this.chestAura) {
      const pulse = 0.92 + Math.sin(time * 3.2) * 0.08
      this.chestAura.scale.set(pulse, pulse, 1)
    }
    for (let i = 0; i < this._vorpalBlades.length; i++) {
      const blade = this._vorpalBlades[i]
      if (blade.visible) {
        blade.position.y = 1.24 + Math.sin(time * 2.6 + i * 1.4) * 0.08
      }
    }

    // Emissive wall torch flicker
    for (const t of this._torchFlames) {
      const f = 0.88 + Math.sin(time * 11.5 + t.phase) * 0.14 + Math.cos(time * 17.3 + t.phase) * 0.07
      t.flame.scale.set(1, f, 1)
      t.core.scale.set(1, 0.9 + Math.sin(time * 15 + t.phase) * 0.12, 1)
    }
    for (const h of this._torchHalos) {
      const s = 0.92 + Math.sin(time * 9.0 + h.phase) * 0.1
      h.halo.scale.set(s, s, 1)
      if (game?.camera) {
        h.halo.lookAt(game.camera.position)
      }
    }

    // Tunnel marker & jailer key subtle spin
    if (this.tunnelMarkerRing) {
      this.tunnelMarkerRing.rotation.z = time * 1.4
    }
    if (this.jailerKeyMesh?.visible) {
      this.jailerKeyMesh.rotation.y = time * 2.0
      this.jailerKeyMesh.position.y = 1.25 + Math.sin(time * 3.0) * 0.05
    }
    if (this.pipIndicator?.visible) {
      this.pipIndicator.rotation.y = time * 4.0
      this.pipIndicator.position.y = 1.35 + Math.sin(time * 5.0) * 0.08
    }

    // Tumbling rubble physics after breaking wall
    for (const r of this._rubble) {
      if (r.mesh.position.y > 0.24 || r.vy > 0) {
        r.vy -= 9.8 * safeDt
        r.mesh.position.x += r.vx * safeDt
        r.mesh.position.y += r.vy * safeDt
        r.mesh.position.z += r.vz * safeDt
        r.mesh.rotation.x += r.rotSpeed * safeDt
        r.mesh.rotation.z += r.rotSpeed * 0.7 * safeDt
        if (r.mesh.position.y < 0.22) {
          r.mesh.position.y = 0.22
          r.vy = -r.vy * 0.25
          r.vx *= 0.5
          r.vz *= 0.5
          r.rotSpeed *= 0.4
          if (Math.abs(r.vy) < 0.35) r.vy = 0
        }
      }
    }
  }

  dispose() {
    this._clearRubble()
    this._torchFlames.length = 0
    this._torchHalos.length = 0
    this._vorpalBlades.length = 0

    if (this.group) {
      this.group.parent?.remove?.(this.group)
      disposeObject3D(this.group)
    }

    for (const g of this._geometries) g.dispose?.()
    for (const m of this._materials) m.dispose?.()
    this._geometries.length = 0
    this._materials.length = 0
  }
}
