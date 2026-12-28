# 3D Asset Integration Guide (`skylance-iron-rail`)

## Folder Layout
- `source-assets/originals/<slug>/` — Original unmodified uploaded archives/files (never overwritten).
- `assets/buildings/<id>/` — Runtime glTF 2.0 building packs (`scene.gltf`, `scene.bin`, `textures/`, `license.txt`).
- `assets/characters/<id>/` — Runtime glTF 2.0 character / honor-guard packs.
- `assets/manifest.json` — Auto-generated manifest with real SHA-256 content hashes, byte sizes, triangle counts, priority, and `minTier`.

## Commands
- `npm run assets:manifest` — Regenerates `assets/manifest.json` from `assets/`.
- `npm run build` — Copies `assets/` into `dist/assets/` and builds `index.html` & `dist/index.html`.

## Current Integrated Assets
| Asset ID | Category | Triangles | Priority | Min Tier | Runtime Placement |
|---|---|---:|---:|---|---|
| `medieval_house_1` | Building | 5,466 | 2 | Low | Firstia Outpost & West Village outskirts |
| `medieval_house_3` | Building | 2,774 | 2 | Low | Firstia Outpost & West Village outskirts |
| `medieval_house_5` | Building | 2,122 | 2 | Low | Firstia Outpost & West Village outskirts |
| `medieval_soldier` | Honor Guard | 254,061 | 3 | Medium | Castle Gatehouse flank |
| `ancient_soldier_1` | Honor Guard | 258,621 | 3 | Medium | Castle Gatehouse flank |
| `ancient_soldier` | Honor Guard | 321,497 | 3 | Medium | Ashfall Valley Vanguard |
| `fantasy_soldier` | Honor Guard | 161,116 | 3 | Medium | Ashfall Valley Vanguard |

## Notes
- High-poly unrigged soldier meshes (`skins: 0, anims: 0`) are **streamed on demand** on `Medium`/`High`/`Ultra` tiers via `src/assets/AssetManager.js` (with persistent Cache Storage API `skylance-assets-v1`) so low-end mobile devices stay smooth and fast.
- Zero dynamic `THREE.PointLight`s are added by asset loaders to prevent shader recompilation blinking.
- Always preserve `license.txt` inside each asset folder.
