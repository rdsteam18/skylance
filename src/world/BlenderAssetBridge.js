import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

/**
 * Drop-in Blender `.glb` / `.gltf` Asset Loader with instant procedural fallback.
 *
 * BLENDER EXPORT SETTINGS (Recommended):
 *  - Format: glTF Binary (.glb)
 *  - Up Axis: +Y Up | Forward: +Z Forward
 *  - Scale: 1 unit = 1 meter (Apply Scale & Rotation before export: Ctrl+A)
 *  - Materials: Principled BSDF with packed PBR textures
 *  - Animation: Include NLA strips / Actions embedded inside .glb
 *  - Optional files in public/models/: kestrel.glb, pip.glb, horse.glb,
 *    rally_car.glb, sport_bike.glb, locomotive.glb, tombguard_boss.glb
 */
const loader = new GLTFLoader()

export async function loadOptionalGLB(name, proceduralFallback, { maxAnisotropy = 8 } = {}) {
  // Never attempt local fetch() under file:// protocol — return procedural fallback immediately.
  if (typeof location !== 'undefined' && location.protocol === 'file:') {
    return proceduralFallback()
  }

  const url = `./models/${name}.glb`
  try {
    const head = await fetch(url, { method: 'HEAD' })
    if (!head.ok) return proceduralFallback()
    const gltf = await loader.loadAsync(url)
    gltf.scene.traverse((o) => {
      if (!o.isMesh) return
      o.castShadow = o.receiveShadow = true
      const m = o.material
      if (m?.map) m.map.anisotropy = maxAnisotropy
      if (m?.normalMap) m.normalMap.anisotropy = maxAnisotropy
    })
    return { root: gltf.scene, animations: gltf.animations, isGLB: true }
  } catch {
    return proceduralFallback()
  }
}
