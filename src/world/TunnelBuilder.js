// src/world/TunnelBuilder.js
// Scenic stone-arched highway, railway, and dungeon-exit tunnels with barrel-vault liners,
// structural stone/timber ribs, angled wing walls, mossy hillside crowns, and emissive
// interior lanterns (ZERO dynamic PointLights so WebGL2 never recompiles shaders).
import * as T from 'three'
import { group } from '../core/kit.js'
import { road, rail } from './layout.js'
import { floorAt, ground } from './terrain.js'

function createVaultGeometry(innerR, outerR, length, segments = 18) {
  const shape = new T.Shape()
  shape.absarc(0, 0, outerR, 0, Math.PI, false)
  shape.lineTo(-innerR, 0)
  shape.absarc(0, 0, innerR, Math.PI, 0, true)
  shape.closePath()
  const geo = new T.ExtrudeGeometry(shape, {
    depth: length,
    bevelEnabled: false,
    curveSegments: segments,
  })
  geo.translate(0, 0, -length * 0.5)
  geo.computeVertexNormals()
  return geo
}

function createArchRingGeometry(innerR, outerR, depth, segments = 18) {
  return createVaultGeometry(innerR, outerR, depth, segments)
}

function addLantern(parent, x, y, z, ironMat, glowMat) {
  const holder = new T.Mesh(new T.BoxGeometry(0.18, 0.14, 0.18), ironMat)
  holder.position.set(x, y + 0.16, z)
  const bulb = new T.Mesh(new T.BoxGeometry(0.24, 0.34, 0.24), glowMat)
  bulb.position.set(x, y - 0.04, z)
  const cap = new T.Mesh(new T.ConeGeometry(0.22, 0.18, 4), ironMat)
  cap.position.set(x, y + 0.26, z)
  cap.rotation.y = Math.PI * 0.25
  parent.add(holder, bulb, cap)
}

function buildStraightTunnel(root, opts, mats) {
  const {
    name,
    x,
    z,
    yaw,
    length = 26,
    innerW = 10.6,
    wallH = 2.8,
    thickness = 1.4,
    ribCount = 5,
    baseY = null,
    crown = true,
  } = opts
  const innerR = innerW * 0.5
  const outerR = innerR + thickness
  const y = baseY ?? Math.max(floorAt(x, z), ground(x, z))
  const g = group(root, x, y, z)
  g.name = name
  g.rotation.y = yaw

  const skirt = 2.4
  // Side abutment walls grounded below terrain so zero edge ever floats
  for (const s of [-1, 1]) {
    const wall = new T.Mesh(
      new T.BoxGeometry(thickness, wallH + skirt, length),
      mats.stone,
    )
    wall.position.set(s * (innerR + thickness * 0.5), (wallH - skirt) * 0.5, 0)
    wall.castShadow = wall.receiveShadow = true
    g.add(wall)

    // Interior dark stone dado curb along floor
    const curb = new T.Mesh(new T.BoxGeometry(0.45, 0.55, length), mats.dark)
    curb.position.set(s * (innerR - 0.22), 0.27, 0)
    curb.receiveShadow = true
    g.add(curb)
  }

  // Barrel-vault arch shell
  const vaultGeo = createVaultGeometry(innerR, outerR, length, 20)
  const vault = new T.Mesh(vaultGeo, mats.liner)
  vault.position.y = wallH
  vault.castShadow = vault.receiveShadow = true
  g.add(vault)

  // Heavy rusticated stone portals + keystones + flared wing walls at both ends
  const portalGeo = createArchRingGeometry(innerR - 0.08, outerR + 0.55, 1.85, 20)
  for (const end of [-1, 1]) {
    const pz = end * (length * 0.5 - 0.2)
    const portal = new T.Mesh(portalGeo, mats.portal)
    portal.position.set(0, wallH, pz)
    portal.castShadow = portal.receiveShadow = true
    g.add(portal)

    // Keystone block crowning the arch
    const keystone = new T.Mesh(new T.BoxGeometry(1.15, 1.35, 2.2), mats.trim)
    keystone.position.set(0, wallH + outerR + 0.15, pz)
    keystone.castShadow = true
    g.add(keystone)

    // Portal flanking pilasters & parapet cap
    for (const s of [-1, 1]) {
      const pilaster = new T.Mesh(new T.BoxGeometry(1.5, wallH + outerR * 0.72 + skirt, 2.0), mats.portal)
      pilaster.position.set(s * (innerR + thickness * 0.55), (wallH + outerR * 0.72 - skirt) * 0.5, pz)
      pilaster.castShadow = pilaster.receiveShadow = true
      g.add(pilaster)

      // Angled flared wing wall guiding road/rail smoothly into the portal
      const wing = new T.Mesh(new T.BoxGeometry(1.1, wallH + 1.8 + skirt, 5.2), mats.stone)
      wing.position.set(
        s * (innerR + thickness + 1.25),
        (wallH + 1.0 - skirt) * 0.5,
        pz + end * 2.7,
      )
      wing.rotation.y = end * s * 0.36
      wing.castShadow = wing.receiveShadow = true
      g.add(wing)
    }

    const headwall = new T.Mesh(new T.BoxGeometry(outerR * 2 + 1.2, 1.1, 1.9), mats.trim)
    headwall.position.set(0, wallH + outerR + 0.85, pz)
    headwall.castShadow = headwall.receiveShadow = true
    g.add(headwall)
  }

  // Interior structural stone/timber arch ribs + warm emissive ceiling lanterns
  const ribGeo = createArchRingGeometry(innerR - 0.14, innerR + 0.2, 0.55, 16)
  for (let i = 0; i < ribCount; i++) {
    const t = ribCount > 1 ? i / (ribCount - 1) - 0.5 : 0
    const rz = t * (length - 5.2)
    const rib = new T.Mesh(ribGeo, mats.timber)
    rib.position.set(0, wallH, rz)
    g.add(rib)
    // Twin emissive sconces + overhead crown lantern
    addLantern(g, 0, wallH + innerR - 0.55, rz, mats.iron, mats.glow)
    for (const s of [-1, 1]) {
      addLantern(g, s * (innerR - 0.42), wallH + 0.35, rz, mats.iron, mats.glow)
    }
  }

  // Natural mossy rocky hillside crown hugging the top and sides of the tunnel
  if (crown) {
    const mound = new T.Mesh(
      new T.CylinderGeometry(outerR * 0.92, outerR * 1.48, length * 0.88, 10, 1, false, 0, Math.PI),
      mats.moss,
    )
    mound.rotation.z = Math.PI * 0.5
    mound.rotation.y = Math.PI * 0.5
    mound.scale.set(1, 0.86, 1)
    mound.position.set(0, wallH - 0.8, 0)
    mound.castShadow = false
    mound.receiveShadow = true
    g.add(mound)
  }

  return { name, group: g, pos: new T.Vector3(x, y, z), innerR, wallH, length }
}

