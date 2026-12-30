import * as T from 'three'
import {
  V,
  PI,
  TAU,
  cos,
  sin,
  hypot,
  min,
  max,
  clamp,
  damp,
  lerp,
  group,
  shape,
  box,
  rod,
  gem,
  cyl,
  ball,
  ring,
  glow,
  standard,
  disc,
  batch,
} from '../core/kit.js'
import { surface } from '../shaders/surfaces.js'
import { floorAt } from '../world/terrain.js'
const navy = 0x20304c,
  ink = 0x141c2c,
  blue = 0x2b4657,
  gold = 0xffb547,
  bone = 0xffedc7,
  red = 0xff3717,
  hide = 0x693e2a
const aqua = glow(0x15faff, 3.5),
  amber = glow(0xff6217, 2),
  ivory = standard(0xfff5dc, { roughness: 0.34, metalness: 0.13 })
const down = V(0, -1, 0)
function segment(obj, start, end) {
  obj.position.copy(start)
  const v = end.clone().sub(start)
  const len = v.length()
  if (len < 1e-5) {
    obj.scale.y = 1e-5
    return
  }
  obj.scale.y = len
  obj.quaternion.setFromUnitVectors(down, v.multiplyScalar(1 / len))
}
// Each joint bends toward its pole in the plane through the target and root.
function chain(a, b, start, goal, pole, len) {
  const axis = goal.clone().sub(start)
  const rawD = axis.length()
  if (rawD < 1e-5) return
  const d = min(rawD, len * 1.999)
  axis.multiplyScalar(1 / rawD)
  const dir = pole.clone().addScaledVector(axis, -pole.dot(axis))
  if (dir.lengthSq() < 1e-6) dir.set(0, 0, 1)
  dir.normalize()
  const mid = start
    .clone()
    .lerp(goal, 0.5)
    .addScaledVector(dir, Math.sqrt(max(0.00001, len * len - d * d * 0.25)))
  segment(a, start, mid)
  segment(b, mid, goal)
}
function blade(p, s) {
  const g = group(p)
  g.rotation.z = -s * 1.79
  g.rotation.x = -0.22
  cyl(g, ink, 0, 0, 0, 0.035, 0.035, 0.39)
  cyl(g, gold, 0, -0.19, 0, 0.063, 0.061, 0.084)
  box(g, gold, 0, 0.18, 0, 0.29, 0.049, 0.08)
  gem(g, aqua, 0, 0.198, 0, 0.065)
  const curve = (w, i) => [s * (0.235 * (i / 8) ** 2 + w * (1 - (i / 8) ** 4)), 0.216 + i * 0.103, 0]
  const points = []
  for (let i = 0; i < 8; i++) {
    const a = curve(-0.059, i),
      b = curve(0.056, i),
      c = curve(-0.059, i + 1),
      d = curve(0.056, i + 1)
    points.push(...a, ...b, ...c, ...c, ...b, ...d)
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.Float32BufferAttribute(points, 3))
  geo.computeVertexNormals()
  shape(g, geo, standard(0x43e0f6, { side: T.DoubleSide, emissive: 0x0099cc }))
  const edge = new T.CatmullRomCurve3(Array.from({ length: 9 }, (_, i) => V(...curve(0.054, i))))
  shape(g, new T.TubeGeometry(edge, 9, 0.027, 5, false), aqua)
  rod(g, gold, [0, 0.17, 0], [s * 0.079, 0.48, 0], 0.044, 0.004)
  return g
}
function ribbon(p, c, width, z, len) {
  const geometry = new T.PlaneGeometry(1, 1, 1, 16)
  const m = shape(p, geometry, c)
  m.frustumCulled = false
  const points = Array.from({ length: 17 }, (_, i) => V(-0.177 - (i * len) / 16, 1.69 - i * 0.021, z)),
    prev = points.map((a) => a.clone())
  return (dt, t, v, anchor) => {
    const pos = geometry.attributes.position
    points[0].copy(anchor)
    for (let i = 1; i <= 16; i++) {
      const q = points[i],
        u = q.clone()
      q.addScaledVector(q.clone().sub(prev[i]), 0.79)
      q.x -= dt * (0.19 + 0.12 * cos(t * 2.1 - i * 0.25))
      q.y += dt * (0.29 * sin(i * 0.45 - t * 4 + z * 4) - 0.076)
      q.z += dt * (0.12 + v * 0.06)
      prev[i].copy(u)
    }
    for (let n = 0; n < 5; n++)
      for (let i = 1; i < 17; i++) {
        const a = points[i - 1],
          b = points[i],
          f = b.clone().sub(a)
        f.multiplyScalar((1 - len / 16 / (f.length() || 1)) * (i === 1 ? 1 : 0.6))
        b.sub(f)
        if (i > 1) a.add(f)
      }
    for (let i = 0; i < 17; i++)
      for (let k = 0; k < 2; k++) {
        const a = points[i],
          w = (k - 0.5) * width * (1 - (0.32 * i) / 16)
        pos.setXYZ(i * 2 + k, a.x + (i === 16 ? k * 0.105 : 0), a.y + w, a.z + w * sin(t * 4 - i * 0.4))
      }
    pos.needsUpdate = true
    geometry.computeVertexNormals()
  }
}
export function hunter(scene) {
  const root = group(scene),
    body = group(root),
    chest = group(body),
    head = group(chest, 0, 0.587, -0.02),
    shadow = disc(root, 0.91)
  const armor = surface('metal', 0x617c8c),
    skin = surface('skin', 0xb37651),
    scarf = surface('cloth', red)
  scarf.side = T.DoubleSide
  const rune = glow(0x22ffee, 0)
  cyl(chest, navy, 0, 0.023, 0, 0.303, 0.204, 0.59).scale.z = 0.67
  gem(chest, armor, 0, 0.166, 0, 0.36, 0.305, 0.228)
  for (let j = 0; j < 3; j++)
    cyl(chest, j === 1 ? blue : ink, 0, -0.161 + j * 0.069, 0, 0.264, 0.257, 0.074, 9).scale.z = 0.81
  for (let s of [-1, 1]) {
    box(chest, gold, s * 0.131, 0.205, 0.222, 0.034, 0.347, 0.035).rotation.z = -s * 0.99
    box(chest, armor, s * 0.16, 0.083, 0.207, 0.08, 0.32, 0.041).rotation.z = -s * 0.93
    box(chest, gold, s * 0.083, 0.073, 0.241, 0.023, 0.205, 0.017).rotation.z = -s * 0.81
    box(chest, hide, s * 0.169, -0.035, 0.2, 0.068, 0.215, 0.027).rotation.z = s * 0.89
    const coat = box(chest, navy, s * 0.185, -0.443, 0.125, 0.246, 0.53, 0.097)
    coat.rotation.z = s * 0.23
    coat.rotation.x = -0.33
    box(coat, gold, 0, -0.417, 0.51, 0.98, 0.074, 0.16)
    box(chest, hide, s * 0.228, -0.221, 0.14, 0.17, 0.158, 0.136).rotation.z = s * 0.17
    box(chest, gold, s * 0.232, -0.22, 0.216, 0.048, 0.052, 0.018)
  }
  gem(chest, aqua, 0, 0.152, 0.246, 0.057, 0.088, 0.055)
  cyl(chest, hide, 0, -0.235, 0, 0.29, 0.287, 0.111, 12).scale.z = 0.8
  box(chest, gold, 0, -0.22, 0.214, 0.124, 0.092, 0.035)
  for (let j = 0; j < 3; j++) {
    const collar = ring(chest, scarf, 0, 0.406 + j * 0.059, 0, 0.247 - 0.014 * j, 0.106, 16)
    collar.rotation.x = PI / 2 + 0.16 * sin(j + 1)
    collar.rotation.y = j * 0.11
    collar.scale.y = 0.89
  }
  gem(chest, red, -0.21, 0.416, 0.208, 0.155, 0.124, 0.136)
  const tails = [ribbon(root, scarf, 0.225, 0.28, 1.55), ribbon(root, scarf, 0.116, 0.39, 1.12)]
  // Ceramic kestrel helm with a swept, split crest and brass ear discs.
  gem(head, ink, 0, 0.178, 0, 0.283, 0.325, 0.286)
  gem(head, ivory, 0, 0.268, -0.01, 0.318, 0.296, 0.328)
  gem(head, navy, 0, 0.182, 0.206, 0.26, 0.249, 0.162)
  gem(head, gold, 0, 0.132, -0.313, 0.148, 0.113, 0.247).rotation.x = -0.25
  gem(head, ink, 0, 0.072, -0.49, 0.076, 0.105, 0.103).rotation.x = -0.55
  for (let s of [-1, 1]) {
    gem(head, navy, s * 0.216, 0.21, -0.165, 0.094, 0.101, 0.217).rotation.x = 0.23
    gem(head, aqua, s * 0.258, 0.192, -0.227, 0.058, 0.039, 0.128)
    gem(head, ivory, s * 0.217, 0.027, 0.094, 0.092, 0.172, 0.235).rotation.x = -0.62
    for (let j = 0; j < 3; j++) {
      const feather = gem(
        head,
        j === 2 ? blue : ivory,
        s * (0.158 + j * 0.043),
        0.315 - j * 0.028,
        0.218,
        0.087,
        0.105,
        0.323 - j * 0.034,
      )
      feather.rotation.x = -0.48 + j * 0.28
      feather.rotation.y = s * 0.235
    }
    for (let [col, w, x] of [
      [gold, 0.116, 0.285],
      [ink, 0.082, 0.308],
      [aqua, 0.048, 0.322],
    ])
      cyl(head, col, s * x, 0.139, 0.022, w, w, 0.031, 12).rotation.z = PI / 2
    gem(head, tealColor(), s * 0.075, 0.476, 0.187, 0.081, 0.118, 0.37).rotation.x = -0.49
  }
  gem(head, gold, 0, 0.441, 0.17, 0.071, 0.126, 0.299).rotation.x = -0.39
  gem(head, ivory, 0, 0.548, 0.26, 0.067, 0.092, 0.378).rotation.x = -0.56
  const arms = [],
    legs = [],
    hands = [],
    weapons = [],
    marks = []
  for (const s of [-1, 1]) {
    const arm = group(body),
      elbow = group(body),
      hand = group(body)
    cyl(arm, skin, 0, -0.5, 0, 0.108, 0.091, 1)
    gem(arm, armor, 0, -0.09, 0, 0.184, 0.51, 0.194)
    cyl(arm, gold, 0, -0.366, 0, 0.165, 0.173, 0.084)
    cyl(arm, navy, 0, -0.556, 0, 0.126, 0.113, 0.286)
    const sigil = box(arm, rune, 0, -0.806, 0.089, 0.038, 0.26, 0.021)
    marks.push(sigil)
    cyl(elbow, blue, 0, -0.51, 0, 0.134, 0.072, 0.97)
    for (let y of [-0.21, -0.78]) cyl(elbow, gold, 0, y, 0, 0.132 + y * 0.05, 0.134 + y * 0.05, 0.095)
    gem(elbow, armor, 0, -0.427, 0.08, 0.09, 0.45, 0.058)
    ball(hand, ink, 0, 0, 0, 0.096, 0.107, 0.101)
    const knife = blade(hand, s)
    weapons.push(knife)
    arms.push([arm, elbow])
    hands.push(hand)
    const thigh = group(body),
      shin = group(body),
      foot = group(body)
    cyl(thigh, navy, 0, -0.5, 0, 0.152, 0.103, 1)
    cyl(thigh, hide, 0, -0.682, 0, 0.136, 0.13, 0.136)
    cyl(shin, ink, 0, -0.49, 0, 0.131, 0.086, 1)
    gem(shin, armor, 0, -0.17, -0.044, 0.127, 0.35, 0.116)
    for (let y of [-0.26, -0.84])
      cyl(shin, y < -0.6 ? hide : gold, 0, y, 0, 0.134 + y * 0.046, 0.139 + y * 0.046, 0.11)
    gem(foot, hide, 0, -0.032, -0.046, 0.119, 0.113, 0.196)
    box(foot, ink, 0, -0.106, -0.049, 0.21, 0.069, 0.356)
    legs.push([thigh, shin, foot])
  }
  const spear = group(hands[1])
  rod(spear, hide, [0, -0.84, 0.53], [0, 1, -0.73], 0.036)
  gem(spear, aqua, 0, 1.14, -0.82, 0.071, 0.28, 0.089).rotation.x = -0.61
  let phase = 0,
    motion = 0,
    crouch = 0,
    ride = 0,
    lean = 0
  return {
    root,
    shadow,
    pose(dt, t, a) {
      const seated = a.mount && a.mount !== 'train',
        speed = Math.abs(a.speed),
        air = a.air
      motion = damp(motion, !seated && !air ? min(speed * 0.27, 1) : 0, 14, dt)
      phase += dt * (4 + speed * 0.97)
      ride = damp(ride, seated ? 1 : 0, 16, dt)
      lean = damp(lean, a.mount === 'bike' ? 0.47 : a.mount === 'horse' ? 0.16 : 0, 10, dt)
      crouch = damp(
        crouch,
        a.emote === 'Rest' ? 0.48 : a.dodge > 0 ? 0.37 : a.guard > 0 ? 0.119 : 0,
        16,
        dt,
      )
      const bob = 0.019 * sin(t * 3) + motion * 0.05 * cos(phase * 2) + ride * 0.023 * cos(phase)
      const hit = a.attack > 0 ? sin((PI * a.attack) / 0.4) : 0,
        side = a.combo % 2 ? 1 : -1
      chest.position.y = 1.276 + bob - crouch
      chest.rotation.x = -lean - 0.21 * motion - 0.32 * (a.dodge > 0)
      chest.rotation.y = motion * sin(phase) * 0.171 + side * hit * 1.1
      head.rotation.y = -chest.rotation.y * 0.61 + 0.14 * sin(0.92 * t) + clamp(a.look, -0.45, 0.45)
      head.rotation.x = lean + 0.126 * motion
      skin.emissive.setHex(a.souls ? 0x165455 : 0)
      rune.emissiveIntensity = a.souls ? 2.3 : 0
      marks.forEach((m) => (m.visible = !!a.souls))
      spear.visible = a.kit === 1 && (!seated || a.mount === 'horse')
      for (let j = 0; j < 2; j++) {
        const s = j ? 1 : -1,
          sw = s * sin(phase) * motion
        const foot = legs[j][2],
          off = V(s * 0.162, 0, -0.36 * sw).applyAxisAngle(V(0, 1, 0), root.rotation.y)
        const diff =
          seated || air
            ? 0
            : clamp(
                floorAt(root.position.x + off.x, root.position.z + off.z) -
                  floorAt(root.position.x, root.position.z),
                -0.14,
                0.14,
              )
        foot.position.set(
          s * (0.172 + ride * (a.mount === 'horse' ? 0.26 : 0.103)),
          0.143 +
            max(0, s * cos(phase)) * 0.29 * motion +
            ride * (a.mount === 'car' ? 0.46 : 0.244) +
            diff +
            (air ? (j ? 0.34 : 0.14) : 0),
          -0.39 * sw - ride * (a.mount === 'car' ? 0.71 : 0.12) - (air ? 0.22 * s : 0) - crouch * 0.55,
        )
        chain(
          ...legs[j].slice(0, 2),
          V(s * 0.136, 1 + bob - crouch, 0),
          foot.position,
          V(s * (0.11 + ride * 0.82), 0, -1),
          0.451,
        )
        const hand = hands[j],
          fist = a.kit === 2 || a.guard > 0,
          main = s === side
        const start = V(s * 0.323, 0.208, 0)
          .applyEuler(chest.rotation)
          .add(chest.position)
        hand.position.set(
          s * (fist ? 0.232 : 0.46),
          0.926 + 0.117 * Math.abs(sw) + bob + (fist ? 0.52 : 0) - crouch,
          0.083 + 0.354 * sw - (fist ? 0.49 : 0),
        )
        if (hit) {
          hand.position.z -= hit * (main ? 0.83 : 0.5)
          hand.position.y += hit * 0.57
          hand.position.x -= s * hit * 0.61
        }
        if (a.emote === 'Victory' || (j && a.emote === 'Wave'))
          hand.position.set(s * (0.51 + 0.128 * sin(t * 9)), 2.12, 0)
        if (a.emote === 'Inspect') hand.position.set(s * 0.26, 1.46, -0.46)
        if (ride && !(a.mount === 'horse' && a.kit === 1 && j))
          hand.position.lerp(
            V(
              s * (a.mount === 'bike' ? 0.36 : 0.224),
              a.mount === 'car' ? 1.35 : 1.22,
              a.mount === 'bike' ? -0.705 : -0.56,
            ),
            ride,
          )
        chain(...arms[j], start, hand.position, V(s, 0.16, 1), 0.337)
        hand.rotation.y = hit * side * 2.25
        hand.rotation.x = -hit * 1.43
        weapons[j].visible = a.kit === 0 && !seated
        tails[j](dt, t, speed, V(-0.177, chest.position.y + 0.419, 0.205 - lean * 0.24))
      }
      shadow.visible = !seated && !air
    },
  }
}
function tealColor() {
  return 0x157282
}
export function rabbit(scene) {
  const root = group(scene),
    p = group(root),
    feet = [],
    ears = []
  const fur = 0xffefd4
  disc(root, 0.58)
  gem(p, tealColor(), 0, 0.335, 0, 0.205, 0.255, 0.159)
  ball(p, fur, 0, 0.628, -0.012, 0.268, 0.241, 0.246)
  for (let s of [-1, 1]) {
    let e = group(p, s * 0.117, 0.789, 0)
    ball(e, fur, 0, 0.165, 0, 0.071, 0.23, 0.069)
    ball(e, 0xed9875, 0, 0.172, -0.033, 0.048, 0.177, 0.041)
    ears.push(e)
    ball(p, ink, s * 0.103, 0.637, -0.217, 0.039, 0.049, 0.033)
    ball(p, 0xffffff, s * 0.108, 0.651, -0.249, 0.013)
    ball(p, fur, s * 0.208, 0.355, -0.026, 0.071, 0.139, 0.066).rotation.z = s * 0.38
    feet.push(ball(p, hide, s * 0.113, 0.095, -0.034, 0.086, 0.1, 0.132))
    ring(p, gold, s * 0.111, 0.762, -0.17, 0.085, 0.022, 12)
    ball(p, blue, s * 0.111, 0.762, -0.17, 0.083, 0.082, 0.03)
  }
  ring(p, red, 0, 0.477, 0, 0.196, 0.056).rotation.x = PI / 2
  gem(p, 0x623a31, 0, 0.576, -0.249, 0.029)
  box(p, hide, 0, 0.338, 0.159, 0.292, 0.241, 0.125)
  box(p, gold, 0, 0.348, 0.231, 0.061, 0.054, 0.015)
  ball(p, fur, 0, 0.187, 0.171, 0.109)
  return {
    root,
    pose(t, moving, seated) {
      const hopWave = moving ? sin(t * 9) : 0
      const hopAbs = Math.abs(hopWave)
      p.position.y = moving ? hopAbs * 0.22 : 0.012 * sin(t * 3)
      const squash = moving ? 1 + (hopAbs - 0.5) * 0.14 : 1 + 0.02 * sin(t * 3)
      p.scale.set(1 / Math.sqrt(squash), squash, 1 / Math.sqrt(squash))
      p.rotation.x = moving ? -0.26 - 0.08 * hopWave : 0
      p.rotation.y = seated ? 0 : moving ? 0 : 2.57 + 0.26 * sin(t * 1.6)
      ears.forEach((e, i) => {
        e.rotation.x = 0.29 + 0.26 * sin(t * (moving ? 13 : 3) + i)
        e.rotation.z = (i ? -1 : 1) * (0.36 + 0.15 * cos(t * 3))
        feet[i].position.z = moving ? 0.126 * sin(t * 9 + i * PI) : -0.034
      })
    },
  }
}
export function sentinel(scene, elite = false) {
  const root = group(scene),
    p = group(root),
    torso = group(p),
    metal = surface('metal', elite ? 0x564a71 : 0x2a3547)
  disc(root, 2.46)

  // Dedicated emissive materials so wind-up telegraph pulses without new PointLights
  const baseVisorCol = elite ? 0xff4a6a : 0xff6217
  const visorMat = new T.MeshStandardMaterial({
    color: baseVisorCol,
    emissive: baseVisorCol,
    emissiveIntensity: 2.0,
    roughness: 0.25,
    metalness: 0.1,
  })
  const edgeMat = new T.MeshStandardMaterial({
    color: baseVisorCol,
    emissive: baseVisorCol,
    emissiveIntensity: 1.6,
    roughness: 0.22,
    metalness: 0.35,
  })

  // Unlit ground telegraph ring (visible only during wind-up / strike parry window)
  const telegraphMat = new T.MeshBasicMaterial({
    color: baseVisorCol,
    transparent: true,
    opacity: 0,
    side: T.DoubleSide,
    depthWrite: false,
  })
  const telegraphRing = new T.Mesh(new T.RingGeometry(1.85, 2.45, 32), telegraphMat)
  telegraphRing.rotation.x = -PI / 2
  telegraphRing.position.y = 0.08
  telegraphRing.visible = false
  root.add(telegraphRing)

  // Static upper torso parts (batched together for low draw calls)
  cyl(torso, ink, 0, 2.35, 0, 0.93, 0.63, 1.67)
  for (let j = 0; j < 6; j++) cyl(torso, j === 4 ? red : metal, 0, 1.25 + j * 0.32, 0, 0.79, 0.94, 0.307, 8)
  gem(torso, ink, 0, 3.75, 0, 0.69, 0.762, 0.62)
  cyl(torso, metal, 0, 4.19, 0, 0.32, 1, 0.73)
  for (let s of [-1, 1]) {
    rod(torso, gold, [0, 4.1, -0.84], [s * 1.12, 5.16, -0.69], 0.211, 0.016)
    for (let j = 0; j < 4; j++)
      box(
        torso,
        j === 2 ? red : metal,
        s * (1.13 - 0.066 * j),
        2.57 + j * 0.22,
        0,
        1,
        0.264,
        1.18,
      ).rotation.z = s * 0.29
    cyl(torso, ink, s * 1.04, 2.11, 0, 0.31, 0.226, 1.19)
  }
  batch(torso, 99)

  // Dynamic glowing visor (unbatched so emissive intensity animates cleanly)
  const visor = box(p, visorMat, 0, 3.84, -0.63, 0.91, 0.126, 0.11)

  // Articulated legs for heavy stride / combat stance
  const legs = []
  for (let s of [-1, 1]) {
    const leg = group(root, s * 0.47, 1.32, 0)
    cyl(leg, metal, 0, -0.65, 0, 0.293, 0.346, 1.39)
    box(leg, ink, 0, -1.145, -0.16, 0.69, 0.374, 1.04)
    legs.push(leg)
  }

  // Shoulder-pivoted greatsword arm
  const sword = group(p, 1.08, 2.38, -0.35)
  box(sword, gold, 0, 0, -0.51, 1, 0.136, 0.19)
  box(sword, 0xced3cc, 0, 0, -2.28, 0.272, 0.111, 3.55)
  box(sword, edgeMat, -0.14, 0, -2.32, 0.072, 0.137, 3.68)

  root.scale.setScalar(elite ? 0.69 : 1.18)

  let lastT = null
  let stridePhase = 0
  let pRotX = 0
  let pRotY = 0
  let pRotZ = 0
  let pPosY = 0
  let swordX = 0.29
  let swordY = 0.1
  let swordZ = 0
  let ringAlpha = 0

  return {
    root,
    pose(t, phase, timer) {
      const dt = lastT === null ? 1 / 60 : clamp(t - lastT, 0, 0.1)
      lastT = t

      const windTotal = 1.54
      const windFrac = phase === 'wind' ? clamp(1 - (timer ?? 0) / windTotal, 0, 1) : 0
      const pulse = 0.5 + 0.5 * sin(t * (phase === 'wind' ? 14 + windFrac * 18 : 3))

      let targetPosY = 0.05 * sin(t * 2.8)
      let targetRotX = 0
      let targetRotY = 0
      let targetRotZ = 0
      let targetSwordX = 0.29
      let targetSwordY = 0.1
      let targetSwordZ = 0
      let targetVisor = 2.0
      let targetEdge = 1.5
      let targetRing = 0
      let strideAmp = 0

      if (phase === 'walk') {
        stridePhase += dt * 4.8
        strideAmp = 0.34
        targetPosY = Math.abs(cos(stridePhase)) * 0.09
        targetRotX = -0.09
        targetRotY = sin(stridePhase) * 0.09
        targetSwordX = 0.22 + sin(stridePhase) * 0.06
        targetSwordY = 0.14
        targetVisor = 2.4
      } else if (phase === 'wind') {
        // Unmistakable overhead coil-back telegraph so player can read & parry
        targetPosY = -0.14 * windFrac + 0.04 * sin(t * 18) * windFrac
        targetRotX = 0.18 * windFrac
        targetRotY = -0.58 * windFrac
        targetRotZ = -0.07 * windFrac
        targetSwordX = lerp(0.45, 1.48, windFrac)
        targetSwordY = lerp(-0.35, -1.05, windFrac)
        targetSwordZ = -0.35 * windFrac
        targetVisor = 3.2 + pulse * (3.6 + windFrac * 2.5)
        targetEdge = 2.4 + pulse * (3.4 + windFrac * 2.6)
        targetRing = 0.26 + windFrac * 0.58
      } else if (phase === 'strike') {
        const swing = clamp(1 - (timer ?? 0) / 0.39, 0, 1)
        targetPosY = -0.18
        targetRotX = -0.32
        targetRotY = lerp(-0.55, 0.72, swing)
        targetRotZ = 0.09
        targetSwordX = -0.38
        targetSwordY = lerp(-0.95, 1.85, Math.min(1, swing * 1.4))
        targetSwordZ = 0.42
        targetVisor = 7.5
        targetEdge = 6.5
        targetRing = (1 - swing) * 0.65
      } else if (phase === 'stagger') {
        targetPosY = -0.28 + 0.04 * sin(t * 7)
        targetRotX = -0.44 + 0.06 * sin(t * 6)
        targetRotZ = 0.14 * sin(t * 4.5)
        targetSwordX = -0.82
        targetSwordY = 0.55
        targetSwordZ = 0.3
        targetVisor = 0.45 + 0.35 * pulse
        targetEdge = 0.3
      } else {
        // Vigilant idle breathing
        targetSwordX = 0.29 + 0.04 * sin(t * 2.2)
        targetVisor = 1.9 + 0.35 * pulse
      }

      const blend = phase === 'strike' ? 24 : phase === 'wind' ? 12 : 9
      pPosY = damp(pPosY, targetPosY, blend, dt)
      pRotX = damp(pRotX, targetRotX, blend, dt)
      pRotY = damp(pRotY, targetRotY, blend, dt)
      pRotZ = damp(pRotZ, targetRotZ, blend, dt)
      swordX = damp(swordX, targetSwordX, blend, dt)
      swordY = damp(swordY, targetSwordY, blend, dt)
      swordZ = damp(swordZ, targetSwordZ, blend, dt)
      ringAlpha = damp(ringAlpha, targetRing, 14, dt)

      p.position.y = pPosY
      p.rotation.set(pRotX, pRotY, pRotZ)
      sword.rotation.set(swordX, swordY, swordZ)

      // Articulate legs (brace wide during wind/strike, stride during walk)
      for (let i = 0; i < 2; i++) {
        const s = i ? 1 : -1
        const targetLegX =
          phase === 'walk'
            ? s * sin(stridePhase) * strideAmp
            : phase === 'wind'
              ? s * 0.28 * windFrac
              : phase === 'strike'
                ? -s * 0.38
                : phase === 'stagger'
                  ? 0.18
                  : 0
        legs[i].rotation.x = damp(legs[i].rotation.x, targetLegX, 11, dt)
      }

      // Emissive color flare shifts toward bright white-amber at peak parry timing
      if (phase === 'wind' && windFrac > 0.65) {
        visorMat.emissive.setHex(0xffd27a)
        edgeMat.emissive.setHex(0xffd27a)
        telegraphMat.color.setHex(0xffdd66)
      } else if (phase === 'strike') {
        visorMat.emissive.setHex(0xffffff)
        edgeMat.emissive.setHex(0xffffff)
        telegraphMat.color.setHex(0xff4221)
      } else {
        visorMat.emissive.setHex(baseVisorCol)
        edgeMat.emissive.setHex(baseVisorCol)
        telegraphMat.color.setHex(baseVisorCol)
      }
      visorMat.emissiveIntensity = damp(visorMat.emissiveIntensity, targetVisor, 14, dt)
      edgeMat.emissiveIntensity = damp(edgeMat.emissiveIntensity, targetEdge, 14, dt)
      visor.scale.y = phase === 'wind' ? 1 + windFrac * 0.35 : 1

      telegraphRing.visible = ringAlpha > 0.02
      if (telegraphRing.visible) {
        telegraphMat.opacity = ringAlpha
        const s = phase === 'wind' ? 0.72 + windFrac * 0.68 : 1.48
        telegraphRing.scale.setScalar(s)
      }
    },
  }
}
