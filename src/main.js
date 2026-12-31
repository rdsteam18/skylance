import { equipSamurai } from './entities/SamuraiCostume.js'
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
import { createRenderer, createStudioEnvironment, precompileScene } from './core/renderer.js'
import { InteriorZoneManager } from './world/InteriorZoneManager.js'
import { ChunkManager } from './world/ChunkManager.js'
import { OcclusionCullingSystem } from './world/OcclusionCullingSystem.js'
import { CrowdVATSystem } from './world/CrowdVATSystem.js'
import { LODSystem } from './world/LODSystem.js'
import { EnemySpatialGrid } from './core/EnemySpatialGrid.js'
import { FlowFieldSystem } from './core/FlowFieldSystem.js'
import { precompileAllShaders } from './core/ShaderPrecompiler.js'
import { createAnimatedNormalController } from './shaders/AnimatedNormals.js'
import { buildLowPolyForest } from './world/LowPolyForest.js'
import { AssetPreloader } from './core/AssetPreloader.js'
import { OfficialAssetLoader } from './world/OfficialAssetLoader.js'
import { detectHardware } from './core/quality.js'
import { PerformanceGovernor } from './core/PerformanceGovernor.js'
import { graphics } from './core/graphics.js'
import { WeatherSystem } from './core/weather.js'
import { TerrainBVH, setActiveBVH } from './world/bvh.js'
import { layout, hud } from './ui/hud.js'
import { MobileHUD } from './ui/MobileHUD.js'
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
import { buildTunnels } from './world/TunnelBuilder.js'
import { FoliageInstancer } from './world/FoliageInstancer.js'
import { buildVehicleFleet } from './entities/VehicleFleet.js'
import { buildVehicleRoadPolish } from './shaders/VehicleRoadPolish.js'
import { buildVehicleScenicStrip } from './world/VehicleScenicStrip.js'
import { buildMountsAndAnimals } from './entities/MountsAndAnimalsPolish.js'
import { buildCastleCrownAndArmy } from './world/castle/CastleCrownAndArmy.js'
import { applyMonsterTextures } from './entities/MonsterVisualPolish.js'
import { buildVillageRoadConnector } from './world/VillageRoadConnector.js'
import { SkillAndLifeSystem } from './entities/NPCLifeAndSkills.js'
import { buildTrainPathPolish } from './world/TrainPathPolish.js'
import { road as roadX } from './world/layout.js'
import { WorldSpatialPlanner } from './world/WorldSpatialPlanner.js'
import { buildRailwayNetwork } from './world/RailwayBuilder.js'
import { Village } from './world/Village.js'
import { loadWheelerHouse } from './world/WheelerHouseLoader.js'
import { AssetManager } from './assets/AssetManager.js'
import { loadUploadedAssets } from './world/UploadedAssetsLoader.js'
import { CastleBuilder } from './world/CastleBuilder.js'
import { installCollisions } from './physics/StaticColliderGrid.js'
import { Wildlife as VillageWildlife } from './creatures/Wildlife.js'
import { Survival } from './game/Survival.js'
import { InventoryUI } from './ui/InventoryUI.js'
import { WeaponManager } from './entities/WeaponManager.js'
import { floorAt } from './world/terrain.js'
import { buildRegionalArenas } from './world/WorldExpansion.js'
import { DayNightCycle } from './shaders/DayNightCycle.js'
import { WildlifeSystem } from './entities/WildlifeSystem.js'
import { NightMonsterSystem } from './entities/NightMonsterSystem.js'
import { DemodogMonsterSystem } from './entities/DemodogMonsterSystem.js'
import { RegionalBossSystem } from './entities/RegionalBossSystem.js'
import { BossSystem, LycagonBoss } from './entities/BossSystem.js'
import { MissionDirector } from './story/MissionDirector.js'
import { CursedBattlefieldEvent } from './story/CursedBattlefieldEvent.js'
import { ArmyBuilderAndDragonWar } from './story/ArmyBuilderAndDragonWar.js'
import { GameHUD } from './ui/GameHUD.js'
import { LawAndJailSystem } from './story/LawAndJailSystem.js'
import { CrimeAndArrestSystem } from './story/CrimeAndArrestSystem.js'
import { ArmyPatrolSystem } from './entities/ArmyPatrolSystem.js'
import { PrisonSystem } from './world/PrisonSystem.js'
import { EconomySystem } from './story/EconomySystem.js'
import { ShopModal } from './ui/ShopModal.js'
import { CombatPolish } from './entities/CombatPolish.js'
import { CombatTargetRegistry, registerWorldActors } from './core/CombatTargetRegistry.js'
import { FirstPersonView } from './core/FirstPersonView.js'
import { InventoryGridModal } from './ui/InventoryGridModal.js'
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
window.addEventListener('error', (e) => {
  if (e.error) fail(e.error)
})
window.addEventListener('unhandledrejection', (e) => {
  console.warn('Unhandled rejection:', e.reason)
})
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
  const isMobileBoot =
    (typeof navigator !== 'undefined' && /Mobi|Android|iPhone|iPad|iPod/i.test(navigator.userAgent)) ||
    Math.min(innerWidth, innerHeight) <= 600
  const land = landscape(scene, blocks, opt),
    water = ocean(scene, { isMobile: isMobileBoot })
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
  const costumeReady = equipSamurai(game.hero.hunter)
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
      game.chunkManager?.setTier?.(game.graphics.tier)
      game.save()
    },
    getChunkStats: () => game.chunkManager?.getStats?.() || null,
    setChunkViewDistance: (v) => game.chunkManager?.setViewDistance?.(v),
    setChunkBorders: (on) => game.chunkManager?.setShowBorders?.(on),
    getOcclusionStats: () => game.occlusion?.getStats?.() || null,
    setOcclusionEnabled: (on) => game.occlusion?.setEnabled?.(on),
    getPerfStats: () => ({
      vat: game.crowdVAT?.getStats?.() || null,
      grid: game.enemyGrid?.getStats?.() || null,
      flow: game.flowField?.getStats?.() || null,
      lod: game.lodSystem?.getStats?.() || null,
      pool: game.nightMonsters?.getPoolStats?.() || null,
      shaders: game.shaderCompileStats || null,
      voices: game.sound?.getVoiceStats?.() || null,
      forest: game.lowPolyForest?.getStats?.() || null,
      anim: game.hero?.getAnimStats?.() || null,
    }),
  })
  // Minecraft-style 3-ring dynamic chunk streaming (96m chunks over 2400x2400m world)
  const chunkManager = (game.chunkManager = new ChunkManager(scene, game, {
    tier: game.graphics.tier,
    isWebGPU: isWebGPURenderer,
  }))
  // Warm cached PBR material set for active tier
  game.pbrFactory = pbrFactory
  game.pbrInspector = pbrInspector
  const vfx = (game.vfx = new ParticleVFXSystem(scene, game.graphics.tier))
  const governor = (game.governor = new PerformanceGovernor(
    (ratio) => {
      const minR = game.graphics.isMobile ? 1.15 : 0.7
      const clamped = Math.max(minR, Math.min(game.graphics.pixelRatioCap || 2, ratio))
      renderer.setPixelRatio(clamped)
    },
    {
      isMobile: game.graphics.isMobile,
      onTrimBudget: (lvl) => game.graphics.trimBudget?.(lvl),
    },
  ))
  settings.isMobile = !!game.graphics.isMobile
  const gi = (game.gi = new GlobalIllumination(scene))
  const ragdolls = (game.ragdolls = new RagdollManager())
  const decals = (game.decals = new ImpactDecalPool(scene))
  // 3 Distinct Villages (Firstia, Aetherwind Timber Mill, Tidewatch Harbor) with 100% enterable houses & chests
  const saved = load()
  const villages = (game.villages = buildRegionalVillages(scene, blocks))
  game.houses = villages.houses
  const frontier = frontierExpansion(scene, game, blocks)
  game.loot = new LootFoodSystem(
    scene,
    saved?.looted || [],
    saved?.food ?? 2,
    (chest) => chunkManager.markChestOpened(chest.pos.x, chest.pos.z, chest.id),
  )
  for (const h of game.houses) game.loot.addChest(h.chestSpawn)
  chunkManager.registerHouses(game.houses)
  chunkManager.registerChests(game.loot.chests)
  // Second scheduled Passenger Express Train ("The Frontier Line") + multi-species trees (solid non-alphaTest on mobile)
  const express = (game.express = new PassengerTrainSystem(scene))
  game.spatialPlanner = new WorldSpatialPlanner()
  game.spatialPlanner.addRailCurve?.(express.curve, 180)
  buildRailwayNetwork(scene, express.curve)
  const animatedNormals = (game.animatedNormals = createAnimatedNormalController())
  const heroTrees = (game.heroTrees = buildHeroTrees(scene, {
    mobile: game.graphics.isMobile,
    animatedNormals: game.graphics.isMobile ? null : animatedNormals,
  }))
  const lowPolyForest = (game.lowPolyForest = buildLowPolyForest(scene, {
    isMobile: game.graphics.isMobile,
    tier: game.graphics.tier,
  }))
  const officialAssets = (game.officialAssets = new OfficialAssetLoader())
  const tunnels = (game.tunnels = buildTunnels(scene))
  const foliageInstancer = new FoliageInstancer()
  foliageInstancer.scatterWildflowers(scene, game.graphics.tier)
  // AAA Vehicle Fleet, Weathered Wet Asphalt, God-Rays, Exhaust Smoke & Layered Scenic Highway (3 subagents)
  const vehicleFleet = (game.vehicleFleet = buildVehicleFleet(scene, { roadX, groundY: floorAt }))
  const roadPolish = (game.roadPolish = buildVehicleRoadPolish(scene, { roadX, groundY: floorAt }))
  const scenicStrip = (game.scenicStrip = buildVehicleScenicStrip(scene, { roadX, groundY: floorAt }))
  const showroomExhaustPos = vehicleFleet.vehicles.map((v) => v.group.position)
  // 6 Parallel AAA Studio Subagent Modules
  const mountsShowroom = (game.mountsShowroom = buildMountsAndAnimals(scene, { groundY: floorAt }))
  const castleCrown = (game.castleCrown = buildCastleCrownAndArmy(scene, {
    origin: game.castle?.origin || { x: -220, z: -220 },
    groundY: floorAt,
  }))
  const villageRoads = (game.villageRoads = buildVillageRoadConnector(scene, { groundY: floorAt }))
  const trainSignals = (game.trainSignals = buildTrainPathPolish(scene, {
    railCurve: express.curve,
    groundY: floorAt,
  }))
  const skillsSystem = (game.skillsSystem = new SkillAndLifeSystem(scene))
  const arenas = buildRegionalArenas(scene)
  game.eclipseMonoliths = arenas.monoliths
  const dayNight = (game.dayNight = new DayNightCycle(scene))
  const wildlife = (game.wildlife = new WildlifeSystem(scene))
  const nightMonsters = (game.nightMonsters = new NightMonsterSystem(scene))
  const regionalBosses = (game.regionalBosses = new RegionalBossSystem(scene))
  const abyssalBoss = (game.abyssalBoss = new BossSystem(scene))
  const lycagon = (game.lycagon = new LycagonBoss(scene))
  game.monsterTextures = applyMonsterTextures(game)
  const missionDirector = (game.missionDirector = new MissionDirector(saved?.mission))
  const economy = (game.economy = new EconomySystem())
  const lawSystem = (game.lawSystem = new LawAndJailSystem(scene, { castleOrigin: { x: -220, z: -220 } }))
  const crimeSystem = (game.crimeSystem = new CrimeAndArrestSystem(scene))
  const armyPatrol = (game.armyPatrol = new ArmyPatrolSystem(scene, { envMap: scene.environment }))
  const prisonSystem = (game.prisonSystem = new PrisonSystem(scene, { origin: { x: -220, z: -220 } }))
  const shopModal = (game.shopModal = new ShopModal(economy, game))
  const combatRegistry = (game.combatRegistry = new CombatTargetRegistry())
  registerWorldActors(combatRegistry, game)
  const demodogs = (game.demodogs = new DemodogMonsterSystem(scene, game))
  const ashfall = (game.ashfall = new CursedBattlefieldEvent(scene, game))
  const dragonWar = (game.dragonWar = new ArmyBuilderAndDragonWar(scene, game, { envMap: scene.environment }))
  const gameHUD = (game.gameHUD = new GameHUD(dragonWar, game))
  const fpView = (game.fpView = new FirstPersonView(camera))
  const gridInv = (game.gridInv = new InventoryGridModal(game))
  const polish = (game.polish = new CombatPolish(scene))
  const worldFX = (game.worldFX = buildWorldInteractions(scene))
  // 180x180m 31-house Village (placed west of rail line, zero overlap) + Your House courtyard dummy
  const westVillage = (game.westVillage = new Village({ seed: 2026, envMap: scene.environment }))
  const westVillageBaseY = floorAt(-220, -30) + 0.04
  westVillage.group.position.set(-220, westVillageBaseY, -30)
  scene.add(westVillage.group)
  loadWheelerHouse(scene, westVillage, game)
  const assetManager = (game.assetManager = new AssetManager())
  loadUploadedAssets(scene, game, assetManager).catch((err) =>
    console.warn('Uploaded assets skipped:', err?.message || err),
  )
  // Stage 1 Castle (north of the 31-house Village, clear of the Iron Rail line)
  game.castle = new CastleBuilder(scene)
  game.castle.group.attach(castleCrown.root)
  installCollisions(game)
  const interiorZones = (game.interiorZones = new InteriorZoneManager(scene, game))
  const exteriorGroups = [
    land.chunks,
    sky.sky,
    vehicleFleet?.root,
    roadPolish?.root,
    scenicStrip?.root,
    mountsShowroom?.root,
    villageRoads?.root,
    trainSignals?.root,
    tunnels?.root,
    heroTrees,
    lowPolyForest?.root,
    westVillage?.group,
    game.castle?.group,
    prisonSystem?.group,
    armyPatrol?.group,
  ]
  const occlusion = (game.occlusion = new OcclusionCullingSystem())
  occlusion.populateFromWorld(game)
  occlusion.registerWorldTargets(game)
  const enemyGrid = (game.enemyGrid = new EnemySpatialGrid({ cellSize: 12 }))
  const flowField = (game.flowField = new FlowFieldSystem())
  const crowdVAT = (game.crowdVAT = new CrowdVATSystem(scene, { keepRealBones: 10 }))
  const lodSystem = (game.lodSystem = new LODSystem(scene, { switchDist: game.graphics.isMobile ? 42 : 68 }))
  lodSystem.registerWorld(game, { isMobile: game.graphics.isMobile })
  nightMonsters.prewarmPool({ wolf: 4, golem: 2, skeleton: 3 })
  // Full 10-species Wildlife + Survival + 24-slot InventoryUI (anchored cleanly to Village origin)
  const survival = (game.survival = new Survival())
  survival.load(localStorage)
  const villageWildlife = (game.villageWildlife = new VillageWildlife(scene, {
    envMap: scene.environment,
    ground: (lx, lz) => game.surfaceHeight(-220 + lx, -30 + lz,westVillageBaseY) - westVillageBaseY,
  }))
  villageWildlife.group.position.set(-220, westVillageBaseY, -30)
  const bagUI = (game.bagUI = new InventoryUI(survival, {
    getPosition: () => ({
      x: game.pos.x - villageWildlife.group.position.x,
      y: game.pos.y - villageWildlife.group.position.y,
      z: game.pos.z - villageWildlife.group.position.z,
    }),
    onEquip: (id) => {
      if (game.weapons?.equip?.(id)) {
        bagUI.setEquipped(id)
        sound.play('latch')
      }
    },
  }))
  const dummyGroup = new T.Group()
  dummyGroup.position.set(-220, floorAt(-220, -86) + 0.04, -86)
  const dPost = new T.Mesh(new T.CylinderGeometry(0.14, 0.16, 1.9, 8), new T.MeshStandardMaterial({ color: 0x6b4a2f }))
  dPost.position.y = 0.95
  const dArm = new T.Mesh(new T.BoxGeometry(1.3, 0.16, 0.16), new T.MeshStandardMaterial({ color: 0x8a6238 }))
  dArm.position.y = 1.4
  const dHead = new T.Mesh(new T.SphereGeometry(0.24, 10, 10), new T.MeshStandardMaterial({ color: 0xd9cbb0 }))
  dHead.position.y = 1.95
  dummyGroup.add(dPost, dArm, dHead)
  scene.add(dummyGroup)
  game.dummyPos = dummyGroup.position
  // 6-Weapon Manager (Twin sabres, Long sword, Spear, War hammer, Bow, Fists)
  const weapons = (game.weapons = new WeaponManager(game.hero.hunter, scene, {
    envMap: scene.environment,
    getGround: floorAt,
    onArrowHit: (p) => {
      const dmg = (game.weapons.current.damage || 16) + (game.upgrades?.blade || 0) * 6
      if (p.distanceTo(dummyGroup.position) < 1.3) {
        game.dmgPopup?.(p, String(dmg), 'crit')
        game.sound?.play?.('hit')
        return true
      }
      if (game.nightMonsters?.damageNearby?.(p, 1.6, dmg, 6, game) > 0) return true
      if (game.regionalBosses?.damageNearby?.(p, 2.2, dmg, 10, game) > 0) return true
      if (game.abyssalBoss?.damageNearby?.(p, 2.4, dmg, 12, game) > 0) return true
      if (game.lycagon?.damageNearby?.(p, 2.4, dmg, 12, game) > 0) return true
      if (game.dragonWar?.damageNearby?.(p, 2.8, dmg, 10, game, { isRanged: true, isCrossbow: true }) > 0) return true
      return false
    },
  }))
  if (saved?.weapon) weapons.equip(saved.weapon)
  // Always ensure golden-hour PMREM environment shine is bound on startup
  sky.setEnvironment(true)
  if (!scene.environment) {
    const studioEnv = createStudioEnvironment(renderer)
    if (studioEnv?.texture) {
      scene.environment = studioEnv.texture
      game.studioEnv = studioEnv
    }
  }
  game.hero.setEnvMap?.(scene.environment)
  const input = (game.input = new Input(canvas, sound, (k, v) => game.action(k, v)))
  input.yaw = game.yaw
  const draw = hud(game, () => gfx.apply(), debug)
  // Attach MobileHUD on touch devices (leaves desktop HUD & keyboard 100% untouched)
  let mobileHud = null
  let lastMiniDraw = 0
  const lookBuf = { x: 0, y: 0 }
  if (touch) {
    document.body.classList.add('mobile-hud')
    mobileHud = game.mobileHud = new MobileHUD({
      on: {
        attack: () => game.action('Attack', true),
        jump: () => game.action('Space', true),
        dodge: () => game.action('KeyR', true),
        parry: (down) => {
          game.a.guard = down ? 99 : 0
        },
        interact: () => game.interact(),
        weapon: (i) => {
          game.weapons?.equip(i)
          sound.play('latch')
        },
        food: () => game.loot?.eat?.(game),
        tool: (name) => {
          mobileHud?.releaseAll?.()
          if (name === 'Map') game.menu('map')
          else if (name === 'Drone') game.action('KeyC')
          else if (name === 'Photo') game.action('KeyP')
          else if (name === 'Gear') game.menu('gear')
          else if (name === 'Bag') bagUI.toggle()
          else if (name === 'Emotes') game.menu('emotes')
          else if (name === 'Lock-On') game.action('Tab')
          else if (name === 'Debug') debug.show()
          else if (name === 'Settings') game.menu('settings')
        },
      },
    })
    mobileHud.setWeapons(weapons.items)
  }
  addEventListener('resize', gfx.resize)
  // Auto-request landscape fullscreen on first touch on mobile devices
  if (touch) {
    const enterMobileFS = () => {
      if (!document.fullscreenElement && document.documentElement.requestFullscreen) {
        document.documentElement
          .requestFullscreen({ navigationUI: 'hide' })
          .then(() => screen.orientation?.lock?.('landscape').catch(() => {}))
          .catch(() => {})
      }
      setTimeout(gfx.resize, 250)
    }
    canvas.addEventListener('pointerdown', enterMobileFS, { once: true })
  }
  addEventListener('pagehide', () => {
    chunkManager.saveDeltas()
    game.save()
  })
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      mobileHud?.releaseAll?.()
      input.clear()
      sound.ctx?.suspend()
      chunkManager.saveDeltas()
      game.save()
    } else sound.ctx?.resume()
  })
  await progress(85, 'Downloading & Caching Game Assets: 0%')
  await AssetPreloader.run({
    heightFn: floorAt,
    pbrFactory,
    pbrSize: game.graphics.isMobile ? 256 : 256,
    onProgress: (pct, text) => {
      document.getElementById('progress').style.width = Math.min(92, 85 + Math.round(pct * 0.07)) + '%'
      status.textContent = text
    },
  })
  await progress(92, 'Streaming 3×3 spawn chunks…')
  await chunkManager.prewarm(game.pos.x, game.pos.z, renderer, camera)
  await progress(95, 'Pre-compiling shaders for zero-stutter combat…')
  game.tick(1 / 60)
  game.cam.update(1, game)
  try {
    enemyGrid.rebuildFromGame(game)
    flowField.forceRebuild(game.pos, game, (wx, wz) => floorAt(wx, wz) >= -1.85)
    game.shaderCompileStats = await precompileAllShaders(renderer, scene, camera, {
      extraObjects: [
        ...nightMonsters.getPooledObjects(),
        crowdVAT.instancedMesh,
        lodSystem.proxyGroup,
      ],
    })
  } catch (err) {
    console.warn('Shader pre-compilation skipped:', err?.message || err)
  }
  // Background non-blocking fetch of official Three.js assets (6s timeout + silent procedural fallback)
  officialAssets
    .loadWaterNormals(game.graphics.isMobile ? 4 : maxAnisotropy)
    .then((tex) => {
      if (tex) water.setNormals?.(tex)
    })
    .catch(() => {})
  officialAssets.preloadAll(scene, renderer, camera).catch(() => {})
  await progress(97, 'Fitting the hunter’s gear…')
  await costumeReady
  let first = true
  let frameCount = 0
  // Throttled manual shadow updates cut GPU shadow cost drastically on Desktop High/Ultra
  renderer.shadowMap.autoUpdate = false
  function render(alpha, dt, now) {
    if (failed) return
    if (game.home?.active) return game.home.draw(renderer)
    frameCount++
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
    let dn = null
    if (!game.paused) {
      // Gameplay-critical 60 Hz updates
      sound.setListenerPos(camera.position)
      animatedNormals.update(dt, weather.wind)
      lowPolyForest.update(game.time, weather.wind)
      enemyGrid.rebuildFromGame(game)
      flowField.update(dt, game.pos, game, (wx, wz) => floorAt(wx, wz) >= -1.85)
      if (game.hero?.setLookTarget && frameCount % 4 === 0) {
        let bestPos = null
        let bestSq = 14 * 14
        const px = game.pos.x, pz = game.pos.z
        const scan = (arr) => {
          if (!arr) return
          for (let i = 0; i < arr.length; i++) {
            const a = arr[i]
            if (!a || a.alive === false || !a.root?.visible) continue
            const p = a.root.position
            const dSq = (p.x - px) ** 2 + (p.z - pz) ** 2
            if (dSq > 0.5 && dSq < bestSq) { bestSq = dSq; bestPos = p }
          }
        }
        scan(game.nightMonsters?.monsters)
        scan(game.demodogs?.monsters)
        scan(game.enemies)
        scan(game.armyPatrol?.soldiers)
        if (bestPos) game.hero.setLookTarget({ x: bestPos.x, y: bestPos.y + 1.5, z: bestPos.z })
        else game.hero.setLookTarget(null)
      }
      dn = dayNight.update(dt, camera.position, settings, game)
      express.update(dt, sound)
      nightMonsters.update(dt, dn.isNight || missionDirector.eclipseActive, game)
      demodogs.update(dt, game.time, game)
      ashfall.update(dt, game.time, game)
      dragonWar.update(dt, game.time, game)
      gameHUD.update()
      const cineTarget = dragonWar.getCinematicTarget?.()
      if (cineTarget) {
        camera.lookAt(cineTarget.x, cineTarget.y, cineTarget.z)
      }
      regionalBosses.update(dt, game.time, game)
      game.abyssalActive = abyssalBoss.update(dt, game.time, game)
      game.lycagonActive = lycagon.update(dt, game.time, game)
      missionDirector.update(dt, game)
      lawSystem.update(dt, game.time, game)
      crimeSystem.update(dt, game.time, game)
      armyPatrol.update(dt, game.time, game)
      prisonSystem.update(dt, game.time, game)
      skillsSystem.update(dt)
      // Area-based visibility culling + full house/castle interior zone occlusion
      const distCastle = Math.hypot(game.pos.x - -220, game.pos.z - -220)
      const inCastleArea = distCastle < 84
      if (vehicleFleet?.root) vehicleFleet.root.visible = !inCastleArea
      if (mountsShowroom?.root) mountsShowroom.root.visible = !inCastleArea
      if (scenicStrip?.root) scenicStrip.root.visible = !inCastleArea
      if (roadPolish?.root) roadPolish.root.visible = !inCastleArea
      if (prisonSystem?.group) prisonSystem.group.visible = distCastle < 110 || game.lawSystem?.state === 'JAILED'
      interiorZones.update(game, exteriorGroups, game.hero?.root)
      if (game.inInterior && game.interiorName === 'Grand Throne Hall' && sky?.sky) {
        sky.sky.visible = true
      }
      chunkManager.update(dt, game.view === 'drone' ? game.cam.free : game.pos, game)
      westVillage.update(dt, game.pos)
      // Staggered ambient/scenery updates (even/odd frames -> eliminates main-thread stutter spikes!)
      if (frameCount % 2 === 0) {
        villages.update(dt * 2, game.pos)
        frontier.update()
        worldFX.update(dt * 2, game.time, dn.nightFactor, game.pos)
        vehicleFleet.update(dt * 2, game.time, settings.rain)
        roadPolish.update(dt * 2, game.time, settings.rain, showroomExhaustPos)
        mountsShowroom.update(dt * 2, game.time)
      }
      if (frameCount % 3 === 0) {
        scenicStrip.update(dt * 3, camera.position)
        castleCrown.update(dt * 3, game.time)
        villageRoads.update(dt * 3, game.time)
        trainSignals.update(dt * 3, game.time)
        tunnels.update(dt * 3)
        skillsSystem.updateNPCJobs(game.crowd, game.time)
        wildlife.update(dt * 3, game.time, game.pos, game)
      }
      villageWildlife.update(dt, game.pos, game.time, (id, n) => {
        const left = survival.pickup(id, n)
        survival.save(localStorage)
        return left
      })
      survival.handle(
        villageWildlife.sim,
        {
          guarding: game.a.guard > 0,
          rolling: game.a.dodge > 0,
          facing: () => true,
        },
        (id, n, p) => villageWildlife.drop(id, n, p.x, p.y, p.z),
      )
      if (survival.update(dt)) {
        game.teleport('Your House (Village)')
        survival.save(localStorage)
      }
      weapons.preUpdate()
      weapons.update(dt)
      fpView.update(dt, game.time, Math.abs(game.a.speed))
      gridInv.update()
    }
    if (mobileHud) {
      mobileHud.takeLook(lookBuf)
      if (lookBuf.x || lookBuf.y) {
        input.yaw += lookBuf.x * 0.0055
        input.pitch = Math.max(-1.1, Math.min(1.3, input.pitch + lookBuf.y * 0.0045))
        input.lastDrag = performance.now()
      }
      const zoomBuf = mobileHud.takeZoom()
      if (zoomBuf) {
        input.zoom = Math.max(2.45, Math.min(13, input.zoom + zoomBuf * 0.02))
      }
      const mode = game.ride?.id || 'foot'
      mobileHud.setMode(mode)
      const k = input.keys
      const setKey = (code, on) => {
        if (on) k.add(code)
        else k.delete(code)
      }
      const controlsLocked = game.paused || game.lawSystem?.state === 'JAILED'
      if (controlsLocked) {
        input.stick.x = 0
        input.stick.y = 0
        setKey('KeyW', false)
        setKey('KeyS', false)
        setKey('KeyA', false)
        setKey('KeyD', false)
        setKey('ShiftLeft', false)
      } else if (mode === 'foot') {
        input.stick.x = mobileHud.move.x
        input.stick.y = mobileHud.move.y
        setKey('KeyW', mobileHud.move.y > 0.15)
        setKey('KeyS', mobileHud.move.y < -0.15)
        setKey('KeyA', mobileHud.move.x < -0.15)
        setKey('KeyD', mobileHud.move.x > 0.15)
        setKey('ShiftLeft', !!mobileHud.move.sprint)
      } else {
        input.stick.x = mobileHud.drive.steer
        input.stick.y = (mobileHud.drive.gas ? 1 : 0) - (mobileHud.drive.brake ? 1 : 0)
        setKey('KeyW', !!mobileHud.drive.gas)
        setKey('KeyS', !!mobileHud.drive.brake)
        setKey('KeyA', mobileHud.drive.steer < 0)
        setKey('KeyD', mobileHud.drive.steer > 0)
        setKey('ShiftLeft', false)
      }
      if (!game.panel) {
        mobileHud.setStats(game.hp / game.maxHp, game.stamina / 100)
        mobileHud.setQuest(
          missionDirector.act === 3 ? 'ACT 3' : missionDirector.act === 2 ? 'ACT 2' : 'ACT 1',
          missionDirector.act >= 2 ? missionDirector.objective : game.objective,
        )
        const h = Math.floor(dayNight.hour) % 24
        const m = Math.floor((dayNight.hour % 1) * 60)
        mobileHud.setClock(h, m)
        mobileHud.setHeading(-game.cam.yaw)
        mobileHud.setWeapons(weapons.items)
        mobileHud.setWeapon(weapons.index)
        mobileHud.setInteract(game.hint || null)
        if (now - lastMiniDraw > 250) {
          lastMiniDraw = now
          if (game.map) {
            mobileHud.drawMinimap((_ctx, _size, canvas) => {
              game.map.paint(false, canvas)
            })
          } else {
            const src = document.getElementById('minimap')
            if (src && src.width > 0) {
              mobileHud.drawMinimap((ctx, size) => {
                ctx.clearRect(0, 0, size, size)
                ctx.drawImage(src, 0, 0, size, size)
              })
            }
          }
        }
      }
    }
    polish.update(dt, camera, game)
    game.cam.clampGround(game)
    // Ambient day/night soundscape (crickets, distant wolf howl, dawn birds)
    game.ambientTimer -= dt
    if (game.ambientTimer <= 0 && !game.paused) {
      game.ambientTimer = 6 + Math.random() * 8
      if (dn?.isNight) sound.play(Math.random() > 0.22 ? 'cricket' : 'howl')
      else if (dayNight.hour >= 5.5 && dayNight.hour < 9) sound.play('bird')
    }
    ragdolls.update(dt)
    decals.update(dt)
    water(renderer, camera, game.pos, tier)
    settings.isMobile = !!game.graphics.isMobile
    settings.forceUltra = !!game.graphics.explicitUltra
    if (renderer.shadowMap.enabled && frameCount % 3 === 0) {
      const sdx = game.pos.x - (game._lastShadowX ?? 1e9)
      const sdz = game.pos.z - (game._lastShadowZ ?? 1e9)
      if (sdx * sdx + sdz * sdz > 1.0) {
        game._lastShadowX = game.pos.x
        game._lastShadowZ = game.pos.z
        renderer.shadowMap.needsUpdate = true
      }
    }
    lodSystem.update(camera, game)
    crowdVAT.update(camera, game, game.time)
    occlusion.update(camera, game)
    composite(scene, camera, tier, settings, Math.abs(game.a.speed))
    const calls = renderer.info.render.calls
    occlusion.restoreFrame()
    crowdVAT.restoreFrame()
    lodSystem.restoreFrame()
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
  loop = createFixedLoop({ step: (dt) => { if (!game.home?.active) game.tick(dt) }, render })
  if (import.meta.env.DEV && window.testGame && new URLSearchParams(location.search).has('manual'))
    loop.frame(performance.now())
  else loop.start()
}
main().catch((error) => {
  console.error(error)
  fail(error)
})
