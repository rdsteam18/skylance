import { InstancedMesh, Matrix4, MeshBasicNodeMaterial, PlaneGeometry,
  Vector3 } from 'three/webgpu'
import { uv, float } from 'three/tsl'

// One depth-tested ground decal per foot or wheel. All contacts share one
// instanced draw. Tangents follow the ground, and shadows fade when airborne.
export function installContacts(bus) {
  const pool=[]
  bus.on('contact:add',item=>pool.push({...item,x:NaN,y:NaN,z:NaN,
    matrix:new Matrix4(),visible:false}))
  bus.on('terrain:ready',({scene,ground})=>{
    const mat=new MeshBasicNodeMaterial({
      color:0x301c18,transparent:true,depthWrite:false,polygonOffset:true,
      polygonOffsetFactor:-1,polygonOffsetUnits:-1,
    })
    const p=uv().sub(0.5).mul(2)
    mat.opacityNode=float(1).sub(p.dot(p)).max(0).pow(2).mul(0.54)
    const geo=new PlaneGeometry(1,1)
    geo.rotateX(-Math.PI/2)
    const batch=new InstancedMesh(geo,mat,32)
    batch.name='Contact shadows'
    batch.frustumCulled=false
    batch.count=0
    scene.add(batch)
    const point=new Vector3(),matrix=new Matrix4()
    bus.on('scene:frame',()=>{
      let count=0
      for(let i=0;i<pool.length && count<32;i++) {
        const item=pool[i]
        item.node.getWorldPosition(point)
        const x=point.x,z=point.z
        if (x===item.x && point.y===item.y && z===item.z) {
          if(item.visible) batch.setMatrixAt(count++,item.matrix)
          continue
        }
        item.x=x; item.y=point.y; item.z=z
        const h=ground(x,z)
        const fade=1-Math.max(0,point.y-item.bottom-h)*1.45
        item.visible=fade>0.04 && point.y>h-0.1
        if (!item.visible) continue
        const w=item.width*fade,d=item.depth*fade
        const sx=(ground(x+0.1,z)-ground(x-0.1,z))*5
        const sz=(ground(x,z+0.1)-ground(x,z-0.1))*5
        matrix.set(w,0,0,x, w*sx,1,d*sz,h+0.018, 0,0,d,z, 0,0,0,1)
        item.matrix.copy(matrix)
        batch.setMatrixAt(count++,matrix)
      }
      batch.count=count
      batch.instanceMatrix.needsUpdate=true
    })
  })
}

