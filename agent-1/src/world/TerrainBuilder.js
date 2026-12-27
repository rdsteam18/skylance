import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { daylight } from '../shaders/Daylight.js'
import { V, Parts, RepeatedParts, batchBuildings, random, TAU, sin, cos, abs, min, max } from './geometry.js'
import { makeSurfaces } from '../shaders/Surfaces.js'
import { makeProbe } from './SurfaceProbe.js'

const smooth = T.MathUtils.smoothstep
const roadX = z => z < -8 && z > -54 ? -6 * sin((z + 8) * Math.PI / 46) ** 2 : 0
function elevation(x,z) {
  const hill = (sin(x*0.127 + z*0.07) + cos(z*0.141) + sin(x*0.25 - z*0.21)*0.42)
  const plain = (1 - smooth(z,0,10)) * smooth(z,-116,-91)
  const border = smooth(abs(x),24,72)
  const ground = (hill * (0.56*plain + border*1.7) + border * 3.4) *
    smooth(abs(x-roadX(z)),4,11) * smooth(abs(x-13),2,6)
  const channel = 1 - smooth(abs(z+68),8,16)
  const cliff = 9*smooth(abs(x)+2*sin(z*0.17),33,38)*smooth(-z,2,26)*(1-smooth(-z,96,124))
  return (ground+cliff)*(1-channel) - 4.5 * channel
}

function railBed() {
  const points = [[17,20],[17,-12],[13,-53],[13,-81],[13,-109],[19,-135],
    [45,-136],[53,-110],[53,-81],[53,-53],[53,-15],[53,34],[46,51],[23,51],[17,38]]
  const curve = new T.CatmullRomCurve3(points.map(([x,z]) => V(x,0.205,z)),true)
  // Rasterize distance from the spline once. Keep all three bridge spans
  // above the channel instead of lifting the river bed to meet the track.
  const distances = new Float32Array(185*241).fill(20)
  for (const p of curve.getSpacedPoints(Math.ceil(curve.getLength()*1.4))) {
    for(let x=Math.floor(p.x)-7;x<=p.x+7;x++) for(let z=Math.floor(p.z)-7;z<=p.z+7;z++) {
      const id = (z+160)*185 + x+92
      distances[id] = Math.min(distances[id],Math.hypot(p.x-x,p.z-z))
    }
  }
  return { curve, distance:(x,z)=>distances[(Math.round(z)+160)*185+Math.round(x)+92] ?? 20 }
}

function surface(scene,rail,material) {
  const geo = new T.PlaneGeometry(184,240,184,240)
  geo.rotateX(-Math.PI/2)
  geo.translate(0,0,-40)
  const pos = geo.attributes.position
  const colors = [], rng = random(192)
  const sand = new T.Color(0xdab283), grass = new T.Color(0x7e9d47)
  const ballast = new T.Color(0x9a8875), rock = new T.Color(0xb0a394)
  const golden = new T.Color(0xe8b54d), asphalt = new T.Color(0x545562)
  for (let i=0; i<pos.count; i++) {
    const x = pos.getX(i), z = pos.getZ(i)
    const trackDistance = rail.distance(x,z)
    const y = elevation(x,z) * (abs(z+68)<16 ? 1 : smooth(trackDistance,3,7))
    pos.setY(i,y)
    const d = abs(x-roadX(z))
    const c = grass.clone().lerp(golden,0.51+0.25*cos(x*0.19+z*0.17)+0.21*sin(z*0.45))
    const path = sand.clone().lerp(asphalt,smooth(-z,2,12)*(1-smooth(-z,94,104)))
    c.lerp(path,1-smooth(d,3.4,5+rng(0,1)))
    c.lerp(ballast,1-smooth(trackDistance,1.4,2.8))
    if (y>3) c.lerp(rock,smooth(y,3,6))
    if (y < -0.7) c.lerp(sand,0.75)
    c.multiplyScalar(rng(0.86,1.07))
    colors.push(c.r,c.g,c.b)
  }
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  geo.computeVertexNormals()
  const land = new T.Mesh(geo,material)
  land.receiveShadow = true
  scene.add(land)
  const tree = new MeshBVH(geo)
  geo.boundsTree = tree
  geo.addEventListener('dispose', () => { geo.boundsTree = null })
  const probe = makeProbe(tree)
  function ground(x,z) {
    if (abs(z+68)<=16.1 && (abs(x)<=4.45 || abs(x-13)<=2.1 || abs(x-53)<=2.1)) return 0
    const value=probe.height(x,z)
    return Number.isFinite(value) ? value : elevation(x,z)
  }

  const sea = new T.Mesh(new T.PlaneGeometry(440,430),new T.MeshPhongMaterial({
    color:0x369ba4, specular:0xffdfaa, shininess:44, side:T.DoubleSide,
  }))
  sea.rotation.x = -Math.PI/2
  sea.position.set(0,-1.52,-40)
  scene.add(sea)
  const ripples = new Parts()
  for (let i=0; i<220; i++) {
    ripples.box(0x98dacf,rng(-80,80),-1.5,rng(-78,-58),rng(0.25,2),0.014,rng(0.03,0.13))
  }
  const glints = ripples.build(scene,false)
  return { ground, glints, tree, sea, probe }
}