/**
 * Builds scenic stone-arched tunnels along the Northern Highway, Coastal Iron Rail,
 * and Castle Dungeon Exit (zero PointLights, full headroom for vehicles and trains).
 */
export function buildTunnels(scene) {
  const root = group(scene)
  root.name = 'WorldTunnels'
  const mats = {
    stone: new T.MeshStandardMaterial({ color: 0x6f6963, roughness: 0.94, metalness: 0.04 }),
    portal: new T.MeshStandardMaterial({ color: 0x7e766b, roughness: 0.88, metalness: 0.05 }),
    trim: new T.MeshStandardMaterial({ color: 0x9b907f, roughness: 0.84, metalness: 0.06 }),
    dark: new T.MeshStandardMaterial({ color: 0x3b3836, roughness: 0.96, metalness: 0.02 }),
    liner: new T.MeshStandardMaterial({ color: 0x45413e, roughness: 0.95, metalness: 0.02, side: T.DoubleSide }),
    timber: new T.MeshStandardMaterial({ color: 0x523726, roughness: 0.9 }),
    moss: new T.MeshStandardMaterial({ color: 0x5b6b43, roughness: 0.96 }),
    iron: new T.MeshStandardMaterial({ color: 0x26292e, roughness: 0.5, metalness: 0.72 }),
    glow: new T.MeshStandardMaterial({
      color: 0xffe4a0,
      emissive: 0xffab3b,
      emissiveIntensity: 2.3,
      roughness: 0.25,
    }),
  }

  const tunnels = []

  // 1. Northern Highway Stone Arch Tunnel (between Garage z=-62 and Crossing Ramp z=-204)
  const hZ = -152
  const hX = road(hZ)
  const hYaw = Math.atan2(road(hZ - 4) - road(hZ + 4), -8)
  tunnels.push(
    buildStraightTunnel(
      root,
      {
        name: 'NorthernHighwayTunnel',
        x: hX,
        z: hZ,
        yaw: hYaw,
        length: 26,
        innerW: 11.4,
        wallH: 2.8,
        thickness: 1.5,
        ribCount: 5,
        baseY: Math.max(0, ground(hX, hZ)),
        crown: true,
      },
      mats,
    ),
  )

  // 2. Coastal Iron Rail Mountain Arch Tunnel (east straight near x≈96, z≈-120)
  const rp = rail.getPointAt(0.72)
  const rt = rail.getTangentAt(0.72)
  tunnels.push(
    buildStraightTunnel(
      root,
      {
        name: 'CoastalRailTunnel',
        x: rp.x,
        z: rp.z,
        yaw: Math.atan2(rt.x, rt.z),
        length: 24,
        innerW: 7.4,
        wallH: 3.4,
        thickness: 1.35,
        ribCount: 5,
        baseY: Math.max(rp.y - 0.15, floorAt(rp.x, rp.z)),
        crown: true,
      },
      mats,
    ),
  )

  // 3. Royal Castle Dungeon Escape Tunnel Hood at (-300, -180)
  tunnels.push(
    buildStraightTunnel(
      root,
      {
        name: 'CastleEscapeTunnel',
        x: -300,
        z: -180,
        yaw: Math.PI * 0.5,
        length: 9,
        innerW: 4.8,
        wallH: 2.2,
        thickness: 0.9,
        ribCount: 3,
        baseY: floorAt(-300, -180),
        crown: true,
      },
      mats,
    ),
  )

  let pulse = 0
  return {
    root,
    tunnels,
    update(dt = 0) {
      pulse += Math.min(0.1, Math.max(0, dt))
      mats.glow.emissiveIntensity = 2.15 + Math.sin(pulse * 3.4) * 0.25
    },
  }
}
