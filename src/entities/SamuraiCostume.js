import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import armorURL from '../../models/samurai.glb?url'

// Fit the static scan to the hunter's neutral pose before binding. The scan's
// centreline is offset by the katana. Measurements here are fractions of height.
function fitArmor(hunter, model) {
  model.updateMatrixWorld(true)
  const source = model.getObjectByProperty('isMesh', true)
  const geo = source.geometry.applyMatrix4(source.matrixWorld).rotateY(-Math.PI / 2)
  const pos = geo.attributes.position
  const ids = new T.Uint16BufferAttribute(new Uint16Array(pos.count * 4), 4)
  const weights = new T.Float32BufferAttribute(new Float32Array(pos.count * 4), 4)
  const joints = Object.fromEntries(hunter.bones.map((bone,i)=>[bone.name,i]))
  const smooth = T.MathUtils.smoothstep
  const blade = new Uint8Array(pos.count)
  for (let i=0; i<pos.count; i++) {
    let x=pos.getX(i)-.084, y=pos.getY(i), z=pos.getZ(i)+.027
    const side=x>0?'L':'R', sign=Math.sign(x), width=Math.abs(x)
    blade[i] = x < -.33 + .41*y && y<.415
    const bind=(a,b,t)=>{
      ids.setXY(i,joints[a],joints[b])
      weights.setXY(i,1-t,t)
    }
    const arm=y>.405 && y<.855 && width>.158-.07*smooth(y,.53,.78)+.026*smooth(y,.71,.81)
    if (arm) {
      // Bring the splayed arms in to the vertical rest axes of the IK chains.
      const spread=.15+.071*(1-smooth(y,.46,.81))
      x-=sign*(spread-.108)
      if(y<.565)bind('hand'+side,'forearm'+side,smooth(y,.455,.53))
      else bind('forearm'+side,'upperArm'+side,smooth(y,.60,.675))
    } else if(y<.53) {
      x-=sign*(.092*(1-smooth(y,.02,.51)))
      if(y<.16)bind('foot'+side,'shin'+side,smooth(y,.048,.105))
      else if(y<.39)bind('shin'+side,'thigh'+side,smooth(y,.235,.31))
      else bind('thigh'+side,'pelvis',smooth(y,.415,.51))
    } else if(y<.66)bind('pelvis','spineUpper',smooth(y,.53,.66))
    else if(y<.84)bind('spineUpper','chest',smooth(y,.66,.72))
    else bind('chest','head',smooth(y,.84,.89))
    pos.setXYZ(i,x*1.8,y*1.8,z*1.8)
  }
  const indices=geo.index.array, kept=[]
  for(let i=0;i<indices.length;i+=3){
    const a=indices[i], b=indices[i+1], c=indices[i+2]
    if(!blade[a]&&!blade[b]&&!blade[c])kept.push(a,b,c)
  }
  geo.setIndex(kept)
  geo.setAttribute('skinIndex',ids)
  geo.setAttribute('skinWeight',weights)
  geo.computeVertexNormals()
  source.material.metalness=.32
  const suit=new T.SkinnedMesh(geo,source.material)
  suit.name='SamuraiCostume'
  suit.bind(hunter.body.skeleton,new T.Matrix4())
  suit.castShadow=suit.receiveShadow=true
  suit.frustumCulled=false
  return suit
}

export async function equipSamurai(hunter) {
  // Snapshot before WeaponManager adds its swappable hand and back attachments.
  const original=[]
  const weapons=new Set([...hunter._held,...hunter._sheathed])
  function collect(node){
    if(weapons.has(node))return
    if(node.isMesh)original.push(node)
    node.children.forEach(collect)
  }
  collect(hunter.group)
  try {
    const {scene}=await new GLTFLoader().loadAsync(armorURL)
    const suit=fitArmor(hunter,scene)
    hunter.group.add(suit)
    hunter.costume=suit
    for(const part of original)part.visible=false
  } catch(error) { console.warn('Using original hunter outfit',error) }
}

