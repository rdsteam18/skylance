import * as T from 'three'
import { MeshBVH } from 'three-mesh-bvh'
import { floorAt } from '../world/terrain.js'

const cell = x => Math.floor(x/5)
const key = (i,j) => i*65536+j
const clamp = T.MathUtils.clamp

// World-space broad phase. Doors keep live Box3 references so opening a door
// changes the vertical interval without moving it between horizontal cells.
export class StaticColliderGrid {
  cells = new Map()
  faces = []
  ray = new T.Ray(new T.Vector3(),new T.Vector3(0,-1,0))
  add(box,radius=0,angle=0,width=0,depth=0){
    const a=box.min,b=box.max
    const shape={box,radius,c:Math.cos(angle),s:Math.sin(angle),width,depth}
    for(let i=cell(a.x-1.2);i<=cell(b.x+1.2);i++)
      for(let j=cell(a.z-1.2);j<=cell(b.z+1.2);j++){
        const id=key(i,j)
        if(!this.cells.has(id))this.cells.set(id,[])
        this.cells.get(id).push(shape)
      }
    return box
  }
  box(x,y,z,w,h,d,angle=0,radius=0){
    const c=Math.abs(Math.cos(angle)),s=Math.abs(Math.sin(angle))
    const X=(w*c+d*s)/2,Z=(d*c+w*s)/2
    return this.add(new T.Box3(new T.Vector3(x-X,y,z-Z),new T.Vector3(x+X,y+h,z+Z)),radius,angle,w,d)
  }
  round(x,y,z,r,h){return this.box(x,y,z,r*2,h,r*2,0,r)}
  resolve(p,r=.38,h=2.18,maxStep=0.58){
    for(let pass=0;pass<3;pass++){
      const list=this.cells.get(key(cell(p.x),cell(p.z)))
      if(!list)return p
      let changed=false
      for(const {box,radius,c,s,width,depth} of list){
        const a=box.min,b=box.max
        if(p.y+maxStep>=b.y || p.y+h<=a.y || p.x+r<=a.x || p.x-r>=b.x || p.z+r<=a.z || p.z-r>=b.z)continue
        const dx=p.x-(a.x+b.x)/2,dz=p.z-(a.z+b.z)/2
        const x=dx*c-dz*s,z=dx*s+dz*c
        const X=(width||b.x-a.x)/2,Z=(depth||b.z-a.z)/2
        let u=radius?x:x-clamp(x,-X,X),v=radius?z:z-clamp(z,-Z,Z)
        const R=r+radius,d2=u*u+v*v
        if(d2>=R*R)continue
        if(d2>1e-12){
          const k=R/Math.sqrt(d2)-1
          u*=k;v*=k
        }else if(radius){u=R;v=0}
        else if(X-Math.abs(x)<Z-Math.abs(z)){u=Math.sign(x||1)*(X+r)-x;v=0}
        else{v=Math.sign(z||1)*(Z+r)-z;u=0}
        p.x+=c*u+s*v;p.z+=c*v-s*u
        changed=true
      }
      if(!changed)break
    }
    return p
  }
  move(from,to,r=.38,h=2.18,maxStep=0.58){
    const dx=to.x-from.x,dz=to.z-from.z
    const steps=Math.max(3,Math.ceil(Math.hypot(dx,dz)/r))
    to.x=from.x;to.z=from.z
    for(let i=0;i<steps;i++){
      to.x+=dx/steps;to.z+=dz/steps
      this.resolve(to,r,h,maxStep)
    }
    return to
  }
  slab(x,y,z,w,d,angle=0){
    const c=Math.cos(angle),s=Math.sin(angle)
    for(const [i,j] of [[-1,-1],[-1,1],[1,1],[-1,-1],[1,1],[1,-1]])
      this.faces.push(x+(c*w*i+s*d*j)/2,y,z+(c*d*j-s*w*i)/2)
  }
  // Actual transformed top faces, including pitch and roll on curved roads.
  roadFace(matrix,w,h,d){
    const e=matrix.elements
    for(const [u,v] of [[-1,-1],[-1,1],[1,1],[-1,-1],[1,1],[1,-1]]){
      for(let j=0;j<3;j++)this.faces.push(e[12+j]+(e[j]*w*u+e[4+j]*h+e[8+j]*d*v)*.5)
    }
  }
  build(){
    if(!this.faces.length)return
    const g=new T.BufferGeometry()
    g.setAttribute('position',new T.Float32BufferAttribute(this.faces,3))
    this.bvh=new MeshBVH(g,{maxLeafSize:8})
    this.faces.length=0
  }
  height(x,z,feet){
    if(!this.bvh)return -Infinity
    this.ray.origin.set(x,feet+.58,z)
    return this.bvh.raycastFirst(this.ray,T.DoubleSide)?.point.y ?? -Infinity
  }
}

