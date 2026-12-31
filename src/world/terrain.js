import * as T from 'three'
import FastNoiseLite from 'fastnoise-lite'
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js'
import {
  V,
  group,
  shape,
  gem,
  rod,
  cyl,
  box,
  standard,
  random,
  batch,
  sin,
  cos,
  PI,
  hypot,
  abs,
  min,
  max,
  lerp,
  clamp,
  smoothstep,
} from '../core/kit.js'
import { road, trailD, arena, coast, track, length } from './layout.js'
import { surface, gust, applyTriplanarCliff } from '../shaders/surfaces.js'
import { packedTextures } from '../shaders/texture-pack.js'
import { activeBVH } from './bvh.js'
const X0 = -640,
  Z0 = -512,
  N = 449,
  H = 385
const f = new FastNoiseLite(273)
f.SetFrequency(0.014)
f.SetFractalType(FastNoiseLite.FractalType.FBm)
export const noise = (x, z) => f.GetNoise(x, z)
function makeHeight() {
  const h = new Float32Array(N * H),
    flow = h.slice(),
    water = h.slice()
  for (let j = 0; j < H; j++)
    for (let i = 0; i < N; i++) {
      const x = i * 2 + X0,
        z = j * 2 + Z0
      const wild = smoothstep(abs(x), 76, 220),
        n = noise(x, z)
      const d = min(abs(x - road(z)), abs(x - 13), trailD(x, z))
      const slope = wild * 24 * (1 - abs(noise(2 * x, 2 * z))) + n * 7 + 1.6
      let y =
        slope *
        smoothstep(d, 5, 28) *
        smoothstep(hypot(x + 27, z + 366), 24, 49) *
        smoothstep(hypot(x, z - 73), 46, 69)
      if (x > 0) y *= 0.2
      y = lerp(y, -9, smoothstep(x - coast(z), -9, 18))
      if (z < -234 && z > -329)
        y = lerp(y, -8, smoothstep(-z, 234, 261) * smoothstep(z, -329, -296) * smoothstep(x, -34, -8))
      h[i + j * N] = y
    }
  // Transport water downhill and deposit eroded sediment below the talus slope.
  for (let k = 0; k < 6; k++) {
    for (let i = N + 1; i < h.length - N - 1; i++) {
      let low = i
      for (let j of [i - 1, i + 1, i - N, i + N]) if (h[j] + water[j] < h[low] + water[low]) low = j
      const out = min(0.05 + water[i], max(0, (h[i] - h[low]) * 0.35))
      const sediment = out * max(0, h[i] - h[low] - 0.38) * 0.22
      flow[low] += out
      h[i] -= sediment
      h[low] += sediment
    }
    for (let i = 0; i < h.length; i++) {
      water[i] = flow[i] * 0.7
      flow[i] = 0
    }
  }
  return (x, z) => {
    let u = clamp((x - X0) / 2, 0, N - 1.01),
      v = clamp((z - Z0) / 2, 0, H - 1.01)
    const i = (u | 0) + (v | 0) * N
    u %= 1
    v %= 1
    return lerp(lerp(h[i], h[i + 1], u), lerp(h[i + N], h[i + N + 1], u), v)
  }
}
const rectBlend = (x, z, cx, cz, hx, hz, feather) =>
  1 - smoothstep(max(abs(x - cx) - hx, abs(z - cz) - hz), 0, feather)
