// src/world/UploadedAssetsLoader.js
// Integrates the 3 uploaded Low-Poly Medieval Houses (all tiers) and the 4 High-Poly
// Soldier Honor Guard models (streamed on Medium/Ultra tiers via AssetManager).
// Zero dynamic PointLights, safe fallback on file:// or offline networks.
import * as T from 'three'
import { floorAt } from './terrain.js'

const HOUSE_PLACEMENTS = [
  { id: 'medieval_house_1', x: -34, z: 74, rotY: Math.PI * 0.15, span: 10.5 },
  { id: 'medieval_house_3', x: -48, z: 58, rotY: Math.PI * 0.48, span: 9.2 },
  { id: 'medieval_house_5', x: 34, z: 72, rotY: -Math.PI * 0.35, span: 8.8 },
  { id: 'medieval_house_1', x: -178, z: 18, rotY: -Math.PI * 0.5, span: 10.2 },
  { id: 'medieval_house_3', x: -195, z: 32, rotY: Math.PI * 0.25, span: 9.0 },
  { id: 'medieval_house_5', x: -256, z: 22, rotY: Math.PI * 0.72, span: 8.6 },
]

// High-poly static soldier meshes placed as Royal Honor Guards / Vanguard Champions
const CHAMPION_PLACEMENTS = [
  { id: 'medieval_soldier', x: -224, z: -156, rotY: 0, height: 2.35 },
  { id: 'ancient_soldier_1', x: -216, z: -156, rotY: 0, height: 2.35 },
  { id: 'ancient_soldier', x: -374, z: -116, rotY: Math.PI, height: 2.55 },
  { id: 'fantasy_soldier', x: -386, z: -116, rotY: Math.PI, height: 2.55 },
]

function normalizeModel(template, targetSize, byHeight = false) {
  const clone = template.clone(true)
  clone.updateMatrixWorld(true)
  const box = new T.Box3().setFromObject(clone)
  const size = box.getSize(new T.Vector3())
  const ref = byHeight ? Math.max(size.y, 0.001) : Math.max(size.x, size.z, size.y, 0.001)
  const scale = targetSize / ref
  clone.scale.setScalar(scale)
  clone.updateMatrixWorld(true)
  const cb = new T.Box3().setFromObject(clone)
  const cc = cb.getCenter(new T.Vector3())
  clone.position.set(-cc.x, -cb.min.y, -cc.z)
  return { clone, box: new T.Box3().setFromObject(clone) }
}

export async function loadUploadedAssets(scene, game, assetManager) {
  if (typeof location === 'undefined' || location.protocol === 'file:') return
  const manifest = await assetManager.loadManifest()
  if (!manifest?.assets?.length) return
  const byId = new Map(manifest.assets.map((a) => [a.id, a]))
  const tier = game?.graphics?.tier || 'Medium'

  // Priority 2: Lightweight Medieval Houses (loaded on all tiers)
  const houseGroup = new T.Group()
  houseGroup.name = 'uploaded_medieval_houses'
  scene.add(houseGroup)
  const uniqueHouseIds = [...new Set(HOUSE_PLACEMENTS.map((p) => p.id))]
  await Promise.allSettled(
    uniqueHouseIds.map(async (id) => {
      const entry = byId.get(id)
      if (!entry) return
      try {
        const gltf = await assetManager.loadGLTF(id, entry.url)
        for (const p of HOUSE_PLACEMENTS.filter((h) => h.id === id)) {
          const { clone } = normalizeModel(gltf.scene, p.span, false)
          const wrap = new T.Group()
          clone.traverse((n) => {
            if (n.isMesh) {
              n.castShadow = true
              n.receiveShadow = true
              if (n.material && scene.environment && 'envMap' in n.material) n.material.envMap = scene.environment
            }
          })
          wrap.add(clone)
          wrap.position.set(p.x, floorAt(p.x, p.z) - 0.12, p.z)
          wrap.rotation.y = p.rotY
          houseGroup.add(wrap)
        }
      } catch (err) {
        console.warn(`House pack ${id} skipped:`, err?.message || err)
      }
    }),
  )

  // Priority 3: High-Poly Soldier Honor Guards (streamed in background on Medium/High/Ultra)
  setTimeout(async () => {
    const champGroup = new T.Group()
    champGroup.name = 'uploaded_soldier_champions'
    scene.add(champGroup)
    for (const p of CHAMPION_PLACEMENTS) {
      const entry = byId.get(p.id)
      if (!entry || !assetManager.tierAllowed(entry, tier)) continue
      try {
        const gltf = await assetManager.loadGLTF(p.id, entry.url)
        const { clone } = normalizeModel(gltf.scene, p.height, true)
        const wrap = new T.Group()
        clone.traverse((n) => {
          if (n.isMesh) {
            n.castShadow = tier === 'Ultra' || tier === 'High'
            n.receiveShadow = true
            if (n.material && scene.environment && 'envMap' in n.material) n.material.envMap = scene.environment
          }
        })
        wrap.add(clone)
        wrap.position.set(p.x, floorAt(p.x, p.z), p.z)
        wrap.rotation.y = p.rotY
        champGroup.add(wrap)
      } catch (err) {
        console.warn(`Soldier pack ${p.id} skipped:`, err?.message || err)
      }
    }
  }, 1500)
}
