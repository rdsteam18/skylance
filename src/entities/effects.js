import * as T from 'three'
import {
  V,
  PI,
  TAU,
  sin,
  cos,
  abs,
  min,
  max,
  group,
  box,
  gem,
  cyl,
  ring,
  random,
  batch,
  spriteMap,
  glow,
  standard,
  distance,
  shape,
} from '../core/kit.js'
import { floorAt } from '../world/terrain.js'
import { disposeObject } from '../stability/dispose.mjs'
import { sites } from '../world/layout.js'
import { ParticlePool } from '../core/pool.js'
import { tslMode } from '../core/kit.js'
import { clayPotGeo, flutedColumnGeo } from '../world/ProceduralGeoKit.js'
export function effects(scene, physics, sound) {
  const r = random(915),
    debris = [],
    items = [],
    flares = []
  const n = 420,
    pool = new ParticlePool(n),
    pos = new T.BufferAttribute(new Float32Array(n * 3), 3),
    cols = new T.BufferAttribute(new Float32Array(n * 3), 3)
  const size = new T.BufferAttribute(new Float32Array(n), 1),
    g = new T.BufferGeometry()
  g.setAttribute('position', pos)
  g.setAttribute('color', cols)
  g.setAttribute('tint', cols)
  g.setAttribute('width', size)
  const particleMat = tslMode
    ? new T.PointsMaterial({
        size: 0.45,
        map: spriteMap(),
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        opacity: 0.85,
      })
    : new T.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { tex: { value: spriteMap() } },
        vertexShader: `attribute vec3 tint;attribute float width;varying vec3 c;void main(){c=tint;vec4 p=modelViewMatrix*vec4(position,1.);gl_Position=projectionMatrix*p;gl_PointSize=clamp(width*740./-p.z,1.,176.);}`,
        fragmentShader: `uniform sampler2D tex;varying vec3 c;void main(){gl_FragColor=vec4(c,texture2D(tex,gl_PointCoord).a*.83);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  }`,
      })
  const emitter = new T.Points(g, particleMat)
  scene.add(emitter)
  emitter.frustumCulled = false
  const drops = new T.BufferGeometry(),
    coords = new Float32Array(2700)
  for (let i = 0; i < coords.length; i += 6) {
    coords[i] = r(-13, 13)
    coords[i + 1] = r(-9, 12)
    coords[i + 2] = r(-13, 13)
    coords[i + 3] = coords[i] - 0.079
    coords[i + 4] = coords[i + 1] + 0.479
    coords[i + 5] = coords[i + 2]
  }
  drops.setAttribute('position', new T.BufferAttribute(coords, 3))
  const rain = new T.LineSegments(
    drops,
    new T.LineBasicMaterial({ color: 0xe5eef3, transparent: true, depthWrite: false }),
  )
  scene.add(rain)
  function puff(pt, col, w = 0.31, s = 1, life = 0.74, up = 1.03) {
    pool.spawn(pt.x, pt.y, pt.z, col, w, r(-s, s), up + r(0, s), r(-s, s), life)
  }
  function flash(pt, color, kind = 'wave', rot = 0) {
    const mesh =
      kind === 'slash'
        ? shape(
            scene,
            new T.RingGeometry(1.56, 1.71, 36, 1, 0.34, 2.55),
            new T.MeshBasicMaterial({ color, transparent: true, side: 2, depthWrite: false }),
          )
        : shape(
            scene,
            new T.TorusGeometry(1, 0.027, 6, 64),
            new T.MeshBasicMaterial({ color, transparent: true, depthWrite: false }),
          )
    mesh.position.copy(pt)
    mesh.rotation.order = 'YXZ'
    mesh.rotation.set(-PI * 0.5, rot, 0)
    if (kind === 'slash') {
      mesh.position.y += 1.05
      mesh.rotation.x = -PI / 2 + r(-0.51, 0.51)
    }
    if (kind === 'portal') {
      mesh.rotation.x = 0
      mesh.position.y += 1.2
    }
    mesh.castShadow = false
    flares.push({ mesh, kind, t: 0 })
  }
  function crate(x, z, type = 'crate', quest = false) {
    const p = group(scene, x, floorAt(x, z), z),
      rock = type === 'pillar',
      fence = type === 'fence',
      barrel = type === 'barrel',
      stall = type === 'stall',
      pot = type === 'pot',
      lamp = type === 'lamp'
    if (rock) {
      shape(p, flutedColumnGeo(0.58, 2.72), 0x7f7182, 0, 0, 0)
      for (let y of [0.19, 2.65]) box(p, 0x484254, 0, y, 0, 1.17, 0.32, 1.17)
      for (let h of [0.53, 1.83]) cyl(p, glow(0xcb61fc), 0, h, 0, 0.605, 0.61, 0.076, 8)
    } else if (fence) {
      for (let s of [-1, 1]) box(p, 0x734431, s * 0.91, 0.69, 0, 0.17, 1.38, 0.18)
      for (let h of [0.46, 1.12]) box(p, 0x99532d, 0, h, 0, 2.1, 0.174, 0.111)
    } else if (barrel) {
      cyl(p, 0x8e5630, 0, 0.56, 0, 0.42, 0.46, 1.12, 10)
      for (let h of [0.18, 0.56, 0.94]) cyl(p, 0x2c2529, 0, h, 0, 0.465, 0.465, 0.07, 10)
    } else if (pot) {
      shape(p, clayPotGeo(), 0xb66042, 0, 0, 0)
    } else if (stall) {
      for (let s of [-1, 1]) for (let f of [-1, 1]) box(p, 0x623b2a, s * 1.1, 1.15, f * 0.55, 0.13, 2.3, 0.13)
      box(p, 0x9d643c, 0, 0.82, 0, 2.3, 0.14, 1.2)
      box(p, 0xc7402a, 0, 2.32, 0, 2.6, 0.12, 1.55).rotation.x = 0.22
    } else if (lamp) {
      cyl(p, 0x3b2c2a, 0, 1.75, 0, 0.09, 0.14, 3.5, 8)
      box(p, glow(0xffbe4a, 2.2), 0, 3.55, 0, 0.34, 0.44, 0.34)
    } else {
      box(p, 0x94522e, 0, 0.6, 0, 1.18, 1.19, 1.18)
      for (let s of [-1, 1]) {
        box(p, 0xd1964f, 0, 0.6, s * 0.61, 1.52, 0.139, 0.087).rotation.z = PI * 0.25
        for (let h of [0.105, 1.105]) box(p, 0xe0a665, 0, h, s * 0.61, 1.23, 0.131, 0.105)
        box(p, 0xd09a4f, s * 0.548, 0.6, 0, 0.151, 1.23, 1.25)
      }
    }
    batch(p, 100)
    items.push({ p, rock, fence, barrel, pot, stall, lamp, quest, broken: false, bounds: new T.Box3().setFromObject(p) })
  }
  for (let [x, z] of [
    [3.43, 80],
    [2.26, 79.8],
    [-3.41, 69],
    [-2.4, 69],
    [-1.2, 63],
    [3, 56],
    [-5, -58],
    [-2, -116],
    [1, -174],
    [-69, -6],
  ])
    crate(x, z)
  for (let x of [-7, -9, 8]) crate(x, 41, 'fence')
  for (let [x, z] of [[-4.8, 75], [4.6, 72], [-4.4, 59], [4.8, 84]]) crate(x, z, 'barrel')
  for (let [x, z] of [[-3.1, 77], [3.8, 66], [-3.6, 91]]) crate(x, z, 'pot')
  for (let [x, z] of [[-5.6, 65], [5.8, 78]]) crate(x, z, 'stall')
  for (let [x, z] of [[4.2, 48], [-4.5, 48], [3.6, -52]]) crate(x, z, 'lamp')
  for (let x of [-38, -16]) crate(x, -357, 'pillar')
  for (let i = 0; i < 6; i++)
    crate(-39 + 5 * sin((i * PI) / 3), -12 + 5 * cos((i * PI) / 3), i % 2 ? 'pillar' : 'crate', true)
  function smash(it) {
    it.p.visible = false
    it.broken = true
    sound.play('burst')
    for (let i = 0; i < 12; i++) {
      let rock = it.rock,
        p = it.p.position
      const colorHex = it.rock ? 0x786c7b : it.pot ? 0xb66042 : it.lamp ? 0x3b2c2a : it.stall ? 0xc7402a : 0xb17137
      const m = box(
        scene,
        colorHex,
        p.x + ((i % 3) - 1) * 0.37,
        p.y + 0.18 + Math.floor(i / 3) * (rock ? 0.61 : 0.29),
        p.z + r(-0.4, 0.4),
        r(0.18, 0.37),
        rock ? 0.46 : 0.24,
        r(0.126, 0.416),
      )
      const v = V(r(-4, 4), r(2, 6), r(-4, 4))
      debris.push({ m, v, b: physics?.spawn(m, v), life: 3.8 })
      puff(m.position, it.lamp ? 0xffe07d : 0xffcb81, 1.05, 2)
    }
  }
  return {
    puff,
    flash,
    items,
    smash,
    update(dt, cam, t, wet) {
      rain.visible = wet > 0.01
      if (rain.visible) {
        rain.position.copy(cam.position)
        rain.material.opacity = wet * 0.52
        for (let i = 1; i < coords.length; i += 6) {
          coords[i] -= dt * 19
          if (coords[i] < -9) coords[i] += 21
          coords[i + 3] = coords[i] + 0.479
        }
        drops.attributes.position.needsUpdate = true
      }
      if (debris.length) physics?.step(dt)
      for (let i = debris.length - 1; i >= 0; i--) {
        const a = debris[i],
          m = a.m
        if (a.b) physics.read(m, a.b)
        else {
          a.v.y -= dt * 12
          m.position.addScaledVector(a.v, dt)
          const h = floorAt(m.position.x, m.position.z) + 0.13
          if (m.position.y < h) {
            m.position.y = h
            a.v.y *= -0.32
            a.v.multiplyScalar(0.71)
          } else m.rotation.x += dt * 6
        }
        if ((a.life -= dt) < 0) {
          if (a.b) physics.release(a.b)
          disposeObject(m)
          debris.splice(i, 1)
        }
      }
      const active = pool.step(dt, pos.array, cols.array, size.array)
      g.setDrawRange(0, active)
      pos.needsUpdate = cols.needsUpdate = size.needsUpdate = true
      for (let i = flares.length - 1; i >= 0; i--) {
        const a = flares[i],
          m = a.mesh
        a.t += dt * (a.kind === 'slash' ? 4.5 : a.kind === 'portal' ? 0.6 : 1.6)
        m.material.opacity = 1 - a.t
        m.scale.setScalar(a.kind === 'wave' ? a.t * 7 : a.kind === 'slash' ? 1 + a.t * 0.4 : 1)
        if (a.t > 1) {
          disposeObject(m)
          flares.splice(i, 1)
        }
      }
    },
  }
}
