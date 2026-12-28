export const Mode = Object.freeze({
  ON_FOOT: 'ON_FOOT', HORSE: 'HORSE', CAR: 'CAR', BIKE: 'BIKE', TRAIN: 'TRAIN',
})

export class EventBus {
  #listeners = new Map()
  #pending = []
  #dispatching = false

  constructor(onError = console.error) {
    this.onError = onError
  }

  on(type, listener) {
    const group = this.#listeners.get(type) ?? new Set()
    this.#listeners.set(type, group)
    group.add(listener)
    return () => {
      group.delete(listener)
      if (!group.size && this.#listeners.get(type) === group) this.#listeners.delete(type)
    }
  }

  // A listener can request a dismount without delivering it before the mount
  // notification has reached every other listener.
  emit(type, payload) {
    this.#pending.push([type, payload])
    if (this.#dispatching) return
    this.#dispatching = true
    try {
      while (this.#pending.length) {
        const [name, value] = this.#pending.shift()
        for (const listener of [...(this.#listeners.get(name) ?? [])]) {
          try { listener(value) } catch (error) { this.onError(error) }
        }
      }
    } finally {
      this.#dispatching = false
    }
  }
}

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
      mode: Mode.ON_FOOT, mountId: null, checkpoint, hud: Object.freeze({ ...hud }),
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
    if (this.#current.mode !== Mode.ON_FOOT || mode === Mode.ON_FOOT ||
        !Object.values(Mode).includes(mode) || typeof mountId !== 'string' || !mountId.trim()) return false
    return this.#commit('mount', { mode, mountId })
  }

  // Pass the expected ID from delayed destruction callbacks. A stale event
  // from a previous vehicle must never dismount the current rider.
  dismount(expectedId = this.#current.mountId) {
    if (this.#current.mode === Mode.ON_FOOT || expectedId !== this.#current.mountId) return false
    return this.#commit('dismount', { mode: Mode.ON_FOOT, mountId: null })
  }

  relocate({ x, y, z }) {
    if (![x, y, z].every(Number.isFinite)) throw new TypeError('Invalid destination')
    return this.#commit('teleport', { mode: Mode.ON_FOOT, mountId: null },
      Object.freeze({ x, y, z }))
  }

  setCheckpoint(checkpoint) {
    checkCheckpoint(checkpoint)
    return checkpoint !== this.#current.checkpoint && this.#commit('checkpoint', { checkpoint })
  }

  updateHUD(patch) {
    if (!patch || typeof patch !== 'object') return false
    const old = this.#current.hud
    if (Object.keys(patch).every(key => Object.is(old[key], patch[key]))) return false
    return this.#commit('hud', { hud: Object.freeze({ ...old, ...patch }) })
  }
}
