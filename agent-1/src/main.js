import { Engine } from './core/Engine.js'
import { EventBus } from './core/EventBus.js'
import { GameState } from './core/GameState.js'
import { InputManager } from './core/InputManager.js'
import { CameraRig } from './core/CameraRig.js'
import { installTravel } from './core/Travel.js'
import { installTerrain } from './world/TerrainBuilder.js'
import { installHunter } from './entities/HunterCharacter.js'
import { installRides } from './entities/Rides.js'
import { installHUD, showFailure } from './ui/GameHUD.js'
import { installSimulation } from './shaders/Simulation.js'
import { installContacts } from './shaders/Contacts.js'

async function boot() {
  const bus = new EventBus(error => {
    showFailure(error.message)
    throw error
  })
  const state = new GameState({bus})
  installHUD(state)
  const engine = new Engine(document.getElementById('game'),state)
  new InputManager(engine.canvas,state)
  new CameraRig(state)
  installTerrain(bus)
  installSimulation(bus)
  installContacts(bus)
  installHunter(bus)
  installRides(bus)
  installTravel(state)
  const leave = event => { if (!event.persisted) engine.dispose() }
  window.addEventListener('pagehide', leave)
  if (import.meta.hot) import.meta.hot.dispose(() => {
    window.removeEventListener('pagehide', leave)
    engine.dispose()
  })
  await engine.start()
}

boot().catch(error => {
  showFailure('Unable to start. ' + error.message)
  console.error(error)
})
