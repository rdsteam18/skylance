import * as T from 'three'
import { box, cyl, ball, group, batch, V } from '../core/kit.js'
import { floorAt } from './terrain.js'
import { buildEnterableHouse } from './ArchitectureBuilder.js'

// One bounded tile is built per frame. Removed tiles release their owned ground buffers.
export function frontierExpansion(scene, game, blocks) {
  const district = group(scene)
  const houses=[]
  for(const x of [-58,-82])for(const z of [40,58,76,94,112]){
    houses.push(buildEnterableHouse(district,blocks,x,z,x===-58?-Math.PI/2:Math.PI/2,'west_'+x+'_'+z))
  }
  game.houses.push(...houses)
  const keep=group(scene,-320,floorAt(-320,66),66)
  const stone=0xaaa18d,roof=0x284a66
  function wall(x,z,w,d,h=9){
    box(keep,stone,x,h/2,z,w,h,d)
    blocks.push(new T.Box3(V(-320+x-w/2,keep.position.y,66+z-d/2),V(-320+x+w/2,keep.position.y+h,66+z+d/2)))
    for(let t=-w/2;t<w/2;t+=2.3)box(keep,stone,x+t,h+.7,z,1.15,1.4,d)
  }
  wall(0,-24,48,2);wall(-24,0,2,48);wall(24,-14,2,20);wall(24,17,2,14);wall(0,24,48,2)
  for(const x of [-24,24])for(const z of [-24,24]){
    cyl(keep,stone,x,7,z,4.1,4.6,14,12)
    cyl(keep,roof,x,17,z,0,5.2,7,12)
    blocks.push(new T.Box3(V(-320+x-4,keep.position.y,66+z-4),V(-320+x+4,keep.position.y+20,66+z+4)))
    box(keep,0xc94930,x,21,z,2.2,1.5,.08)
  }
  wall(-6,-5,17,15,19)
  cyl(keep,roof,-6,23,-5,0,14,9,4).rotation.y=Math.PI/4
  batch(keep,80)
  const fruitGeo=new T.SphereGeometry(.19,7,5),fruitMat=new T.MeshLambertMaterial({color:0xf2532f})
  const fruit=new T.InstancedMesh(fruitGeo,fruitMat,96),matrix=new T.Matrix4()
  const orchard=group(scene)
  let n=0
  for(let row=0;row<4;row++)for(let col=0;col<4;col++){
    const x=-108-row*8,z=36+col*12,y=floorAt(x,z)
    cyl(orchard,0x60412d,x,y+2,z,.17,.38,4,7)
    for(let k=0;k<6;k++){
      const a=k*2.4,dx=Math.sin(a)*1.4,dz=Math.cos(a)*1.4
      ball(orchard,k%2?0x729b3f:0x468144,x+dx,y+3.7+(k%2)*.55,z+dz,1.25,.85,1.15)
      matrix.makeTranslation(x+dx,y+3.03,z+dz);fruit.setMatrixAt(n++,matrix)
    }
  }
  scene.add(fruit);batch(orchard,64)
  let harvested=false
  return {update(){
    const p=game.pos
    for(const h of houses){
      const d=Math.hypot(p.x-h.root.position.x,p.z-h.root.position.z)
      h.root.visible=d<(game.graphics?.tier>=2?150:75)
      if(h.interiorGroup)h.interiorGroup.visible=d<12
      if(h.hearthLight)h.hearthLight.visible=d<12&&game.graphics?.tier>=2
    }
    district.visible=Math.hypot(p.x+70,p.z-76)<180
    keep.visible=Math.hypot(p.x+320,p.z-66)<320
    orchard.visible=fruit.visible=Math.hypot(p.x+120,p.z-54)<150
    if(!harvested&&Math.hypot(p.x+108,p.z-36)<3){
      harvested=true;game.hp=Math.min(game.maxHp,game.hp+20);game.say('Orchard harvest! Fresh fruit restores 20 health.');game.save()
    }
  }}
}
