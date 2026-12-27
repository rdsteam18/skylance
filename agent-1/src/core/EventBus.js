export class EventBus {
  #listeners = new Map()
  #pending = []
  #dispatching = false

  constructor(onError = console.error) {
    this.onError = onError
  }

  on(type, listener) {
    // Snapshot only on subscription changes, never during a simulation step.
    const group = this.#listeners.get(type) ?? []
    if(!group.includes(listener)) this.#listeners.set(type,group.concat(listener))
    return () => {
      const current=this.#listeners.get(type)
      if (!current) return
      const next=current.filter(item=>item!==listener)
      if(next.length) this.#listeners.set(type,next)
      else this.#listeners.delete(type)
    }
  }

  // A listener can request a dismount without delivering it before the mount
  // notification has reached every other listener.
  emit(type, payload) {
    if (!this.#listeners.has(type)) return
    this.#pending.push(type,payload)
    if (this.#dispatching) return
    this.#dispatching = true
    try {
      for (let i=0;i<this.#pending.length;i+=2) {
        const listeners=this.#listeners.get(this.#pending[i])
        if (!listeners) continue
        for (let j=0;j<listeners.length;j++) {
          try { listeners[j](this.#pending[i+1]) } catch (error) { this.onError(error) }
        }
      }
    } finally {
      this.#pending.length=0
      this.#dispatching = false
    }
  }
}
