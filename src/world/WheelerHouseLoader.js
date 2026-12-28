import * as T from 'three'
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js'
import houseURL from '../../models/house.glb?url'
import roomURL from '../../models/room.glb?url'
import guardURL from '../../models/samurai.glb?url'

const loader = new GLTFLoader()
function fit(model, yaw, width, depth, height) {
  model.rotation.y = yaw
  const box = new T.Box3().setFromObject(model, true)
  const size = box.getSize(new T.Vector3())
  const center = box.getCenter(new T.Vector3())
  const scale = height / size.y
  model.scale.set(depth ? depth / size.z : scale, scale, width ? width / size.x : scale)
  model.position.set(-center.x * model.scale.z, -box.min.y * scale, -center.z * model.scale.x)
  model.traverse(n => {
    if (!n.isMesh) return
    n.castShadow = n.receiveShadow = true
    n.material.side = T.DoubleSide
    if (!width) n.material.metalness = .32
  })
}

export async function loadWheelerHouse(scene, village, game) {
  const mine = village.houses.find(h => h.data.mine)
  if (!mine) return
  const home = game.home = new HomeRoom(game)
  try {
    const {scene:model} = await loader.loadAsync(houseURL)
    fit(model, -Math.PI/2, 17, 12, 7.5)
    model.name = 'WheelerHouse3D'
    model.position.z -= 70
    village.group.add(model)
    game.wheelerHouse = model
    mine.replaced = true
    for (const part of [mine.base,mine.upper,mine.roof,mine.pivot]) if (part) part.visible=false
    home.ready = true
    const {scene:guard} = await loader.loadAsync(guardURL)
    fit(guard,-Math.PI/2,0,0,2.15)
    guard.position.add(new T.Vector3(3,0,-62))
    village.group.add(guard)
    game.samurai = guard
  } catch (error) { console.warn('Courtyard model unavailable',error) }
}

class HomeRoom {
  constructor(game) {
    this.game = game
    this.camera = new T.PerspectiveCamera(76,1,.02,30)
    this.camera.position.set(-3.95,1.6,2.05)
    this.yaw = -1.04
    this.pitch = -.16
    const overlay = this.overlay = document.createElement('div')
    overlay.style.cssText='position:fixed;inset:0;z-index:99999;touch-action:none;cursor:grab;color:white;font:15px system-ui'
    overlay.innerHTML='<div style="position:absolute;top:5%;left:5%;background:#101828df;padding:12px 18px;border-radius:12px">My Room · Drag to look around</div><button style="position:absolute;bottom:6%;right:5%;background:#192433;color:white;padding:14px 22px;border:1px solid #ffda86;border-radius:14px">Leave room [F]</button>'
    overlay.querySelector('button').onclick=()=>this.exit()
    overlay.onpointerdown=e=>{
      if (e.target!==overlay) return
      overlay.setPointerCapture(e.pointerId)
      this.last=[e.clientX,e.clientY]
    }
    overlay.onpointermove=e=>{
      if(!overlay.hasPointerCapture(e.pointerId))return
      this.yaw -= (e.clientX-this.last[0])*.006
      this.pitch=T.MathUtils.clamp(this.pitch-(e.clientY-this.last[1])*.006,-1.45,1.45)
      this.last=[e.clientX,e.clientY]
    }
    window.addEventListener('keydown',e=>{
      if(!this.active)return
      e.stopImmediatePropagation()
      if(!e.repeat && ['KeyF','Escape'].includes(e.code))this.exit()
    },true)
  }
  near(){
    const g=this.game
    return this.ready && !g.ride && !g.aboard && Math.abs(g.pos.x+220)<6 && Math.abs(g.pos.z+94)<4
  }
  async enter(){
    if(this.active)return
    this.active=true
    document.exitPointerLock?.()
    document.body.append(this.overlay)
    document.querySelector('#ui').style.visibility='hidden'
    if(this.scene)return
    this.overlay.firstChild.textContent='Opening room…'
    try{
      this.pending ??= loader.loadAsync(roomURL)
      const {scene}=await this.pending
      scene.background=new T.Color(0xa6cce0)
      scene.add(new T.AmbientLight(0xffffff,1.9))
      this.scene=scene
      this.overlay.firstChild.textContent='My Room · Drag to look around'
    }catch(error){
      this.pending=null
      this.exit()
      this.game.say('Room unavailable. Try again.')
      console.warn(error)
    }
  }
  exit(){
    this.active=false
    this.overlay.remove()
    document.querySelector('#ui').style.visibility=''
    this.game.cam.snap=true
  }
  draw(renderer){
    if(!this.scene)return
    const c=this.camera
    c.aspect=renderer.domElement.width/renderer.domElement.height
    c.updateProjectionMatrix()
    c.rotation.set(this.pitch,this.yaw,0,'YXZ')
    renderer.setRenderTarget(null)
    renderer.render(this.scene,c)
  }
}
