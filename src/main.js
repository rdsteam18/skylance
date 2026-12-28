import { frontierExpansion } from './world/FrontierExpansion.js'
import * as T from 'three'
import './ui/hud.css'
import { createFixedLoop } from './stability/loop.mjs'
import { createCollisionOverlay, createDebugDrawer } from './stability/debug.mjs'
import { optional, meshopt, navigation, physics } from './core/bridges.js'
import { Input, touch } from './core/input.js'
import { Game, load } from './core/game.js'
import { Sound } from './core/audio.js'
import { rigBatches, setTSLMode } from './core/kit.js'
import { createRenderer, precompileScene } from './core/renderer.js'
import { detectHardware } from './core/quality.js'
import { PerformanceGovernor } from './core/PerformanceGovernor.js'
import { graphics } from './core/graphics.js'
import { WeatherSystem } from './core/weather.js'
import { TerrainBVH, setActiveBVH } from './world/bvh.js'
import { layout, hud } from './ui/hud.js'
import { landscape } from './world/terrain.js'
import { outpost } from './world/outpost.js'
import { atmosphere } from './shaders/sky.js'
import { syncShaderUniforms, sunDir } from './shaders/surfaces.js'
import { snapSunShadow } from './shaders/LightingShadows.js'
import { PBRMaterialFactory, createPBRInspector } from './shaders/PBRMaterialFactory.js'
import { GlobalIllumination } from './shaders/GlobalIllumination.js'
import { updateWindField } from './shaders/WindField.js'
import { ParticleVFXSystem } from './entities/ParticleVFXSystem.js'
import { RagdollManager, ImpactDecalPool } from './entities/NPCSystem.js'
import { LootFoodSystem } from './entities/LootFoodSystem.js'
import { buildRegionalVillages } from './world/VillageArchitect.js'
import { PassengerTrainSystem } from './entities/PassengerTrainSystem.js'
import { buildHeroTrees } from './world/TreeGenerator.js'
import { buildRegionalArenas } from './world/WorldExpansion.js'
import { DayNightCycle } from './shaders/DayNightCycle.js'
import { WildlifeSystem } from './entities/WildlifeSystem.js'
import { NightMonsterSystem } from './entities/NightMonsterSystem.js'
import { RegionalBossSystem } from './entities/RegionalBossSystem.js'
import { BossSystem, LycagonBoss } from './entities/BossSystem.js'
import { MissionDirector } from './story/MissionDirector.js'
import { CombatPolish } from './entities/CombatPolish.js'
import { buildWorldInteractions } from './world/WorldInteractions.js'
import { ocean } from './shaders/water.js'
import { post } from './shaders/post.js'

const loading = document.querySelector('#loading'),
  status = document.querySelector('#status'),
  canvas = document.querySelector('#game')
let loop,
  failed = false
