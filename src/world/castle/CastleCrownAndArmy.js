// src/world/castle/CastleCrownAndArmy.js
// Grand Castle Upper Crown (golden-and-slate royal keep dome, corner watchtower spire roofs,
// fluttering crimson-gold banners, elevated stone sky-arches, emissive top-battlement braziers)
// and Royal Army & Sentry Guards (10 armored soldiers: 4 watchtower ramparts, 2 gatehouse drawbridge,
// 4 smoothly patrolling the inner courtyard).
// ZERO external URLs, ZERO THREE.PointLights, ZERO per-frame allocations inside update().

import * as T from 'three'
import { CASTLE_ORIGIN, TOWERS, ROOMS, GATEHOUSE } from './CastleLayout.js'

const THRONE = ROOMS[0] // { x0: -14, x1: 14, z0: -38, z1: 8, h: 12, floorY: 0.2 }

export function buildCastleCrownAndArmy(
  scene,
  { origin = CASTLE_ORIGIN, groundY = () => 0 } = {},
) {
  const baseY = Number.isFinite(groundY(origin.x, origin.z)) ? groundY(origin.x, origin.z) : 0
  const root = new T.Group()
  root.name = 'CastleCrownAndArmyRoot'
  root.position.set(origin.x, baseY, origin.z)
  scene.add(root)

  const geometries = []
  const materials = []
  const banners = [] // { segments: Mesh[], phase: number, speed: number, amp: number }
  const flames = [] // { mesh: Mesh, baseScaleY: number, phase: number }
  const guards = []

  const trackGeo = (g) => {
    geometries.push(g)
    return g
  }
  const makeMat = (opts) => {
    const m = new T.MeshStandardMaterial(opts)
    materials.push(m)
    return m
  }

  // ---------------------------------------------------------------------------
  // Shared PBR Materials
  // ---------------------------------------------------------------------------
  const stoneMat = makeMat({ color: 0x6f7378, roughness: 0.88, metalness: 0.05 })
  const darkStoneMat = makeMat({ color: 0x454950, roughness: 0.9, metalness: 0.06 })
  const slateMat = makeMat({ color: 0x263547, roughness: 0.58, metalness: 0.28 })
  const slateLightMat = makeMat({ color: 0x354961, roughness: 0.52, metalness: 0.3 })
  const goldMat = makeMat({ color: 0xd9a841, roughness: 0.28, metalness: 0.86 })
  const darkGoldMat = makeMat({ color: 0xa67924, roughness: 0.36, metalness: 0.78 })
  const crimsonMat = makeMat({ color: 0x9b1c26, roughness: 0.78, metalness: 0.04, side: T.DoubleSide })
  const navyMat = makeMat({ color: 0x1a2d4c, roughness: 0.76, metalness: 0.12 })
  const steelMat = makeMat({ color: 0xb7c0c9, roughness: 0.3, metalness: 0.85 })
  const darkIronMat = makeMat({ color: 0x2c3138, roughness: 0.45, metalness: 0.75 })
  const woodMat = makeMat({ color: 0x5c3a21, roughness: 0.84, metalness: 0.04 })
  const skinMat = makeMat({ color: 0xd8b18f, roughness: 0.72, metalness: 0.02 })
  const flameOuterMat = makeMat({
    color: 0xffc85a,
    emissive: 0xff8c1a,
    emissiveIntensity: 2.4,
    roughness: 0.35,
  })
  const flameInnerMat = makeMat({
    color: 0xff621e,
    emissive: 0xff3405,
    emissiveIntensity: 2.2,
    roughness: 0.4,
  })
  const glassGlowMat = makeMat({
    color: 0xffe4a8,
    emissive: 0xffb347,
    emissiveIntensity: 1.35,
    roughness: 0.25,
    metalness: 0.2,
  })

  // Shared helper geometries
  const unitBox = trackGeo(new T.BoxGeometry(1, 1, 1))
  const unitCyl = trackGeo(new T.CylinderGeometry(1, 1, 1, 12))
  const unitCone = trackGeo(new T.ConeGeometry(1, 1, 12))

  function addBox(parent, x, y, z, sx, sy, sz, mat, rotY = 0, cast = true) {
    const m = new T.Mesh(unitBox, mat)
    m.position.set(x, y + sy * 0.5, z)
    m.scale.set(sx, sy, sz)
    if (rotY) m.rotation.y = rotY
    m.castShadow = cast
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  function addCyl(parent, x, y, z, r, h, mat, seg = 12, cast = true) {
    const g = seg === 12 ? unitCyl : trackGeo(new T.CylinderGeometry(r, r, h, seg))
    const m = new T.Mesh(g, mat)
    m.position.set(x, y + h * 0.5, z)
    if (seg === 12) m.scale.set(r, h, r)
    m.castShadow = cast
    m.receiveShadow = true
    parent.add(m)
    return m
  }

  // Emissive brazier (ZERO PointLights)
  function addBrazier(parent, x, y, z, s = 1.0, phase = 0) {
    addBox(parent, x, y, z, 0.72 * s, 0.18 * s, 0.72 * s, darkIronMat, 0, false)
    addCyl(parent, x, y + 0.18 * s, z, 0.18 * s, 0.68 * s, darkIronMat, 8, false)
    const bowl = new T.Mesh(trackGeo(new T.CylinderGeometry(0.52 * s, 0.28 * s, 0.36 * s, 8)), darkIronMat)
    bowl.position.set(x, y + 1.02 * s, z)
    bowl.receiveShadow = true
    parent.add(bowl)

    const outer = new T.Mesh(unitCone, flameOuterMat)
    outer.position.set(x, y + 1.56 * s, z)
    outer.scale.set(0.36 * s, 0.78 * s, 0.36 * s)
    parent.add(outer)

    const inner = new T.Mesh(unitBox, flameInnerMat)
    inner.position.set(x, y + 1.38 * s, z)
    inner.scale.set(0.32 * s, 0.42 * s, 0.32 * s)
    inner.rotation.y = 0.78
    parent.add(inner)

    flames.push({ mesh: outer, baseScaleY: 0.78 * s, phase })
    flames.push({ mesh: inner, baseScaleY: 0.42 * s, phase: phase + 1.3 })
  }

  // Multi-segment fluttering crimson-gold cloth banner (zero per-frame alloc)
  function addFlutterBanner(parent, x, y, z, length, width, rotY = 0, phase = 0, vertical = false) {
    const anchor = new T.Group()
    anchor.position.set(x, y, z)
    anchor.rotation.y = rotY
    parent.add(anchor)

    const segCount = 4
    const segLen = length / segCount
    const segGeo = trackGeo(new T.BoxGeometry(vertical ? width : segLen, vertical ? segLen : width, 0.06))
    const trimGeo = trackGeo(
      new T.BoxGeometry(vertical ? width * 0.26 : segLen * 0.96, vertical ? segLen * 0.96 : width * 0.22, 0.08),
    )

    const segments = []
    let curParent = anchor
    for (let i = 0; i < segCount; i++) {
      const pivot = new T.Group()
      if (i > 0) {
        if (vertical) pivot.position.set(0, -segLen, 0)
        else pivot.position.set(segLen, 0, 0)
      }
      curParent.add(pivot)

      const cloth = new T.Mesh(segGeo, crimsonMat)
      if (vertical) cloth.position.set(0, -segLen * 0.5, 0)
      else cloth.position.set(segLen * 0.5, 0, 0)
      cloth.castShadow = true
      pivot.add(cloth)

      const trim = new T.Mesh(trimGeo, goldMat)
      if (vertical) trim.position.set(0, -segLen * 0.5, 0.005)
      else trim.position.set(segLen * 0.5, 0, 0.005)
      pivot.add(trim)

      // Gold tail tip on final segment
      if (i === segCount - 1) {
        const tip = new T.Mesh(unitBox, goldMat)
        if (vertical) {
          tip.position.set(0, -segLen, 0)
          tip.scale.set(width + 0.06, 0.16, 0.09)
        } else {
          tip.position.set(segLen, 0, 0)
          tip.scale.set(0.18, width + 0.06, 0.09)
        }
        pivot.add(tip)
      }

      segments.push(pivot)
      curParent = pivot
    }

    banners.push({
      segments,
      phase,
      speed: 2.3 + (phase % 0.7),
      amp: vertical ? 0.09 : 0.14,
      vertical,
    })
  }

  // Sculpted stone arch spanning between two X points at a given base Y & Z
  function addStoneArchSpan(parent, xA, xB, z, yBase, archHeight, widthZ, thick) {
    const span = xB - xA
    const midX = (xA + xB) * 0.5
    const segs=16
    const segGeo=trackGeo(new T.BoxGeometry(1,thick,widthZ))
    for(let i=0;i<segs;i++){
      const a=i*Math.PI/segs,b=(i+1)*Math.PI/segs
      const x=midX-Math.cos(a)*span*.5,y=yBase+Math.sin(a)*archHeight
      const dx=midX-Math.cos(b)*span*.5-x,dy=yBase+Math.sin(b)*archHeight-y
      const block=new T.Mesh(segGeo,i%2===0?stoneMat:darkStoneMat)
      block.scale.x=Math.hypot(dx,dy)+.2
      block.position.set(x+dx/2,y+dy/2,z)
      block.rotation.z=Math.atan2(dy,dx)
      block.castShadow=block.receiveShadow=true
      parent.add(block)
    }
    // Keystone gold crest at crown
    addBox(parent, midX, yBase + archHeight - thick * 0.4, z, 1.15, thick * 1.35, widthZ + 0.28, goldMat)
  }

  // ---------------------------------------------------------------------------
  // 1. GRAND ROYAL KEEP DOME & UPPER CROWN (atop Throne Hall, y = 12.2)
  // ---------------------------------------------------------------------------
  const crownGroup = new T.Group()
  crownGroup.name = 'RoyalKeepCrown'
  root.add(crownGroup)

  const throneTopY = THRONE.floorY + THRONE.h // 12.2
  const throneCX = (THRONE.x0 + THRONE.x1) * 0.5 // 0
  const throneCZ = (THRONE.z0 + THRONE.z1) * 0.5 // -15
  const throneW = THRONE.x1 - THRONE.x0 // 28
  const throneD = THRONE.z1 - THRONE.z0 // 46

  // Solid stone roof deck slab sealing the Throne Hall ceiling cleanly
  addBox(crownGroup, throneCX, throneTopY - 0.5, throneCZ, throneW + 1.4, 1.1, throneD + 1.4, darkStoneMat)
  // Ornate gilded cornice trim around upper roof perimeter
  addBox(crownGroup, throneCX, throneTopY + 0.55, throneCZ, throneW + 2.0, 0.42, throneD + 2.0, goldMat)

  // Upper battlement crenellations around the Throne Hall roof
  for (let x = -13.5; x <= 13.5; x += 3.0) {
    addBox(crownGroup, x, throneTopY + 0.95, THRONE.z0 - 0.35, 1.45, 1.35, 0.9, stoneMat)
    addBox(crownGroup, x, throneTopY + 0.95, THRONE.z1 + 0.35, 1.45, 1.35, 0.9, stoneMat)
  }
  for (let z = -36; z <= 6; z += 3.5) {
    addBox(crownGroup, THRONE.x0 - 0.35, throneTopY + 0.95, z, 0.9, 1.35, 1.45, stoneMat)
    addBox(crownGroup, THRONE.x1 + 0.35, throneTopY + 0.95, z, 0.9, 1.35, 1.45, stoneMat)
  }

  // 4 Corner Royal Turrets anchoring the Throne Hall upper crown
  const turretOffsets = [
    [-13.5, THRONE.z0 + 0.5],
    [13.5, THRONE.z0 + 0.5],
    [-13.5, THRONE.z1 - 0.5],
    [13.5, THRONE.z1 - 0.5],
  ]
  turretOffsets.forEach(([tx, tz], idx) => {
    addCyl(crownGroup, tx, throneTopY + 0.5, tz, 2.35, 6.2, darkStoneMat, 12)
    addCyl(crownGroup, tx, throneTopY + 6.5, tz, 2.65, 0.55, goldMat, 12)
    const spire = new T.Mesh(trackGeo(new T.ConeGeometry(2.85, 7.6, 12)), slateMat)
    spire.position.set(tx, throneTopY + 10.85, tz)
    spire.castShadow = true
    crownGroup.add(spire)
    addCyl(crownGroup, tx, throneTopY + 14.5, tz, 0.14, 2.2, goldMat, 8, false)
    const orb = new T.Mesh(trackGeo(new T.SphereGeometry(0.32, 10, 8)), goldMat)
    orb.position.set(tx, throneTopY + 16.75, tz)
    crownGroup.add(orb)
    addFlutterBanner(crownGroup, tx, throneTopY + 16.4, tz, 3.2, 0.95, idx * 0.7, idx * 0.9, false)
  })

  // Grand Stepped Octagonal Keep Drum rising at center of Throne Hall roof
  addBox(crownGroup, throneCX, throneTopY + 0.5, throneCZ, 19.2, 2.6, 22.0, stoneMat)
  addBox(crownGroup, throneCX, throneTopY + 3.05, throneCZ, 19.8, 0.45, 22.6, darkGoldMat)

  const drumBaseY = throneTopY + 3.45
  const drumR = 8.4
  const drumH = 7.4
  addCyl(crownGroup, throneCX, drumBaseY, throneCZ, drumR, drumH, stoneMat, 16)
  // Upper & lower gilded drum rings
  addCyl(crownGroup, throneCX, drumBaseY - 0.1, throneCZ, drumR + 0.5, 0.65, goldMat, 16)
  addCyl(crownGroup, throneCX, drumBaseY + drumH - 0.45, throneCZ, drumR + 0.68, 0.75, goldMat, 16)

  // 12 decorative golden pilasters + glowing arched clerestory windows around the drum
  const pillarGeo = trackGeo(new T.CylinderGeometry(0.28, 0.34, drumH - 0.9, 8))
  const winGeo = trackGeo(new T.BoxGeometry(1.45, 3.8, 0.32))
  for (let i = 0; i < 12; i++) {
    const ang = (i / 12) * Math.PI * 2
    const px = throneCX + Math.cos(ang) * (drumR + 0.18)
    const pz = throneCZ + Math.sin(ang) * (drumR + 0.18)
    const pil = new T.Mesh(pillarGeo, goldMat)
    pil.position.set(px, drumBaseY + drumH * 0.5, pz)
    crownGroup.add(pil)

    const wAng = ((i + 0.5) / 12) * Math.PI * 2
    const wx = throneCX + Math.cos(wAng) * (drumR - 0.04)
    const wz = throneCZ + Math.sin(wAng) * (drumR - 0.04)
    const win = new T.Mesh(winGeo, glassGlowMat)
    win.position.set(wx, drumBaseY + 3.6, wz)
    win.rotation.y = -wAng + Math.PI * 0.5
    crownGroup.add(win)
  }

  // Grand Golden-and-Slate Royal Keep Dome (hemisphere in slate with 8 gilded meridian ribs)
  const domeBaseY = drumBaseY + drumH + 0.1
  const domeR = 8.9
  const domeGeo = trackGeo(new T.SphereGeometry(domeR, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.5))
  const dome = new T.Mesh(domeGeo, slateMat)
  dome.position.set(throneCX, domeBaseY, throneCZ)
  dome.scale.set(1, 1.08, 1)
  dome.castShadow = true
  dome.receiveShadow = true
  crownGroup.add(dome)

  // Gleaming golden equatorial band and alternate gold dome slice ribs
  const ribGeo = trackGeo(new T.TorusGeometry(domeR * 1.006, 0.26, 8, 28, Math.PI))
  for (let i = 0; i < 4; i++) {
    const rib = new T.Mesh(ribGeo, goldMat)
    rib.position.set(throneCX, domeBaseY, throneCZ)
    rib.rotation.y = (i / 4) * Math.PI
    rib.scale.set(1, 1.08, 1)
    crownGroup.add(rib)
  }
  const innerCapGeo = trackGeo(new T.SphereGeometry(domeR * 0.99, 16, 8, 0, Math.PI * 2, 0, 0.62))
  const goldCap = new T.Mesh(innerCapGeo, goldMat)
  goldCap.position.set(throneCX, domeBaseY + 0.28, throneCZ)
  goldCap.scale.set(1, 1.08, 1)
  crownGroup.add(goldCap)

  // Lantern Cupola + Tall Royal Finial Spire crowning the dome
  const cupolaY = domeBaseY + domeR * 1.06
  addCyl(crownGroup, throneCX, cupolaY - 0.5, throneCZ, 2.35, 0.75, goldMat, 12)
  addCyl(crownGroup, throneCX, cupolaY + 0.25, throneCZ, 1.85, 2.9, glassGlowMat, 12, false)
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2
    addCyl(
      crownGroup,
      throneCX + Math.cos(a) * 1.95,
      cupolaY + 0.25,
      throneCZ + Math.sin(a) * 1.95,
      0.16,
      2.9,
      goldMat,
      8,
      false,
    )
  }
  const cupolaRoof = new T.Mesh(trackGeo(new T.ConeGeometry(2.45, 4.6, 12)), goldMat)
  cupolaRoof.position.set(throneCX, cupolaY + 5.4, throneCZ)
  cupolaRoof.castShadow = true
  crownGroup.add(cupolaRoof)
  addCyl(crownGroup, throneCX, cupolaY + 7.6, throneCZ, 0.16, 3.6, goldMat, 8, false)
  const apexOrb = new T.Mesh(trackGeo(new T.SphereGeometry(0.55, 12, 10)), goldMat)
  apexOrb.position.set(throneCX, cupolaY + 11.3, throneCZ)
  crownGroup.add(apexOrb)
  // Royal summit pennant flying high over the kingdom
  addFlutterBanner(crownGroup, throneCX, cupolaY + 10.6, throneCZ, 5.2, 1.65, 0.35, 0.1, false)

  // Elevated Stone Sky-Arches spanning across the crown terrace & flying buttresses to side wings
  addStoneArchSpan(crownGroup, -13.0, 13.0, THRONE.z1 - 0.5, throneTopY + .9, 5.8, 1.35, 1.15)
  addStoneArchSpan(crownGroup, -13.0, 13.0, THRONE.z0 + 0.5, throneTopY + .9, 5.8, 1.35, 1.15)
  // Grand south & north flying buttress sky-arches linking Throne Hall down to east/west wings
  for (const zArch of [-29, -15, -1]) {
    addStoneArchSpan(crownGroup, -26.0, -13.5, zArch, 6.2, 7.6, 1.25, 1.05)
    addStoneArchSpan(crownGroup, 13.5, 26.0, zArch, 6.2, 7.6, 1.25, 1.05)
    // Buttress support pier anchored solidly on top of lower wing roof (y = 6.2)
    addBox(crownGroup, -26.0, 6.0, zArch, 1.8, 2.2, 1.8, darkStoneMat)
    addBox(crownGroup, 26.0, 6.0, zArch, 1.8, 2.2, 1.8, darkStoneMat)
  }

  // Emissive Fire Braziers lining the top Throne Hall battlements
  const crownBrazierCoords = [
    [-7.5, THRONE.z1 + 0.35],
    [7.5, THRONE.z1 + 0.35],
    [-7.5, THRONE.z0 - 0.35],
    [7.5, THRONE.z0 - 0.35],
    [THRONE.x0 - 0.35, -24],
    [THRONE.x0 - 0.35, -6],
    [THRONE.x1 + 0.35, -24],
    [THRONE.x1 + 0.35, -6],
  ]
  crownBrazierCoords.forEach(([bx, bz], i) => {
    addBrazier(crownGroup, bx, throneTopY + 2.3, bz, 0.85, i * 0.8)
  })

  // ---------------------------------------------------------------------------
  // 2. CORNER WATCHTOWER CONICAL SLATE SPIRES & BANNERS (±50, ±55)
  // ---------------------------------------------------------------------------
  const towersGroup = new T.Group()
  towersGroup.name = 'WatchtowerSpires'
  root.add(towersGroup)

  TOWERS.forEach((tw, idx) => {
    const deckY = tw.h // 17.0 (walkable parapet ring top in CastleBuilder)
    const eaveY = deckY + 5.8 // 22.8 (open belfry arcade so rampart sentry guards stay visible!)
    const pillarH = eaveY - deckY

    // 6 slender open stone arcade pillars supporting the towering conical roof
    for (let p = 0; p < 6; p++) {
      const ang = (p / 6) * Math.PI * 2 + Math.PI / 6
      const px = tw.x + Math.cos(ang) * 5.25
      const pz = tw.z + Math.sin(ang) * 5.25
      addCyl(towersGroup, px, deckY, pz, 0.42, pillarH, darkStoneMat, 8)
      addBox(towersGroup, px, deckY + pillarH - 0.4, pz, 1.05, 0.42, 1.05, goldMat)
    }

    // Cornice ring & dark stone drum collar under spire
    addCyl(towersGroup, tw.x, eaveY - 0.3, tw.z, 6.45, 0.65, darkStoneMat, 16)
    addCyl(towersGroup, tw.x, eaveY + 0.25, tw.z, 6.85, 0.42, goldMat, 16)

    // Tall conical slate spire roof
    const spireH = 12.6
    const spireMesh = new T.Mesh(trackGeo(new T.ConeGeometry(7.2, spireH, 16)), idx % 2 === 0 ? slateMat : slateLightMat)
    spireMesh.position.set(tw.x, eaveY + 0.55 + spireH * 0.5, tw.z)
    spireMesh.castShadow = true
    spireMesh.receiveShadow = true
    towersGroup.add(spireMesh)

    for(let row=1;row<10;row++){
      const radius=7.2*(1-row/10)
      addCyl(towersGroup,tw.x,eaveY+.55+spireH*row/10,tw.z,radius+.135,.14,slateLightMat,16,false)
    }
    // Decorative gold mid-band ring around spire cone
    addCyl(towersGroup, tw.x, eaveY + 5.2, tw.z, 4.48, 0.32, goldMat, 16, false)

    // Tall spire finial rod + gold orb + fluttering crimson-gold roof pennant
    const tipY = eaveY + 0.55 + spireH
    addCyl(towersGroup, tw.x, tipY - 0.2, tw.z, 0.16, 3.2, goldMat, 8, false)
    const finOrb = new T.Mesh(trackGeo(new T.SphereGeometry(0.42, 10, 8)), goldMat)
    finOrb.position.set(tw.x, tipY + 3.05, tw.z)
    towersGroup.add(finOrb)

    addFlutterBanner(towersGroup, tw.x, tipY + 2.4, tw.z, 4.4, 1.35, idx * 1.15, idx * 1.3, false)

    // Long vertical crimson-gold castle banner hanging gracefully down the outer wall face
    const outX = tw.x < 0 ? -1 : 1
    const outZ = tw.z < 0 ? -1 : 1
    addFlutterBanner(
      towersGroup,
      tw.x + outX * 4.55,
      deckY - 1.2,
      tw.z + outZ * 4.55,
      6.4,
      1.55,
      Math.atan2(outX, outZ),
      idx * 0.75 + 0.4,
      true,
    )

    // Pair of emissive sentinel braziers flanking the open arcade
    addBrazier(towersGroup, tw.x - outX * 2.8, deckY, tw.z + outZ * 3.1, 0.7, idx * 1.1)
    addBrazier(towersGroup, tw.x + outX * 3.1, deckY, tw.z - outZ * 2.8, 0.7, idx * 1.1 + 0.5)
  })

  // ---------------------------------------------------------------------------
  // 3. ROYAL ARMY & SENTRY GUARDS (10 Armored Soldiers)
  // ---------------------------------------------------------------------------
  const armyGroup = new T.Group()
  armyGroup.name = 'RoyalArmyGuards'
  root.add(armyGroup)

  // Shared soldier geometry kit
  const torsoGeo = trackGeo(new T.BoxGeometry(0.56, 0.74, 0.34))
  const tabardGeo = trackGeo(new T.BoxGeometry(0.44, 0.62, 0.37))
  const beltGeo = trackGeo(new T.BoxGeometry(0.59, 0.1, 0.38))
  const pauldronGeo = trackGeo(new T.SphereGeometry(0.18, 8, 6))
  const limbGeo = trackGeo(new T.BoxGeometry(0.17, 0.66, 0.18))
  const bootGeo = trackGeo(new T.BoxGeometry(0.19, 0.16, 0.28))
  const headGeo = trackGeo(new T.SphereGeometry(0.2, 10, 8))
  const helmDomeGeo = trackGeo(new T.CylinderGeometry(0.18, 0.23, 0.24, 10))
  const helmBrimGeo = trackGeo(new T.CylinderGeometry(0.28, 0.28, 0.05, 10))
  const plumeGeo = trackGeo(new T.BoxGeometry(0.08, 0.26, 0.36))
  const capeGeo = trackGeo(new T.BoxGeometry(0.54, 1.05, 0.05))
  const shieldBodyGeo = trackGeo(new T.BoxGeometry(0.5, 0.76, 0.07))
  const shieldTrimGeo = trackGeo(new T.BoxGeometry(0.12, 0.68, 0.09))
  const spearShaftGeo = trackGeo(new T.CylinderGeometry(0.028, 0.032, 2.85, 6))
  const spearBladeGeo = trackGeo(new T.ConeGeometry(0.075, 0.38, 4))
  const pennantGeo = trackGeo(new T.BoxGeometry(0.32, 0.2, 0.03))

  function createRoyalGuard(roleName, x, y, z, rotY = 0, patrol = null) {
    const g = new T.Group()
    g.name = roleName
    g.position.set(x, y, z)
    g.rotation.y = rotY
    armyGroup.add(g)

    // Left & Right Legs (pivoted at hip y = 0.76)
    const legL = new T.Group()
    legL.position.set(-0.14, 0.76, 0)
    const shinL = new T.Mesh(limbGeo, darkIronMat)
    shinL.position.set(0, -0.33, 0)
    const bootL = new T.Mesh(bootGeo, darkIronMat)
    bootL.position.set(0, -0.68, 0.04)
    legL.add(shinL, bootL)
    g.add(legL)

    const legR = new T.Group()
    legR.position.set(0.14, 0.76, 0)
    const shinR = new T.Mesh(limbGeo, darkIronMat)
    shinR.position.set(0, -0.33, 0)
    const bootR = new T.Mesh(bootGeo, darkIronMat)
    bootR.position.set(0, -0.68, 0.04)
    legR.add(shinR, bootR)
    g.add(legR)

    // Upper body pivot (subtle breathing / march bob)
    const body = new T.Group()
    body.position.set(0, 0.78, 0)
    g.add(body)

    const armor = new T.Mesh(torsoGeo, steelMat)
    armor.position.set(0, 0.37, 0)
    armor.castShadow = true
    body.add(armor)

    const tabard = new T.Mesh(tabardGeo, navyMat)
    tabard.position.set(0, 0.32, 0.01)
    body.add(tabard)

    const goldEmblem = new T.Mesh(unitBox, goldMat)
    goldEmblem.position.set(0, 0.42, 0.2)
    goldEmblem.scale.set(0.16, 0.34, 0.04)
    body.add(goldEmblem)

    const belt = new T.Mesh(beltGeo, goldMat)
    belt.position.set(0, 0.08, 0)
    body.add(belt)

    const pL = new T.Mesh(pauldronGeo, steelMat)
    pL.position.set(-0.34, 0.64, 0)
    const pR = new T.Mesh(pauldronGeo, steelMat)
    pR.position.set(0.34, 0.64, 0)
    body.add(pL, pR)

    // Flowing Crimson Cape
    const capePivot = new T.Group()
    capePivot.position.set(0, 0.68, -0.18)
    const capeMesh = new T.Mesh(capeGeo, crimsonMat)
    capeMesh.position.set(0, -0.52, -0.04)
    capeMesh.castShadow = true
    capePivot.add(capeMesh)
    capePivot.rotation.x = 0.14
    body.add(capePivot)

    // Head + Royal Steel Helmet + Gold Band + Crimson Plume
    const headPivot = new T.Group()
    headPivot.position.set(0, 0.88, 0)
    const face = new T.Mesh(headGeo, skinMat)
    const helm = new T.Mesh(helmDomeGeo, steelMat)
    helm.position.set(0, 0.11, 0)
    const brim = new T.Mesh(helmBrimGeo, goldMat)
    brim.position.set(0, 0.02, 0)
    const plume = new T.Mesh(plumeGeo, crimsonMat)
    plume.position.set(0, 0.32, -0.04)
    headPivot.add(face, helm, brim, plume)
    body.add(headPivot)

    // Left Arm + Kite Shield
    const armL = new T.Group()
    armL.position.set(-0.36, 0.62, 0)
    const sleeveL = new T.Mesh(limbGeo, navyMat)
    sleeveL.position.set(0, -0.28, 0.06)
    sleeveL.rotation.x = -0.35
    const shield = new T.Mesh(shieldBodyGeo, navyMat)
    shield.position.set(-0.14, -0.34, 0.28)
    shield.rotation.y = 0.28
    shield.castShadow = true
    const shV = new T.Mesh(shieldTrimGeo, goldMat)
    shV.position.set(-0.14, -0.34, 0.305)
    shV.rotation.y = 0.28
    const shH = new T.Mesh(unitBox, goldMat)
    shH.position.set(-0.14, -0.26, 0.305)
    shH.scale.set(0.46, 0.1, 0.09)
    shH.rotation.y = 0.28
    armL.add(sleeveL, shield, shV, shH)
    body.add(armL)

    // Right Arm + Tall Spear
    const armR = new T.Group()
    armR.position.set(0.36, 0.62, 0)
    const sleeveR = new T.Mesh(limbGeo, navyMat)
    sleeveR.position.set(0, -0.28, 0.06)
    sleeveR.rotation.x = -0.38
    const shaft = new T.Mesh(spearShaftGeo, woodMat)
    shaft.position.set(0.08, 0.45, 0.22)
    shaft.castShadow = true
    const blade = new T.Mesh(spearBladeGeo, steelMat)
    blade.position.set(0.08, 2.02, 0.22)
    const penn = new T.Mesh(pennantGeo, crimsonMat)
    penn.position.set(0.24, 1.72, 0.22)
    armR.add(sleeveR, shaft, blade, penn)
    body.add(armR)

    const guard = {
      name: roleName,
      group: g,
      body,
      legL,
      legR,
      armL,
      armR,
      headPivot,
      capePivot,
      baseY: y,
      baseRotY: rotY,
      phase: guards.length * 1.37,
      patrol, // null for stationary sentries, or { waypoints, segIndex, distInSeg, speed }
    }
    guards.push(guard)
    return guard
  }

  // (A) 4 Watchtower Rampart Sentry Guards (standing openly at y = 17.0 looking outward!)
  TOWERS.forEach((tw) => {
    const outX = tw.x < 0 ? -1 : 1
    const outZ = tw.z < 0 ? -1 : 1
    const gx = tw.x + outX * 3.15
    const gz = tw.z + outZ * 3.15
    const faceOut = Math.atan2(outX, outZ)
    createRoyalGuard(`Guard_Tower_${tw.id.toUpperCase()}`, gx, tw.h, gz, faceOut, null)
  })

  // (B) 2 Gatehouse Drawbridge Sentry Guards flanking the south approach (y = 0.5 timber deck)
  const bridgeTopY = 0.5
  const bridgeZ = GATEHOUSE.z1 - 1.5 // 67.5 (firmly inside the wooden drawbridge edge)
  createRoyalGuard('Guard_Gate_West', -2.55, bridgeTopY, bridgeZ, 0.08, null)
  createRoyalGuard('Guard_Gate_East', 2.55, bridgeTopY, bridgeZ, -0.08, null)

  // (C) 4 Actively Patrolling Courtyard Guards on smooth, collision-free closed loops
  const makePatrol = (pts, speed) => {
    const segLengths = []
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      segLengths.push(Math.hypot(b[0] - a[0], b[1] - a[1]))
    }
    return {
      pts,
      segLengths,
      segIndex: 0,
      segDist: 0,
      speed,
    }
  }

  // Loop 1: North Grand Avenue (in front of Throne Hall)
  createRoyalGuard(
    'Guard_Patrol_NorthAve',
    -2.2,
    0.16,
    13.0,
    0,
    makePatrol(
      [
        [-2.2, 12.2],
        [-2.2, 23.6],
        [0.0, 24.8],
        [2.2, 23.6],
        [2.2, 12.2],
        [0.0, 11.2],
      ],
      1.95,
    ),
  )

  // Loop 2: South Grand Avenue (between Fountain and Gatehouse)
  createRoyalGuard(
    'Guard_Patrol_SouthAve',
    2.2,
    0.16,
    50.0,
    Math.PI,
    makePatrol(
      [
        [2.2, 50.6],
        [2.2, 38.4],
        [0.0, 37.2],
        [-2.2, 38.4],
        [-2.2, 50.6],
        [0.0, 51.8],
      ],
      1.85,
    ),
  )

  // Loop 3: East Courtyard / Training Yard Border Walk (clear of trees & dummies)
  createRoyalGuard(
    'Guard_Patrol_EastCourt',
    20.0,
    0.16,
    17.0,
    0,
    makePatrol(
      [
        [19.5, 16.5],
        [25.2, 16.5],
        [25.2, 37.5],
        [19.5, 37.5],
      ],
      2.05,
    ),
  )

  // Loop 4: West Courtyard Garden Stone Walkway (straight center lane between hedges)
  createRoyalGuard(
    'Guard_Patrol_WestGarden',
    -35.0,
    0.15,
    30.3,
    Math.PI * 0.5,
    makePatrol(
      [
        [-36.5, 30.3],
        [-10.2, 30.3],
        [-10.2, 31.7],
        [-36.5, 31.7],
      ],
      1.9,
    ),
  )

  // ---------------------------------------------------------------------------
  // Zero-allocation update loop
  // ---------------------------------------------------------------------------
  function update(dt = 0.016, time = 0) {
    const safeDt = dt > 0 && dt < 0.25 ? dt : 0.016

    // 1. Animate fluttering crimson-gold cloth banners
    for (let i = 0; i < banners.length; i++) {
      const b = banners[i]
      const segs = b.segments
      for (let s = 0; s < segs.length; s++) {
        const wave = Math.sin(time * b.speed + b.phase - s * 0.85) * b.amp * (0.65 + s * 0.22)
        if (b.vertical) {
          segs[s].rotation.x = wave
          segs[s].rotation.z = Math.cos(time * (b.speed * 0.7) + b.phase - s * 0.6) * (b.amp * 0.35)
        } else {
          segs[s].rotation.y = wave
        }
      }
    }

    // 2. Subtle emissive brazier flame flicker
    for (let i = 0; i < flames.length; i++) {
      const f = flames[i]
      const pulse = 0.9 + Math.sin(time * 7.2 + f.phase) * 0.14 + Math.sin(time * 13.5 + f.phase * 1.7) * 0.06
      f.mesh.scale.y = f.baseScaleY * pulse
    }

    // 3. Animate Royal Army guards (sentries idle + patrollers smooth loop)
    for (let i = 0; i < guards.length; i++) {
      const gd = guards[i]
      const p = gd.patrol
      if (!p) {
        // Alert sentry breathing & slow watchful head turn
        gd.body.position.y = 0.78 + Math.sin(time * 1.6 + gd.phase) * 0.015
        gd.headPivot.rotation.y = Math.sin(time * 0.55 + gd.phase) * 0.34
        gd.capePivot.rotation.x = 0.12 + Math.sin(time * 2.1 + gd.phase) * 0.055
      } else {
        // Advance along closed waypoint loop
        const pts = p.pts
        const lens = p.segLengths
        p.segDist += p.speed * safeDt
        while (p.segDist >= lens[p.segIndex]) {
          p.segDist -= lens[p.segIndex]
          p.segIndex = (p.segIndex + 1) % pts.length
        }
        const a = pts[p.segIndex]
        const b = pts[(p.segIndex + 1) % pts.length]
        const segLen = lens[p.segIndex]
        const t = segLen > 0.0001 ? p.segDist / segLen : 0
        const nx = a[0] + (b[0] - a[0]) * t
        const nz = a[1] + (b[1] - a[1]) * t
        gd.group.position.x = nx
        gd.group.position.z = nz
        gd.group.position.y = gd.baseY

        // Smooth shortest-angle heading turn
        const targetYaw = Math.atan2(b[0] - a[0], b[1] - a[1])
        let diff = targetYaw - gd.group.rotation.y
        while (diff > Math.PI) diff -= Math.PI * 2
        while (diff < -Math.PI) diff += Math.PI * 2
        gd.group.rotation.y += diff * Math.min(1, safeDt * 7.5)

        // Rhythmic march cycle
        const stride = time * 5.6 + gd.phase
        const swing = Math.sin(stride) * 0.42
        gd.legL.rotation.x = swing
        gd.legR.rotation.x = -swing
        gd.armL.rotation.x = -swing * 0.38
        gd.armR.rotation.x = swing * 0.25
        gd.body.position.y = 0.78 + Math.abs(Math.sin(stride)) * 0.045
        gd.capePivot.rotation.x = 0.24 + Math.sin(stride * 2.0) * 0.07
        gd.headPivot.rotation.y = Math.sin(time * 0.8 + gd.phase) * 0.14
      }
    }
  }

  function dispose() {
    for (let i = 0; i < geometries.length; i++) geometries[i].dispose()
    for (let i = 0; i < materials.length; i++) materials[i].dispose()
    root.removeFromParent()
  }

  // Initial pose at t = 0
  update(0, 0)

  return { root, guards, update, dispose }
}
