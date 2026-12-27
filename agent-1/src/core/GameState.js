import { EventBus } from './EventBus.js'

export const Mode = Object.freeze({
  ON_FOOT: 'ON_FOOT', HORSE: 'HORSE', CAR: 'CAR', BIKE: 'BIKE', TRAIN: 'TRAIN',
  DRONE: 'DRONE',
})
const mounts = new Set([Mode.HORSE, Mode.CAR, Mode.BIKE, Mode.TRAIN])

function checkCheckpoint(value) {
  if (!Number.isSafeInteger(value) || value < 0) throw new RangeError('Invalid checkpoint')
}

export class GameState {
  #current
  #bus

  constructor({ checkpoint = 0, hud = {}, bus = new EventBus() } = {}) {
    checkCheckpoint(checkpoint)
    this.#bus = bus
    this.#current = Object.freeze({
      mode: Mode.ON_FOOT, travelMode: Mode.ON_FOOT, mountId: null, checkpoint, hud: Object.freeze({ ...hud }),
    })
  }

  get current() { return this.#current }
  get bus() { return this.#bus }

  #commit(action, fields, destination) {
    const previous = this.#current
    const current = Object.freeze({ ...previous, ...fields })
    this.#current = current
    this.#bus.emit('change', Object.freeze({ previous, current, action, destination }))
    return true
  }

  mount(mode, mountId) {
    if (this.#current.mode !== Mode.ON_FOOT ||
        !mounts.has(mode) || typeof mountId !== 'string' || !mountId.trim()) return false
    return this.#commit('mount', { mode, travelMode: mode, mountId })
  }

  // Pass the expected ID from delayed destruction callbacks. A stale event
  // from a previous vehicle must never dismount the current rider.
  dismount(expectedId = this.#current.mountId) {
    if (this.#current.travelMode === Mode.ON_FOOT || expectedId !== this.#current.mountId) return false
    const mode = this.isFlying ? this.#current.mode : Mode.ON_FOOT
    return this.#commit('dismount', { mode, travelMode: Mode.ON_FOOT, mountId: null })
  }

  relocate({ x, y, z }) {
    if (![x, y, z].every(Number.isFinite)) throw new TypeError('Invalid destination')
    return this.#commit('teleport', { mode: Mode.ON_FOOT, travelMode: Mode.ON_FOOT, mountId: null },
      Object.freeze({ x, y, z }))
  }

  get isFlying() { return this.#current.mode !== this.#current.travelMode }

  toggleView(view) {
    if (view !== Mode.DRONE) return false
    const mode = view === this.#current.mode ? this.#current.travelMode : view
    return this.#commit('view', { mode })
  }

  setCheckpoint(checkpoint) {
    checkCheckpoint(checkpoint)
    return checkpoint !== this.#current.checkpoint && this.#commit('checkpoint', { checkpoint })
  }

  updateHUD(patch) {
    const old = this.#current.hud
    if (Object.keys(patch).every(key => Object.is(old[key], patch[key]))) return false
    return this.#commit('hud', { hud: Object.freeze({ ...old, ...patch }) })
  }
}