function landmarks(scene,colliders,ground,rail,walls,renderer) {
  const wood = 0x573526, pale = 0xffdfa6, brass = 0xe7ad47, indigo = 0x30415a
  const rng = random(801)
  const solid = (x,y,z,w,h,d) => {
    colliders.add(new T.Box3(V(x-w/2,y,z-d/2), V(x+w/2,y+h,z+d/2)))
  }
  const town = new Parts()
  function house(x,z,roof,h) {
    const w = 6.5, d = 7, side = Math.sign(x)
    solid(x,0,z,w,h+1,d)
    town.box(pale,x,h/2,z,w,h,d)
    for (const direction of [-1,1]) {
      town.box(roof,x+direction*1.81,h+0.88,z,4.18,0.32,d+1.1,0,0,-direction*0.45)
      for (const end of [-1,1]) {
        town.box(wood,x+direction*w/2,h/2,z+end*d/2,0.26,h+0.2,0.26)
      }
    }
    town.box(wood,x,h+1.8,z,0.29,0.3,d+1.25)
    town.box(0x8e6952,x+side*1.9,h+1,z-1.7,0.72,2.85,0.72)
    for(let i=0; i<8; i++) town.box(pale,x,h+0.106+i*0.2,z,w-i*0.79,0.22,d)
    for (const y of [0.3,2.9,h]) town.box(wood,x,y,z,w+0.18,0.21,d+0.15)
    const front = x-side*3.3
    town.box(wood,front,1.35,z,0.23,2.7,1.45)
    for (const end of [-1,1]) {
      for (const y of h > 5 ? [1.65,4.25] : [1.65]) {
        town.box(wood,front,y,z+end*2.1,0.22,1.62,1.41)
        town.box(0xffb84e,front-side*0.12,y,z+end*2.1,0.08,1.34,1.14)
        town.box(wood,front-side*0.2,y,z+end*2.1,0.08,1.39,0.09)
        town.box(wood,front-side*0.2,y,z+end*2.1,0.08,0.09,1.2)
      }
      town.box(wood,front-side*1.44,1.52,z+end*3.25,0.15,3.08,0.15)
    }
    for(let i=0; i<9; i++) {
      town.box(i%2 ? 0xffdfab : 0xb6482d,front-side*0.84,3.1,z-3.2+i*0.8,2.08,0.13,0.8,0,0,side*0.19)
    }
  }
  for(const x of [-1,1]) {
    house(x*10.9,34,x===1 ? indigo : 0x9b3726,6.2)
    house(x*10.7,20,0xab4426,x===1 ? 4 : 5.9)
    if(x<0) house(-11,7,indigo,4.5)
  }

  for (const side of [-1,1]) {
    const x = 5.4 * side
    town.post(wood,x,3.3,14,0.16,6.6,0.16)
    solid(x,0,14,0.3,6.6,0.3)
    town.add('diamond',brass,x,6.87,14,0.22,0.5,0.22)
    town.box(wood,x,4.4,14,1.95,0.16,0.18)
    town.box(side>0 ? 0xb2361c : indigo,x+side*0.61,3.23,14,0.89,2.3,0.08)
    town.add('diamond',brass,x+side*0.61,3.39,14.07,0.32,0.52,0.07)
    for (const z of [25,28,31,40]) {
      const px = 4.95*side
      town.post(wood,px,1.3,z,0.09,2.6,0.09)
      town.box(wood,px-0.24*side,2.45,z,0.81,0.09,0.1)
      town.box(0xffb536,px-0.56*side,2.09,z,0.31,0.53,0.31)
      town.add('cone',indigo,px-0.56*side,2.41,z,0.32,0.21,0.32)
      if(z<31) for (const y of [0.48,0.92]) town.box(wood,px,y,z+1.5,0.1,0.11,3.2)
    }
    solid(4.95*side,0,28,0.3,1.1,6.2)
  }
  for(let i=0;i<16;i++) {
    const x = -5.4 + i*0.675
    const height = a => 5.05 + a*a*0.042
    town.rod(wood,[x,height(x),14],[x+0.68,height(x+0.68),14],0.025)
    town.add('cone',[indigo,0xcd4224,pale][i%3],x+0.34,height(x+0.34)-0.36,14,0.33,0.73,0.05,Math.PI)
  }

  const bridge = new Parts()
  for(const center of [0,13,53]) {
    const w = center===0 ? 9 : 4.35
    bridge.box(center===0 ? 0x62616a : wood,center,-0.34,-68,w,0.7,32.1)
    for(const side of [-1,1]) {
      const x = center+side*(w/2-0.09)
      for(let i=0; i<8; i++) {
        const z = -82+i*4
        bridge.box(indigo,x,-0.4,z,0.41,5.1,0.42)
        bridge.rod(indigo,[x,0,z-2],[x,2,z],0.11)
        bridge.rod(indigo,[x,0,z+2],[x,2,z],0.11)
      }
      bridge.box(indigo,x,2.1,-68,0.28,0.25,32)
      solid(x,0,-68,0.3,2.2,32)
    }
  }
  for(let z=-9; z>-99; z-=4) {
    const yaw = Math.atan((roadX(z+1)-roadX(z-1))*0.5)
    bridge.box(0xffe4a0,roadX(z),0.035,z,0.15,0.024,2,0,yaw)
  }

  const ruins = new Parts()
  for(let i=0; i<16; i++) {
    const a = i/16*TAU, x = sin(a)*15, z = -116+cos(a)*15
    if (i===0 || rail.distance(x,z)<4) continue
    const y = ground(x,z)
    const h = i%3 ? rng(5,10) : rng(1,4)
    ruins.post(0xb8a784,x,y+h/2,z,0.92,h,0.92)
    ruins.box(0x796d61,x,y+0.41,z,2.8,0.92,2.8,0,a)
    ruins.box(pale,x,y+h,z,2.52,0.71,2.52,0,a)
    solid(x,y,z,2.4,h+0.5,2.4)
  }
  for(const x of [-4,4]) {
    ruins.box(0x887669,x,6,-124,2,12,2)
    ruins.box(brass,x,10.1,-124,2.22,0.45,2.22)
    solid(x,0,-124,2,12,2)
  }
  ruins.box(0xa98f72,0,12,-124,14,1.65,2.7)
  ruins.add('diamond',brass,0,10,-124,1,1.91,1)
  batchBuildings(scene,[town,bridge,ruins],walls,renderer)
}

