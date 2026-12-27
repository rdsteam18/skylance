import * as T from 'three'

export const V = (x=0,y=0,z=0) => new T.Vector3(x,y,z)
export const TAU = 2 * Math.PI
export const { sin, cos, hypot, abs, max, min } = Math
export function random(seed = 1049) {
  return (a=0, b=1) => {
    seed = (Math.imul(1664525,seed) + 1013904223) >>> 0
    return a + (b-a) * seed / 4294967296
  }
}
export function group(parent, x=0, y=0, z=0) {
  const obj = new T.Group()
  parent.add(obj)
  obj.position.set(x,y,z)
  return obj
}

// Accumulate static pieces directly into one colored mesh per rigid part.
// Articulated joints each keep their own transform and draw call.
const shapes = {
  box: new T.BoxGeometry(),
  pebble: new T.DodecahedronGeometry(1,0),
  oval: new T.SphereGeometry(1,10,7),
  post: new T.CylinderGeometry(1,1,1,10),
  taper: new T.CylinderGeometry(0.65,1,1,8),
  cone: new T.ConeGeometry(1,1,8),
  diamond: new T.OctahedronGeometry(1),
}
const axis = V(0,1,0)
export class Parts {
  constructor() {
    this.positions = []
    this.normals = []
    this.colors = []
    this.indices = []
    this.matrix = new T.Matrix4()
    this.normal = new T.Matrix3()
    this.tmp = V()
    this.color = new T.Color()
  }

  add(kind, color, x,y,z, w,h,d, rx=0, ry=0, rz=0) {
    const g = shapes[kind]
    const q = rx?.isQuaternion ? rx : new T.Quaternion().setFromEuler(new T.Euler(rx,ry,rz))
    this.matrix.compose(V(x,y,z), q, V(w,h,d))
    this.normal.getNormalMatrix(this.matrix)
    this.color.set(color)
    const offset = this.positions.length / 3
    const { position, normal } = g.attributes
    for (let i=0; i<position.count; i++) {
      const p = this.tmp.fromBufferAttribute(position,i).applyMatrix4(this.matrix)
      this.positions.push(p.x,p.y,p.z)
      p.fromBufferAttribute(normal,i).applyNormalMatrix(this.normal)
      this.normals.push(p.x,p.y,p.z)
      this.colors.push(this.color.r,this.color.g,this.color.b)
    }
    if (g.index) for (const i of g.index.array) this.indices.push(offset+i)
    else for(let i=0; i<position.count; i++) this.indices.push(offset+i)
    return this
  }

  box(...args) { return this.add('box', ...args) }
  ball(...args) { return this.add('oval', ...args) }
  post(...args) { return this.add('post', ...args) }

  rod(color, a, b, radius, kind = 'post') {
    const u = V(...a), v = V(...b)
    const center = u.clone().lerp(v,0.5)
    const q = new T.Quaternion().setFromUnitVectors(axis,v.clone().sub(u).normalize())
    return this.add(kind,color,...center.toArray(),radius,u.distanceTo(v),radius,q)
  }

  build(parent, shadows = true, material = new T.MeshLambertMaterial({ vertexColors: true })) {
    if (!this.positions.length) return
    const g = new T.BufferGeometry()
    for (const [name, arr] of [['position',this.positions],['normal',this.normals],['color',this.colors]]) {
      g.setAttribute(name, new T.Float32BufferAttribute(arr,3))
      arr.length = 0
    }
    g.setIndex(this.indices)
    this.indices = []
    g.computeBoundingSphere()
    const mesh = new T.Mesh(g,material)
    mesh.castShadow = shadows
    mesh.receiveShadow = true
    parent.add(mesh)
    return mesh
  }
}

// The terrain builder emits the same primitives for both static and repeated
// artwork. Foliage stores only transforms and colors for each prototype.
export class RepeatedParts extends Parts {
  constructor() {
    super()
    this.buckets = new Map()
    this.transform = new T.Object3D()
  }

  add(kind,color,x,y,z,w,h,d,rx=0,ry=0,rz=0) {
    if (!this.buckets.has(kind)) this.buckets.set(kind,[])
    const t = this.transform
    t.position.set(x,y,z)
    if(rx?.isQuaternion) t.quaternion.copy(rx)
    else t.rotation.set(rx,ry,rz)
    t.scale.set(w,h,d)
    t.updateMatrix()
    this.buckets.get(kind).push({ matrix:t.matrix.clone(), color })
    return this
  }

  build(parent,shadows=true) {
    const mat = new T.MeshLambertMaterial()
    for(const [kind,items] of this.buckets) {
      const mesh = new T.InstancedMesh(shapes[kind].clone(),mat,items.length)
      mesh.name='Foliage '+kind
      for(let i=0;i<items.length;i++) {
        mesh.setMatrixAt(i,items[i].matrix)
        mesh.setColorAt(i,this.color.set(items[i].color))
      }
      mesh.castShadow=shadows
      mesh.receiveShadow=true
      mesh.computeBoundingSphere()
      parent.add(mesh)
    }
    this.buckets.clear()
  }
}

export function batchBuildings(scene,parts,material,renderer) {
  const source = new T.Group()
  for(const part of parts) part.build(source,true,material)
  if (renderer?.backend.isWebGLBackend && !renderer.hasFeature('WEBGL_multi_draw')) {
    scene.add(source)
    return
  }
  let vertices=0,indices=0
  for (const mesh of source.children) {
    vertices+=mesh.geometry.attributes.position.count
    indices+=mesh.geometry.index.count
  }
  const batch=new T.BatchedMesh(source.children.length,vertices,indices,material)
  batch.name='Frontier buildings, bridge spans and ruins'
  batch.sortObjects=false
  batch.castShadow=batch.receiveShadow=true
  for (const mesh of source.children) {
    batch.addInstance(batch.addGeometry(mesh.geometry))
    mesh.geometry.dispose()
  }
  batch.computeBoundingSphere()
  scene.add(batch)
}