function fail(error) {
  if (failed) return
  failed = true
  loop?.stop()
  loading.hidden = false
  loading.style.opacity = 1
  status.textContent = error?.message || 'This browser needs WebGL 2 with hardware acceleration enabled.'
  const btn = document.createElement('button')
  btn.textContent = 'Reload'
  btn.onclick = () => location.reload()
  loading.append(btn)
}
window.addEventListener('error', (e) => fail(e.error))
window.addEventListener('unhandledrejection', (e) => fail(e.reason))
canvas.addEventListener('webglcontextlost', (e) => {
  e.preventDefault()
  fail(new Error('Graphics context lost. Reload to resume your checkpoint.'))
})
async function progress(p, text) {
  document.getElementById('progress').style.width = p + '%'
  status.textContent = text
  await new Promise((resolve) => setTimeout(resolve, 20))
}
async function main() {
  await progress(9, 'Initializing WebGPU / WebGL2 pipeline…')
  const isFileProtocol = location.protocol === 'file:'
  const fallback = new URLSearchParams(location.search).has('fallback')
  const wantWebGPU = new URLSearchParams(location.search).has('webgpu')
  const {
    renderer,
    isWebGPURenderer,
    backend,
    maxAnisotropy,
    floatTargets: fp,
    gpuName: gpu,
  } = await createRenderer(canvas, { forceWebGL: !wantWebGPU || fallback || isFileProtocol })
  setTSLMode(isWebGPURenderer)
  const hardware = detectHardware({
    gpu,
    cores: navigator.hardwareConcurrency,
    memory: navigator.deviceMemory,
    mobile: touch,
    shortSide: Math.min(innerWidth, innerHeight),
    floatTargets: fp,
  })
  // Low-Memory / file:// Safe Mode: bypass heavy WASM heaps when deviceMemory <= 4GB, ?fallback, or file://
  const safeMode = fallback || hardware.lowMemory || isFileProtocol
  const settings = {
    quality: -1,
    sun: 14,
    rain: 0,
    fov: 55,
    volume: 0.46,
    mute: false,
    post: true,
    bloom: true,
    blur: true,
    ao: true,
    ...load()?.settings,
  }
  const scene = new T.Scene(),
    blocks = [],
    sound = new Sound()
  sound.volume = settings.volume
  sound.muted = settings.mute
  layout()
  const jolt = safeMode ? null : optional(physics),
    optimizer = safeMode ? null : optional(meshopt)
  await progress(18, 'Baking surface textures and daylight…')
  const sky = atmosphere(scene, renderer)
  await progress(32, 'Eroding the plains and building BVH index…')
  const opt = await optimizer
  const land = landscape(scene, blocks, opt),
    water = ocean(scene)
  const bvh = new TerrainBVH(land.chunks)
  setActiveBVH(bvh)
  await progress(51, 'Building Firstia and batching props…')
  const buildings = outpost(scene, blocks)
  const nav = safeMode ? null : optional(() => navigation(blocks))
  await progress(76, safeMode ? 'Low-memory safe mode: JS physics active…' : 'Preparing physics and navigation…')
  const bridges = { physics: await jolt, nav: await nav }
  const game = new Game(scene, blocks, bridges, sound, buildings, settings)
  const weather = (game.weather = new WeatherSystem())
  const camera = game.cam.camera,
    composite = post(renderer, scene)
  await progress(82, 'Configuring 4-tier graphics & foliage…')
  const gfx = graphics(scene, renderer, game, hardware, sky, land, maxAnisotropy)
  const pose = rigBatches(scene, [game.hero.root, game.pip.root])
  const wire = createCollisionOverlay(scene, () => [
    ...blocks,
    ...game.fx.items.filter((i) => !i.broken).map((i) => i.bounds),
  ])
  const pbrFactory = new PBRMaterialFactory()
  const pbrInspector = createPBRInspector(scene)
  const debug = createDebugDrawer({
    teleport: (name) => game.teleport(name),
    setWireframes: wire.setEnabled,
    setPBRMode: (mode) => pbrInspector.setMode(mode),
    setQuality: (q) => {
      settings.quality = q
      gfx.apply()
      game.save()
    },
  })
  // Warm cached PBR material set for active tier
  game.pbrFactory = pbrFactory
  game.pbrInspector = pbrInspector
  const vfx = (game.vfx = new ParticleVFXSystem(scene, game.graphics.tier))
  const governor = (game.governor = new PerformanceGovernor())
  const gi = (game.gi = new GlobalIllumination(scene))
  const ragdolls = (game.ragdolls = new RagdollManager())
  const decals = (game.decals = new ImpactDecalPool(scene))
  // 3 Distinct Villages (Firstia, Aetherwind Timber Mill, Tidewatch Harbor) with 100% enterable houses & chests
  const saved = load()
  const villages = (game.villages = buildRegionalVillages(scene, blocks))
  game.houses = villages.houses
  const frontier = frontierExpansion(scene, game, blocks)
  game.loot = new LootFoodSystem(scene, saved?.looted || [], saved?.food ?? 2)
  for (const h of game.houses) game.loot.addChest(h.chestSpawn)
  // Second scheduled Passenger Express Train ("The Frontier Line") + multi-species alpha-cutout trees
  const express = (game.express = new PassengerTrainSystem(scene))
  buildHeroTrees(scene)
  const arenas = buildRegionalArenas(scene)
  game.eclipseMonoliths = arenas.monoliths
  const dayNight = (game.dayNight = new DayNightCycle(scene))
  const wildlife = (game.wildlife = new WildlifeSystem(scene))
  const nightMonsters = (game.nightMonsters = new NightMonsterSystem(scene))
  const regionalBosses = (game.regionalBosses = new RegionalBossSystem(scene))
  const abyssalBoss = (game.abyssalBoss = new BossSystem(scene))
  const lycagon = (game.lycagon = new LycagonBoss(scene))
  const missionDirector = (game.missionDirector = new MissionDirector(saved?.mission))
  const polish = (game.polish = new CombatPolish(scene))
  const worldFX = (game.worldFX = buildWorldInteractions(scene))
  // Always ensure golden-hour PMREM environment shine is bound on startup
  sky.setEnvironment(true)
  game.hero.setEnvMap?.(scene.environment)
  const input = (game.input = new Input(canvas, sound, (k, v) => game.action(k, v)))
  input.yaw = game.yaw
  const draw = hud(game, () => gfx.apply(), debug)
  addEventListener('resize', gfx.resize)
  addEventListener('pagehide', () => game.save())
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      input.clear()
      sound.ctx?.suspend()
      game.save()
    } else sound.ctx?.resume()
  })
  await progress(88, 'Pre-compiling shaders for zero-stutter combat…')
  game.tick(1 / 60)
  game.cam.update(1, game)
  try {
    await precompileScene(renderer, scene, camera)
  } catch (err) {
    console.warn('Shader pre-compilation skipped:', err?.message || err)
  }
  await progress(95, 'Fitting the hunter’s gear…')
  let first = true
  function render(alpha, dt, now) {
    if (failed) return
    renderer.info.reset()
    weather.update(dt, settings, scene, sound, sky)
    updateWindField(game.time, weather.wind)
    gi.update(dt, game.pos, { rain: settings.rain })
    syncShaderUniforms(game.time * weather.wind, settings.rain)
    sky.update(camera, game.pos, settings.sun, game.danger)
    snapSunShadow(sky.light, game.pos, sunDir.value, 74)
    const tier = game.graphics.tier
    gfx.cull()
    pose()
    wire.sync()
    vfx.update(dt, weather.wind * 0.4, weather.wind * 0.12)
    villages.update(dt, game.pos); frontier.update()
    express.update(dt, sound)
    const dn = dayNight.update(dt, camera.position, settings, game)
    wildlife.update(dt, game.time, game.pos)
    nightMonsters.update(dt, dn.isNight || missionDirector.eclipseActive, game)
    regionalBosses.update(dt, game.time, game)
    game.abyssalActive = abyssalBoss.update(dt, game.time, game)
    game.lycagonActive = lycagon.update(dt, game.time, game)
    missionDirector.update(dt, game)
    worldFX.update(dt, game.time, dn.nightFactor, game.pos)
    polish.update(dt, camera, game)
    // Ambient day/night soundscape (crickets, distant wolf howl, dawn birds)
    game.ambientTimer -= dt
    if (game.ambientTimer <= 0 && !game.paused) {
      game.ambientTimer = 6 + Math.random() * 8
      if (dn.isNight) sound.play(Math.random() > 0.22 ? 'cricket' : 'howl')
      else if (dayNight.hour >= 5.5 && dayNight.hour < 9) sound.play('bird')
    }
    ragdolls.update(dt)
    decals.update(dt)
    water(renderer, camera, game.pos, tier)
    composite(scene, camera, tier, settings, Math.abs(game.a.speed))
    const calls = renderer.info.render.calls
    const snap = governor.sample(now, { paused: game.paused, renderer })
    const extra = snap.frameMs + 'ms · ' + Math.round(snap.triangles / 1000) + 'k tris' + (snap.heapMB ? ' · ' + snap.heapMB + 'MB' : '')
    debug.sample(now, calls, extra)
    game.graphics.drs.sample(now, game.paused)
    const profile = [
      game.graphics.profile.name,
      backend.toUpperCase(),
      game.graphics.drs.fps + ' FPS',
      Math.round(game.graphics.drs.ratio * 100) + '% res',
      calls + ' calls',
      game.graphics.format,
      bridges.physics ? 'Jolt' : 'JS physics',
      bridges.nav ? 'Recast' : 'JS nav',
    ].join(' · ')
    draw(now, profile)
    if (first) {
      first = false
      loading.style.opacity = 0
      loading.style.pointerEvents = 'none'
      setTimeout(() => (loading.hidden = true), 550)
    }
  }
  if (import.meta.env.DEV && new URLSearchParams(location.search).has('test'))
    window.testGame = { game, renderer, scene, render }
  await progress(100, 'Entering Firstia…')
  loop = createFixedLoop({ step: (dt) => game.tick(dt), render })
  if (import.meta.env.DEV && window.testGame && new URLSearchParams(location.search).has('manual'))
    loop.frame(performance.now())
  else loop.start()
}
main().catch((error) => {
  console.error(error)
  fail(error)
})