const originalGround = makeHeight()
export function ground(x, z) {
  let h = originalGround(x, z)
  // Firstia west houses district
  h = lerp(h, 1.2, rectBlend(x, z, -70, 76, 24, 49, 14))
  // Frontier Keep & west approach road
  h = lerp(h, 2, rectBlend(x, z, -320, 66, 38, 38, 18))
  if (x < -92 && x > -290) h = lerp(h, 2, 1 - smoothstep(abs(z - 66), 5, 16))
  // 31-house western village (180x180m centered at -220, -30)
  h = lerp(h, 2, rectBlend(x, z, -220, -30, 92, 92, 26))
  // Connecting avenue between western village north gate and castle drawbridge
  h = lerp(h, 2, rectBlend(x, z, -220, -135, 8, 18, 12))
  // Castle Stage 1 plateau (-220, -220) + dungeon escape tunnel exit (-300, -180)
  h = lerp(h, 2, rectBlend(x, z, -220, -220, 72, 75, 26))
  h = lerp(h, 2, rectBlend(x, z, -300, -180, 10, 10, 14))
  // Huge open Ashfall Maidan battlefield (-435, -135, 184x184m flat at y=2.0m)
  h = lerp(h, 2, rectBlend(x, z, -435, -135, 92, 92, 32))
  // Gentle approach trail between dungeon tunnel exit (-300, -180) and Maidan east gate (-345, -135)
  const ashT = clamp(((x + 300) * -45 + (z + 180) * 45) / 4050, 0, 1)
  const ashD = hypot(x + 300 + 45 * ashT, z + 180 - 45 * ashT)
  h = lerp(h, 2, 1 - smoothstep(ashD, 7, 18))
  // Carve recessed moat channel around castle outer walls so moat water is visible
  const moat =
    rectBlend(x, z, -220, -220, 62, 67, 2.2) * (1 - rectBlend(x, z, -220, -220, 53.5, 58.5, 1.5))
  h = lerp(h, 0.55, moat)
  // Regional settlements & land boss arenas
  h = lerp(h, 1.5, rectBlend(x, z, -72, -135, 30, 28, 20))
  h = lerp(h, 1.5, rectBlend(x, z, -96, -210, 18, 18, 18))
  h = lerp(h, 1.5, rectBlend(x, z, -85, -305, 26, 26, 18))
  h = lerp(h, 1.5, rectBlend(x, z, -85, -268, 10, 18, 12))
  // Emerald Lake (-56, -54) — swimmable inland lake near Golden Plains
  const eLake = 1 - smoothstep(hypot((x + 56) / 22, (z + 54) / 15), 0.55, 1.15)
  h = lerp(h, -4.4, eLake)
  // Azure Lake (48, -18) — swimmable coastal lake east of Firstia
  const aLake = 1 - smoothstep(hypot((x - 48) / 20, (z + 18) / 16), 0.55, 1.15)
  h = lerp(h, -4.6, aLake)
  // Silver River — winding swimmable river connecting Azure Lake out into the ocean
  if (x > 42 && x < 142) {
    const rz = -18 - 8 * smoothstep(x, 48, 130) + sin(x * 0.085) * 4.2
    const riv = 1 - smoothstep(abs(z - rz), 4.0, 11.0)
    const endFade = smoothstep(x, 42, 54)
    h = lerp(h, -3.9, riv * endFade)
  }
  return h
}
export function floorAt(x, z) {
  if (x > 0.27 && x < 4.33 && z < -194.65 && z > -205.16)
    return 0.1 + clamp(Math.round((-195 - z) / 0.7), 0, 14) * 0.121
  if (
    (abs(x - 9.4) < 1.72 && (abs(z - 72) < 9.5 || abs(z + 204) < 9.5)) ||
    (abs(x + 1) < 1.72 && abs(z + 352) < 9.5)
  )
    return 0.53
  // Castle south drawbridge spanning the recessed moat
  if (abs(x + 220) < 3.6 && z >= -163.5 && z <= -150.5) return 2.5
  // Moonlit Sea Shrine raised deck & south stone causeway to shore (88, -230)
  if (hypot(x - 88, z + 260) < 14.3 || (abs(x - 88) < 2.6 && z >= -248 && z <= -225)) return 0.2
  // Tidewatch Harbor extended ocean pier (x=74..144, z=-85)
  if (abs(z + 85) < 2.4 && x >= 74 && x <= 144) return 0.55
  // Rabituza Sky Citadel raised summit courtyard (-85, -305, radius 22m, +1.08m above 1.5m plateau)
  if (hypot(x + 85, z + 305) < 22.0) return 2.58
  if (z < -233 && z > -330 && (abs(x - road(z)) < 4.6 || abs(x - 9) < 4.2)) return max(0, ground(x, z))
  if (hypot(x + 27, z + 366) < 21) return 0.093
  if (activeBVH) return activeBVH.heightAt(x, z, ground(x, z))
  return ground(x, z)
}
export function landscape(scene, obstacles, optimizer) {
  const r = random(),
    env = group(scene),
    grassland = surface('earth', 0xffffff)
  grassland.vertexColors = true
  // Triplanar cliff mapping prevents UV stretching on steep slopes and rock faces
  const cliffPack = packedTextures('earth', 256, null, 1, 8)
  applyTriplanarCliff(grassland, cliffPack.map, 0.14)
  const A = new T.Color(),
    B = new T.Color(),
    chunks = []
  for (let x = X0; x < 256; x += 64)
    for (let z = Z0; z < 256; z += 64) {
      const g = new T.PlaneGeometry(64, 64, 32, 32).rotateX(-PI / 2)
      const { position: p, uv } = g.attributes,
        colors = []
      for (let i = 0; i < p.count; i++) {
        const X = x + 32 + p.getX(i),
          Z = z + 32 + p.getZ(i),
          y = ground(X, Z)
        const slope = abs(y - ground(X + 1, Z)) + abs(y - ground(X, Z + 1))
        p.setY(i, y)
        uv.setXY(i, X / 5, Z / 5)
        let n = noise(X * 6, Z * 6),
          l = abs(X - road(Z)),
          a = trailD(X, Z)
        A.set(0x8b9f46).lerp(B.set(0xe2ac38), clamp(noise(X * 3, Z * 3) + 0.56, 0, 1))
        if (y < -0.5) A.set(0xd0b77b)
        A.lerp(B.set(0x84766a), smoothstep(slope, 0.45, 1.25))
        const ashT = clamp(((X + 300) * -45 + (Z + 180) * 45) / 4050, 0, 1)
        const ashTrail = hypot(X + 300 + 45 * ashT, Z + 180 - 45 * ashT)
        A.lerp(B.set(0xe1ae6c), 1 - smoothstep(min(a * 1.8, l, ashTrail) + n * 1.6, 3.25, 5.4))
        A.multiplyScalar(0.96 + 0.24 * n)
        colors.push(A.r, A.g, A.b)
      }
      // Remove the terrain skin over the stairwell before BVH construction.
      if(x<=-254 && x+64>=-259 && z<=-215 && z+64>=-230){
        const keep=[],idx=g.index.array
        for(let i=0;i<idx.length;i+=3){
          const cx=x+32+(p.getX(idx[i])+p.getX(idx[i+1])+p.getX(idx[i+2]))/3
          const cz=z+32+(p.getZ(idx[i])+p.getZ(idx[i+1])+p.getZ(idx[i+2]))/3
          if(cx>=-260 && cx<=-254 && cz>=-230 && cz<=-214)continue
          keep.push(idx[i],idx[i+1],idx[i+2])
        }
        g.setIndex(keep)
      }
      g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
      g.computeVertexNormals()
      if (optimizer) {
        const indices = new Uint32Array(g.index.array),
          [remap] = optimizer.reorderMesh(indices, true, false)
        g.index.array.set(indices)
        for (const attr of Object.values(g.attributes)) {
          const copy = attr.array.slice(),
            n = attr.itemSize
          for (let i = 0; i < attr.count; i++)
            for (let j = 0; j < n; j++) attr.array[remap[i] * n + j] = copy[i * n + j]
        }
      }
      const m = shape(scene, g, grassland, x + 32, 0, z + 32)
      m.castShadow = false
      chunks.push(m)
    }
  const highway = surface('road', 0x575260),
    line = standard(0xffdda1)
  highway.polygonOffset = line.polygonOffset = true
  highway.polygonOffsetFactor = line.polygonOffsetFactor = -1
  highway.polygonOffsetUnits = line.polygonOffsetUnits = -1
  for (let [offset, width, mat] of [
    [0, 9, highway],
    [-4.05, 0.13, line],
    [4.05, 0.13, line],
    [0, 0.11, line],
  ]) {
    const g = new T.PlaneGeometry(width, 393, 1, 393).rotateX(-PI / 2)
    const { position: p, uv } = g.attributes
    for (let i = 0; i < p.count; i++) {
      const z = p.getZ(i) - 241.5,
        x = p.getX(i) + offset + road(z)
      p.setXYZ(i, x, max(0, ground(x, z)) + (width === 9 ? 0.068 : 0.091), z)
      uv.setXY(i, uv.getX(i), z / 7)
    }
    g.computeVertexNormals()
    const roadMesh=shape(scene,g,mat)
    roadMesh.castShadow=false
    if(width===9)chunks.push(roadMesh)
  }
  // Layered silhouettes beyond the playable terrain.
  for (let k = 0; k < 3; k++)
    for (let i = 0; i < 60; i++) {
      let x = r(-285, 285),
        z = k === 0 ? r(-570, -460) : r(-430, 180)
      if (k) x = (k === 1 ? -1 : 1) * r(205, 280)
      let h = r(32, 132),
        w = r(31, 78)
      if(x< -200)x-=430
      const spire = cyl(env, 0x555875, x, h * 0.4 - 10, z, w * 0.09, w, h, 7)
      spire.rotation.z = r(-0.32, 0.32)
      if (h > 90)
        cyl(env, 0xf7d7bc, x, h * 0.84 - 8, z, w * 0.06, w * 0.24, h * 0.15, 7).rotation.z =
          spire.rotation.z
    }
  for (let i = 0; i < 19; i++) {
    let x = r(-125, 126),
      z = r(-169, -104)
    if (
      abs(x) < 28 ||
      abs(x - 60) < 18 ||
      hypot(x + 72, z + 135) < 48 ||
      hypot(x - 68, z + 85) < 46 ||
      (abs(x + 220) < 110 && abs(z + 30) < 110)
    )
      continue
    const h = r(17, 51),
      w = r(9, 21)
    gem(env, 0x716677, x, h * 0.18, z, w, h * 0.77, w * 0.75).rotation.z = r(-0.43, 0.43)
    gem(env, 0x535b73, x + 4, h * 0.12, z - 2, w * 0.8, h * 0.78, w * 0.94)
  }
  // A hollow basalt grotto made from a signed scalar field.
  for (let j = 0; j < 2; j++) {
    const cave = new MarchingCubes(28, standard(j ? 0x786354 : 0x67554c), false, false, 12000)
    cave.isolation = 0
    for (let x = 0; x < 28; x++)
      for (let y = 0; y < 28; y++)
        for (let z = 0; z < 28; z++) {
          const X = x / 14 - 1,
            Y = y / 14 - 1,
            Z = z / 14 - 1
          cave.setCell(
            x,
            y,
            z,
            min(
              0.8 - hypot(X, Y + 0.43, Z * 0.75) + 0.07 * sin(x * 3 + y),
              hypot(X, Y + 0.32) - 0.32,
              0.86 - abs(Z),
            ),
          )
        }
    cave.update()
    cave.scale.set(13, 14, 15)
    cave.position.set(-69, 6, -20 - 21 * j)
    cave.castShadow = cave.receiveShadow = true
    scene.add(cave)
  }
  batch(env, 150)
  return { chunks }
}
export function vegetation(scene, obstacles, profile = { grass: 52000, trees: 1 }) {
  const r = random(88),
    nature = group(scene),
    trunks = group(scene)
  const leaf = gust(surface('leaf', 0xffbf37)),
    fern = gust(standard(0x838632)),
    scarlet = gust(standard(0xe55b22))
  const candidates=[];let trees=0
  function tree(x, z, s = 1, kind = 0) {
    trees++
    const y = ground(x, z),
      g = group(trunks, x, y, z)
    g.scale.setScalar(s)
    cyl(g, 0x583935, 0, 2.2, 0, 0.16, 0.44, 5, 7)
    if (!kind) {
      for (let j = 0; j < 4; j++)
        cyl(g, 0x345749 + j * 0x070702, 0, 2.45 + j * 1.15, 0, 0, 2 - j * 0.25, 3.9, 7)
    } else {
      for (let j = 0; j < 7; j++) {
        const dx = sin(j * 2.4) * 1.78,
          dz = cos(j * 2.4) * 1.63,
          h = r(4.1, 5.4) + (j === 0 ? 1.25 : 0)
        rod(g, 0x674031, [0, 2.34, 0], [dx, h, dz], 0.16, 0.081)
        gem(
          g,
          kind === 1 ? leaf : kind === 2 ? scarlet : fern,
          dx,
          h,
          dz,
          r(1.52, 2.3),
          r(1.4, 2.1),
          1.85,
        )
      }
    }
    const radius=.36*s
    const trunk=new T.Box3(V(x-radius,y-.25,z-radius),V(x+radius,y+4*s,z+radius))
    trunk.treeRadius=radius
    obstacles.push(trunk)
  }
  for (let i = 0; i < 900; i++) {
    let x = r(-201, 121),
      z = r(-430, 155)
    if (
      abs(x - road(z)) < 7 ||
      abs(x - 13) < 5 ||
      trailD(x, z) < 4 ||
      x > coast(z) - 7 ||
      hypot(x + 27, z + 366) < 29 ||
      hypot(x, z - 74) < 42 ||
      (abs(x - 5) < 16 && z < -180) ||
      (abs(x + 65) < 16 && abs(z + 30) < 30) ||
      (abs(x + 220) < 95 && abs(z + 30) < 95) ||
      (abs(x + 220) < 70 && abs(z + 220) < 74) ||
      (abs(x + 320) < 30 && abs(z - 66) < 30) ||
      hypot(x + 85, z + 305) < 28 ||
      hypot(x + 96, z + 210) < 20 ||
      ground(x, z) < -1.1
    )
      continue
    if (i % 3 === 0){
      const rock=gem(nature,0x76665c,x,ground(x,z),z,r(.5,2.7),r(.3,1.75),r(.9,2))
      rock.rotation.y=i
      obstacles.push(new T.Box3().setFromObject(rock,true))
    }
    else candidates.push([x, z, r(0.51, 1.66), i % 7 < 4 ? 0 : 1 + (i % 3)])
  }
  for (let a of [
    [-6.2, 78, 1.36, 1],
    [9.7, 85, 1.23, 2],
    [-8, 58, 1.4, 2],
    [7.5, 62, 0.94, 1],
    [-12, 48, 1, 1],
    [20, 82, 1.1, 1],
    [6, 96, 1.3, 1],
    [-10, 99, 1.4, 2],
    [-17, 68, 1.6, 1],
    [-7, 23, 1.1, 2],
    [15, 35, 1.4, 2],
  ])
    tree(...a)
  // Keep the town landmarks, then distribute the rest of the tier's budget across the wilderness.
  const totalTrees=trees+candidates.length,target=Math.floor(totalTrees*profile.trees)
  for(let i=0;trees<target;i++)tree(...candidates[i])
  // Pebbles, broken flagstones and flower clusters along the main path.
  for (let i = 0; i < 680; i++) {
    const z = r(36, 105),
      x = r(-6, 6),
      edge = abs(x) > 3.3
    if (edge && r() > 0.53) {
      gem(nature, 0x758032, x, 0.1, z, 0.36, r(0.12, 0.48), 0.31)
      for (let j = 0; j < 4; j++)
        gem(
          nature,
          [0xffbb16, 0xfff4b2, 0xf96826][i % 3],
          x + r(-0.35, 0.35),
          r(0.23, 0.55),
          z + r(-0.25, 0.25),
          0.085,
          0.066,
          0.085,
        )
    } else {
      let w = r(0.036, edge ? 0.48 : 0.23)
      let o = gem(
        nature,
        [0xa78457, 0xe5c189, 0xbc9063, 0xe1b57a][i % 4],
        x,
        0.005,
        z,
        w,
        w * (edge ? 0.68 : 0.135),
        w * 0.74,
      )
      o.rotation.y = i
    }
  }
  batch(nature, 80)
  batch(trunks, 87)
  const data = [],
    colors = []
  for (let j = 0; j < 6; j++) {
    const a = j * 2.4,
      x = cos(a) * 0.14,
      z = sin(a) * 0.14,
      h = r(0.46, 1.1)
    data.push(x - 0.052, 0, z, x + 0.052, 0, z, x * 2, h, z * 2)
    colors.push(0.32, 0.29, 0.14, 0.42, 0.4, 0.21, 1.36, 1.26, 0.81)
  }
  const g = new T.BufferGeometry()
  g.setAttribute('position', new T.Float32BufferAttribute(data, 3))
  g.setAttribute('color', new T.Float32BufferAttribute(colors, 3))
  g.computeVertexNormals()
  const tuft = gust(standard(0xffffff, { vertexColors: true, side: T.DoubleSide }))
  const grass = new T.InstancedMesh(g, tuft, profile.grass),
    dummy = new T.Object3D()
  for (let i = 0; i < grass.count; i++) {
    let x, z, d
    do {
      z = i % 4 === 0 ? r(27, 114) : r(-424, 155)
      x = i % 4 === 0 ? r(-15, 15) : r(-152, 109)
      d = abs(x - road(z))
    } while (
      d < (z < -44 ? 4.6 : r(3.05, 4.3)) ||
      abs(x - 13) < 2.5 ||
      x > coast(z) - 6 ||
      hypot(x + 27, z + 366) < 22 ||
      trailD(x, z) < 1.85 ||
      (abs(x + 220) < 92 && abs(z + 30) < 92) ||
      (abs(x + 220) < 65 && abs(z + 220) < 70) ||
      hypot(x + 85, z + 305) < 25 ||
      ground(x, z) < -1.1
    )
    dummy.position.set(x, ground(x, z) - 0.045, z)
    dummy.rotation.y = r(0, PI)
    dummy.scale.set(r(1.1, 2.5), r(0.2, 0.82), 1.6)
    dummy.updateMatrix()
    grass.setMatrixAt(i, dummy.matrix)
    grass.setColorAt(i, new T.Color([0xffbf42, 0xf5c855, 0xbbbf3d, 0xe5ac29, 0xffdc77][i % 5]))
  }
  grass.receiveShadow = true
  scene.add(grass)
  return {grass,trees,totalTrees,trunks,nature}
}
