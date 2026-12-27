import { Vector3, MathUtils, Ray, Box3 } from 'three'
const { clamp, damp } = MathUtils
const up = new Vector3(0, 1, 0)

export class CameraRig {
  #yaw = 0
  #pitch = 0.14
  #distance = 5.3
  #boom = 5.3
  #target = new Vector3()
  #pivot = new Vector3()
  #direction = new Vector3()
  #hit = new Vector3()
  #expanded = new Box3()
  #ray = new Ray()
  #flying = new Vector3()
  #velocity = new Vector3()
  #flyFov = 56
  #snap = true
  #motion = { x: 0, y: 0, climb: 0 }
  #relative = {x:0,z:0,sprint:false}
  #speed = 0

  constructor(state) {
    this.state = state
    const bus = state.bus
    this.off = [
      bus.on('engine:ready', ({ camera, colliders }) => {
        this.camera = camera
        this.colliders = colliders
      }),
      bus.on('terrain:ready', ({ ground, probe }) => {
        this.ground = ground
        this.probe = probe
      }),
      bus.on('actor:pose', ({ position, speed }) => {
        this.#target.copy(position)
        this.#speed = speed
      }),
      bus.on('input:look', ({ dx, dy }) => {
        this.#yaw -= dx * 0.005
        this.#pitch = clamp(this.#pitch + dy * 0.004, state.isFlying ? -1.49 : -0.67, 1.49)
      }),
      bus.on('input:zoom', amount => {
        if (state.isFlying) this.#flyFov = clamp(this.#flyFov + 5 * amount, 22, 94)
        else this.#distance = clamp(this.#distance + amount, 2.1, 13)
      }),
      bus.on('input:motion', motion => {
        this.#motion = motion
        const c = Math.cos(this.#yaw), s = Math.sin(this.#yaw)
        this.#relative.x=motion.x*c-motion.y*s
        this.#relative.z=-motion.x*s-motion.y*c
        this.#relative.sprint=motion.sprint
        bus.emit('input:relative', this.#relative)
      }),
      bus.on('change', ({ action, previous, current, destination }) => {
        if (action === 'teleport') {
          this.#yaw = 0
          this.#pitch = 0.14
          this.#target.copy(destination)
          this.#distance = 5.3
        }
        if (['view', 'teleport', 'mount', 'dismount'].includes(action)) {
          this.#velocity.set(0, 0, 0)
          this.#motion = { x: 0, y: 0, climb: 0 }
          this.#snap = true
        }
        if (action !== 'view') return
        if (previous.mode === previous.travelMode && current.mode !== current.travelMode) {
          this.#flying.copy(this.camera.position)
          this.#flyFov = 56
        } else if (!state.isFlying) {
          this.#pitch = clamp(this.#pitch, -0.25, 0.65)
        }
      }),
      bus.on('camera:frame', ({ delta }) => this.update(delta)),
      bus.on('engine:dispose', () => this.off.forEach(off => off())),
    ]
  }

  update(dt) {
    const camera = this.camera
    const riding = !this.state.isFlying && this.state.current.mountId !== null
    const yaw = this.#yaw, pitch = Math.min(1.49,this.#pitch + (riding ? 0.15 : 0))
    const arm = this.#direction.set(
      Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch),
    )
    let fov = 56
    if (this.state.isFlying) {
      const { x, y, climb, sprint } = this.#motion
      const speed = sprint ? 21 : 8
      const desired = this.#hit.copy(arm).multiplyScalar(-y)
      desired.x += x * Math.cos(yaw)
      desired.z -= x * Math.sin(yaw)
      desired.y += climb
      desired.clampLength(0, 1).multiplyScalar(speed)
      this.#velocity.lerp(desired, 1 - Math.exp(-10 * dt))
      this.#flying.addScaledVector(this.#velocity, dt)
      const floor = this.ground(this.#flying.x,this.#flying.z)
      this.#flying.y = clamp(this.#flying.y, Math.max(-1.15, floor+0.25), 130)
      camera.position.copy(this.#flying)
      camera.rotation.set(-pitch, yaw, 0, 'YXZ')
      fov = this.#flyFov
    } else {
      this.#pivot.copy(this.#target)
      this.#pivot.y += 1.38
      this.#ray.set(this.#pivot, arm)
      const portrait = clamp(1 / camera.aspect - 1,0,1.5)
      let limit = this.#distance + (riding ? 2.1 : 0) + portrait*2.15
      const distance = this.probe.distance(this.#ray,limit)
      if (distance<limit) limit = Math.max(0.24,distance-0.25)
      for (const box of this.colliders) {
        if (!box.isBox3) continue
        this.#expanded.copy(box).expandByScalar(0.16)
        if (this.#ray.intersectBox(this.#expanded, this.#hit)) {
          limit = Math.min(limit, Math.max(0.15, this.#hit.distanceTo(this.#pivot) - 0.07))
        }
      }
      // Contract immediately at a wall and ease out after clearing it.
      this.#boom = this.#snap ? limit : Math.min(limit, damp(this.#boom, limit, 10, dt))
      camera.position.copy(this.#pivot).addScaledVector(arm, this.#boom)
      camera.position.y = Math.max(this.ground(camera.position.x,camera.position.z)+0.24,
        -1.15, camera.position.y)
      camera.lookAt(this.#pivot)
      fov += Math.min(11, this.#speed * 0.67)
    }
    camera.fov = this.#snap ? fov : damp(camera.fov, fov, 9, dt)
    camera.updateProjectionMatrix()
    this.#snap = false
    this.state.bus.emit('camera:heading', -yaw)
  }
}
