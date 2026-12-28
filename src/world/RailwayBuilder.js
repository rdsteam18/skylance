// src/world/RailwayBuilder.js
// Continuous terrain-hugging ballast bed, instanced wooden sleepers, twin steel rails,
// and grand raised village railway stations (Firstia, Aetherwind, Tidewatch, Citadel).
import * as T from 'three'
import { box, cyl, group, glow } from '../core/kit.js'
import { rail } from './layout.js'
import { floorAt } from './terrain.js'
import { VILLAGE_STATIONS } from './VillageArchitect.js'
import { BOSS_ARENAS } from './WorldExpansion.js'

export function buildRailwayNetwork(scene, expressCurve = null) {
  const root = group(scene)
  root.name = 'RailwayNetwork'

  const sleeperGeo = new T.BoxGeometry(2.8, 0.14, 0.34)
  const sleeperMat = new T.MeshStandardMaterial({ color: 0x4b3322, roughness: 0.92 })
  const ballastGeo = new T.BoxGeometry(3.4, 0.28, 2.2)
  const ballastMat = new T.MeshStandardMaterial({ color: 0x5c5b59, roughness: 0.98 })
  const steelMat = new T.MeshStandardMaterial({ color: 0x9aa4b0, metalness: 0.9, roughness: 0.28 })
  const dummy = new T.Object3D()

  function layTrack(curve, count = 220, railColor = null) {
    const samples = curve.getSpacedPoints(count)
    const sleepers = new T.InstancedMesh(sleeperGeo, sleeperMat, samples.length)
    const ballast = new T.InstancedMesh(ballastGeo, ballastMat, samples.length)
    sleepers.receiveShadow = ballast.receiveShadow = true
    const leftPts = []
    const rightPts = []

    for (let i = 0; i < samples.length; i++) {
      const p = samples[i]
      const next = samples[Math.min(samples.length - 1, i + 1)]
      const prev = samples[Math.max(0, i - 1)]
      const yaw = Math.atan2(next.x - prev.x, next.z - prev.z)
      // Terrain-hugging floor clearance so tracks never disappear under hills
      const ty = Math.max(p.y, floorAt(p.x, p.z) + 0.24)

      dummy.position.set(p.x, ty - 0.08, p.z)
      dummy.rotation.set(0, yaw, 0)
      dummy.updateMatrix()
      ballast.setMatrixAt(i, dummy.matrix)

      dummy.position.set(p.x, ty + 0.08, p.z)
      dummy.updateMatrix()
      sleepers.setMatrixAt(i, dummy.matrix)

      const nx = Math.cos(yaw) * 0.72
      const nz = -Math.sin(yaw) * 0.72
      leftPts.push(new T.Vector3(p.x + nx, ty + 0.2, p.z + nz))
      rightPts.push(new T.Vector3(p.x - nx, ty + 0.2, p.z - nz))
    }
    ballast.instanceMatrix.needsUpdate = true
    sleepers.instanceMatrix.needsUpdate = true
    ballast.computeBoundingSphere()
    sleepers.computeBoundingSphere()
    root.add(ballast, sleepers)

    const mat = railColor
      ? new T.MeshStandardMaterial({ color: railColor, metalness: 0.85, roughness: 0.3 })
      : steelMat
    for (const pts of [leftPts, rightPts]) {
      const railCurve = new T.CatmullRomCurve3(pts)
      const tube = new T.Mesh(new T.TubeGeometry(railCurve, Math.min(200, count), 0.065, 6, false), mat)
      tube.receiveShadow = true
      root.add(tube)
    }
  }

  layTrack(rail, 220)
  if (expressCurve) layTrack(expressCurve, 180, 0xc7a35e)

  // 2. Grand Raised Boarding Stations at Firstia, Aetherwind, Tidewatch & Citadel
  const stationSpecs = [
    ...VILLAGE_STATIONS.map((s) => ({ ...s, label: s.name })),
    { id: 'citadel', name: 'Rabituza Citadel Station', x: 7.5, z: -352 },
  ]
  for (const st of stationSpecs) {
    const y = floorAt(st.x, st.z)
    const g = group(root, st.x, y, st.z)
    // Raised stone/wood boarding platform (0.85m flush with carriage step)
    box(g, 0x6f6860, 0, 0.42, 0, 5.2, 0.85, 16)
    // Yellow safety stripe edge
    box(g, 0xffcf40, -2.4, 0.86, 0, 0.28, 0.04, 15.8)
    // Sloped access ramps at both ends
    const rN = box(g, 0x605b55, 0, 0.32, -9.2, 4.6, 0.35, 3.0)
    rN.rotation.x = 0.24
    const rS = box(g, 0x605b55, 0, 0.32, 9.2, 4.6, 0.35, 3.0)
    rS.rotation.x = -0.24
    // Covered canopy roof + pillars
    box(g, 0x354656, 0.2, 4.2, 0, 5.8, 0.22, 14)
    for (const pz of [-5.5, 0, 5.5]) {
      cyl(g, 0x4b3b2c, -1.8, 2.4, pz, 0.14, 0.16, 3.6, 8)
      cyl(g, 0x4b3b2c, 2.0, 2.4, pz, 0.14, 0.16, 3.6, 8)
    }
    // Ticket booth & wooden waiting benches
    box(g, 0x7c4a2d, 1.4, 1.75, 0, 1.9, 1.85, 3.2)
    box(g, glow(0xffd27a, 2.0), 0.42, 2.0, 0, 0.08, 0.85, 1.4) // glowing ticket window
    box(g, 0x5c3728, 0.6, 1.15, -4.0, 0.75, 0.5, 2.4)
    box(g, 0x5c3728, 0.6, 1.15, 4.0, 0.75, 0.5, 2.4)
    // Glowing signboard
    box(g, glow(0xffe6a0, 1.8), -2.3, 3.7, 0, 0.15, 0.65, 4.2)
  }

  return root
}