export function installCollisions(game){
  const grid=game.solids=new StaticColliderGrid()
  const castle=game.castle, west=game.westVillage, wp=west.group.position
  const outdoors=new StaticColliderGrid()
  game.refreshVegetation=()=>{
    outdoors.cells.clear()
    for(const b of game.blocks)outdoors.add(b,b.treeRadius)
  }
  game.refreshVegetation()
  for(const [x,y,z,X,Y,Z] of (west?.world?.colliders || [])){
    if(Y<=.19 || (x>=-9 && X<=9 && z>=-77 && Z<=-62))continue
    grid.box(wp.x+(x+X)/2,wp.y+y,wp.z+(z+Z)/2,X-x,Y-y,Z-z)
  }
  grid.box(wp.x,wp.y,wp.z-70,17,7.5,12)
  grid.round(-220,wp.y,-86,.38,2.2)
  const plaza=floorAt(-14,72)
  grid.slab(-14,plaza+.1,72,34,32)
  grid.round(-14,plaza,72,3.5,1.35)
  grid.round(-14,plaza,72,1.28,3)
  grid.box(-26.5,plaza,58.5,4.4,13,4.4)
  for(const sign of [-1,1])grid.box(-14+sign*5.2,plaza,76.5,2.4,1.1,.64)
  for(let i=0;i<4;i++)grid.box(-25.5,plaza,65.5+i*6.5,2.16,2.45,4.26)
  for (const [x, z, yaw, y] of game.villages?.cratePositions || [])
    grid.box(x, y ?? floorAt(x, z), z, 0.95, 0.85, 0.95, yaw)
  for (const house of game.houses || []) {
    const { worldPos: p, root, interiorGroup } = house || {}
    if (!p || !root) continue
    root.updateWorldMatrix(true, true)
    const [W, D] = Array.isArray(house.footprint) ? house.footprint : [6.4, 6.4]
    grid.slab(p.x, p.y + 0.17, p.z, W, D, root.rotation.y)
    for (const m of interiorGroup?.children || []) {
      if(!m.isMesh||m.geometry.type!=='BoxGeometry')continue
      const b=new T.Box3().setFromObject(m)
      if(m.userData.tread)grid.slab((b.min.x+b.max.x)/2,b.max.y,(b.min.z+b.max.z)/2,b.max.x-b.min.x,b.max.z-b.min.z)
      else if(b.max.y>p.y+.38 && b.min.y<p.y+1.6)grid.add(b)
    }
  }
  const roads=game.villageRoads || {}
  for(const m of (roads.slabTransforms || []))grid.roadFace(m,1,.22,1)
  for(const m of (roads.curbTransforms || []))grid.roadFace(m,.32,.26,1)
  for(const {x,y,z} of (roads.lanternTransforms || []))grid.round(x,y,z,.17,3.6)
  for(const {elements:e} of (roads.mileTransforms || []))grid.round(e[12],e[13],e[14],.11,1.05)
  for(let i=0;i<4;i++)for(let j=0;j<4;j++){
    const x=-108-i*8,z=36+j*12
    grid.round(x,floorAt(x,z),z,.38,4)
  }
  for(const [x,z] of [[-96,-210],[88,-260]]){
    const y=floorAt(x,z)
    for(let i=0;i<8;i++){
      const a=i*Math.PI/4
      if(x===88 && Math.cos(a)*13.5>10)continue
      grid.round(x+Math.sin(a)*13.5,y,z+Math.cos(a)*13.5,.96,4.5)
    }
  }
  for(let i=0;i<6;i++){
    const a=i*Math.PI/3
    grid.box(-85+Math.sin(a)*20.5,1,-305+Math.cos(a)*20.5,3.2,11,3.2)
  }
  for(const side of [-1,1]){
    grid.box(88+side*2.4,.2,-236.5,.28,.9,23)
    for(let x=76;x<=142;x+=6)grid.round(x,.55,-85+side*1.8,.14,1)
  }
  grid.round(124,floorAt(124,-91),-91,2.4,14)
  grid.box(-73.5,floorAt(-72,-135),-148,5.3,5,2.55)
  grid.build()
  const gorge=floorAt(-96,-210)+.3
  game.surfaceHeight=(x,z,feet=game.pos.y)=>{
    let terrain=floorAt(x,z)
    if((x+96)**2+(z+210)**2<14.3**2)terrain=Math.max(terrain,gorge)
    if(!Number.isFinite(feet))feet=terrain
    const local=castle.groundAt(x,z,feet)
    if(castle.belowGround(x,z,feet) && Number.isFinite(local))return local
    const village=west.groundAt(x,z,feet)
    return Math.max(terrain,local,village,grid.height(x,z,Math.max(feet,terrain)))
  }
  game.slide=(from,to,r=.42,h=2.18)=>{
    outdoors.move(from,to,r,h)
    grid.move(from,to,r,h)
    castle.slide(from,to,r,h)
    return to
  }
  game.hero.hunter.getGroundHeight=game.surfaceHeight
  game.pos.y=Math.max(game.pos.y,game.surfaceHeight(game.pos.x,game.pos.z)+.035)
}
