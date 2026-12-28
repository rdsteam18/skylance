// scripts/generate-manifest.mjs
// Scans assets/ and generates assets/manifest.json with real SHA-256 content hashes & byte sizes.
import { readdirSync, readFileSync, statSync, writeFileSync, existsSync } from 'node:fs'
import { resolve, join, relative } from 'node:path'
import { createHash } from 'node:crypto'

const root = resolve(import.meta.dirname, '..')
const assetsDir = resolve(root, 'assets')

function walk(dir) {
  const out = []
  if (!existsSync(dir)) return out
  for (const name of readdirSync(dir)) {
    const full = join(dir, name)
    const st = statSync(full)
    if (st.isDirectory()) out.push(...walk(full))
    else out.push(full)
  }
  return out
}

function hashFile(file) {
  return createHash('sha256').update(readFileSync(file)).digest('hex').slice(0, 12)
}

const entries = []
for (const cat of ['buildings', 'characters']) {
  const catDir = join(assetsDir, cat)
  if (!existsSync(catDir)) continue
  for (const id of readdirSync(catDir)) {
    const packDir = join(catDir, id)
    if (!statSync(packDir).isDirectory()) continue
    const gltf = join(packDir, 'scene.gltf')
    if (!existsSync(gltf)) continue
    const files = walk(packDir)
    const totalBytes = files.reduce((s, f) => s + statSync(f).size, 0)
    const g = JSON.parse(readFileSync(gltf, 'utf8'))
    let tris = 0
    for (const m of g.meshes || []) {
      for (const p of m.primitives || []) {
        if (p.indices != null) tris += Math.floor((g.accessors[p.indices]?.count || 0) / 3)
        else if (p.attributes?.POSITION != null) tris += Math.floor((g.accessors[p.attributes.POSITION]?.count || 0) / 3)
      }
    }
    const relUrl = './assets/' + relative(assetsDir, gltf).replaceAll('\\', '/')
    entries.push({
      id,
      type: cat === 'buildings' ? 'building' : 'character_statue',
      priority: cat === 'buildings' ? 2 : 3,
      minTier: cat === 'buildings' ? 'low' : 'medium',
      url: relUrl,
      bytes: totalBytes,
      tris,
      contentHash: hashFile(gltf),
      preload: cat === 'buildings',
      skinned: (g.skins?.length || 0) > 0,
      animations: g.animations?.length || 0,
    })
  }
}

const manifest = {
  version: 1,
  generatedAt: new Date().toISOString(),
  totalBytes: entries.reduce((s, e) => s + e.bytes, 0),
  assets: entries,
}

writeFileSync(resolve(assetsDir, 'manifest.json'), JSON.stringify(manifest, null, 2))
console.log(`Generated assets/manifest.json (${entries.length} packs, ${(manifest.totalBytes / 1048576).toFixed(2)} MB total)`)