function meadow(scene,ground,tier,rail) {
  const rng = random(17)
  const trees = new RepeatedParts()
  for (let i=0; i<480; i++) {
    const x = rng(-73,75), z = rng(-143,58)
    if (abs(x)<(z>0 ? 16 : 9) || abs(x-roadX(z))<8 || rail.distance(x,z)<4.5 ||
      abs(z+68)<17 || abs(z+116)<15) continue
    const y = ground(x,z), h = rng(2.8,8.2)
    trees.add('taper',0x634031,x,y+0.28*h,z,0.17,h*0.6,0.17)
    const color = [0x34614a,0x628340,0xa98933,0x455f49][i%4]
    for (let j=0; j<3; j++) {
      const r = h*(0.27-j*0.045)
      trees.add('cone',color,x,y+h*(0.46+j*0.17),z,r,h*0.53,r)
    }
  }
  trees.build(scene)
  const palette = [0xffca4e,0xd89e2f,0xe5be53,0x98a43a,0x92a047]
  const tufts = new RepeatedParts()
  const total = tier==='Mobile' ? 2100 : 4600
  for (let i=0; i<total; i++) {
    const z = i<total/3 ? rng(9,40) : rng(-138,54)
    const x = roadX(z)+(i%2 ? 1 : -1)*rng(3.5,i<total/3 ? 7.2 : 42)
    if (abs(z+68)<16 || rail.distance(x,z)<1.7) continue
    const y = ground(x,z)
    const h = rng(0.16,0.68)
    tufts.add('cone',palette[i%5],x,y+h*0.28,z,0.068,h,0.046,0,rng(0,3),rng(-0.56,0.56))
    if (i%6===0) tufts.add('diamond',i%4 ? 0xfff4c2 : 0xf36c29,x,y+h*0.66,z,0.085,0.07,0.09)
  }
  tufts.build(scene,false)
  const pebbles = new Parts()
  for(let i=0; i<400; i++) {
    const z = rng(1,40), x = rng(-4.5,4.5), w = rng(0.023,0.16)
    pebbles.add('pebble',i%2 ? 0xb5895f : 0xeaca8a,x,ground(x,z),z,w,0.022,w*0.68)
  }
  pebbles.build(scene,false)
}

export function installTerrain(bus) {
  bus.on('engine:ready', ({scene,camera,colliders,tier,renderer,resources}) => {
    const materials = makeSurfaces(renderer,resources,tier)
    const light = daylight(scene,tier)
    const rail = railBed()
    const { ground, glints, tree, sea, probe } = surface(scene,rail,materials.terrain)
    landmarks(scene,colliders,ground,rail,materials.walls,renderer)
    meadow(scene,ground,tier,rail)
    const focus = V(0,0,32)
    bus.on('actor:pose', ({position}) => focus.copy(position))
    bus.on('scene:frame', () => light(camera,focus))
    bus.on('simulation:step', dt => { glints.position.x = sin(performance.now()*0.00072)*0.48 })
    light(camera,focus)
    bus.emit('terrain:ready',{scene,colliders,ground,tree,probe,curve:rail.curve,sea,renderer,resources,tier})
  })
}
