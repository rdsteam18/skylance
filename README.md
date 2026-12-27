# Skylance — Operation Iron Rail

A procedural Three.js action RPG prototype for WebGL 2. Kestrel, a ceramic-masked hunter, travels with Pip, a rabbit scout. The project includes the original editable sources, procedural shaders, local fonts, and a production build. No external models, images, music or sound files are fetched during play.

## Play

Install Node.js 22 or 24. Open a terminal in the project directory and run the following commands.

```sh
npm ci
npm run dev
```

Open the local URL Vite prints. The usual address is [localhost:5173](http://localhost:5173/). Use the printed network URL on a phone on the same trusted Wi-Fi network. Allow WebGL 2 and hardware acceleration. The first input activates browser audio. Start in landscape on phones for the widest view.

On Windows, double-click `Play Skylance.cmd` to start the included production build with Node installed. To serve the packaged production build from a terminal without installing dependencies, run `node serve.mjs` and open [127.0.0.1:4173](http://127.0.0.1:4173/). Use a local HTTP server for ES modules. To rebuild, run `npm run build`. A different address, protocol, or port uses a different browser save.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Walk / sprint | WASD / Shift | Drag the left side slightly / fully |
| Aim / zoom | Drag the mouse / scroll | Drag the right side / pinch |
| Attack / parry | Left click / Q or right click | Crossed swords / shield |
| Dodge / jump | R / Space | Bolt / up arrow |
| Interact, mount, board or dismount | F | Interaction icon or prompt |
| Ride or drive | W accelerates, S reverses, A and D steer, Space brakes or drifts | Steering, reverse, gas and brake |
| Tactical map | M | Tap the minimap |
| Change loadout / emotes | I / B | Bag, then choose a preset or open the emote wheel |
| Drone / photo | C / P | Drone / camera |
| Free camera | WASD, E or Space up, Q or Ctrl down, Shift faster, Z/X roll | Stick, orbit, up and down |
| Hide / restore photo HUD | H | Hide HUD / tap scene |
| Settings and continue | Escape | Gear icon |
| Developer drawer | Left bracket or backtick | Settings → Developer tools |

## Main route

1. Sprint north from Firstia toward the gold diamond. Attack crates or break them at speed. Use F within a few metres of the saddled horse.
2. Ride north through the plains to the highway garage. Dismount, stand by the rally car or motorcycle, and use F again.
3. Chase the train north along the road. Use F to leap aboard at the crossing. The train slows for a missed connection. Move forward across the roofs to the engine. Exit with F at the ruins.
4. Enter the circular arena on foot. Close the distance and attack in chains. Parry during the final warning or dodge the slash. A full stagger gauge gives a brief damage bonus. Claim the Vorpal Core and continue exploring.

Click or tap the map to add a cyan waypoint, drag to pan and scroll to zoom. The gold route follows the mission. Hover a flag or select it to identify a side activity. Toggle legend rows to filter. Races start with F at the matching marker while mounted. For demolition, break all six marked targets. Defeat the roaming ronin to gain a Vorpal Soul. In drone mode, fly above 18 metres within 23 metres of the bridge lookout to scan it.

Saving runs on checkpoints, periodically during play, and when leaving the page. Reloading resumes the last save. Continue closes the pause menu. Reset progress requires a second click within three seconds. The game can still run when storage is blocked, but progress will be session-only.

## Graphics and diagnostics

Auto selects a starting tier from touch support, GPU type and processor concurrency. It can reduce quality and resolution under sustained load. Mobile-Balanced uses direct ACES rendering, smaller shadows and fewer plants. High uses an HDR composite pass. Ultra adds more rays, wet screen-space reflections, and a mirrored water pass close to the coast. A floating-point render target is needed for High and Ultra. Check FPS and rendering calls with the developer drawer. Its teleport buttons reposition the player and clear the current mount. Story progress stays at the current checkpoint.

Use `?fallback` on the game URL to exercise the JavaScript alternatives for Jolt, Recast and mesh optimization. All three optional libraries ship locally through npm. Dropping the query restores automatic initialization.

## Architecture and scope

- `src/core` contains the fixed-step gameplay, input and camera, Web Audio synthesis, persistence and optional library bridges.
- `src/world` builds terrain, villages, the rail spline, activity sites and destructible cave access.
- `src/entities` builds hierarchical animated models, vehicles, traffic, combat effects and destructibles.
- `src/shaders` contains the procedural texture generator, atmospheric lighting, water and post effects.
- `src/ui` contains the responsive HUD, map renderer, touch controls and settings.
- `src/stability` contains the event-driven mount state, fixed loop, disposal and inspection helpers.
- `src/main.js` coordinates startup, quality, culling and drawing.

This is a compact playable vertical slice. Travel distances are compressed. Completion time depends on exploration and optional challenges. Jolt supplies terrain ray hits and rigid-body debris. The chassis uses custom spring, damping, braking and traction equations. Fractures use discrete chunks with box collision proxies. Recast generates paths in Firstia. Outside town, Pip uses local steering and cars use road lanes with proximity avoidance. Animation uses a JavaScript pose blend and analytic two-bone solves. Particle emitters are native Three.js. No ozz or Effekseer binary is required. Cloud layers, thickness, ray effects, reflections, interiors and motion blur are approximations. The prototype does not implement a general ragdoll, a full voxel editing system or a WebGPU renderer. Smooth 60 FPS is a target that depends on device, driver and scene.

## Checks

```sh
node tests/physics.mjs
npm test
npm run build
```

The browser suite starts its own local Vite server and uses Playwright with Chrome. It advances the simulation at fixed time intervals. It exercises movement, mounts, the chase, train traversal, an arena encounter, side objectives, save restoration, map interaction, the Ultra pipeline, and emulated touch controls with the optional modules disabled. It uses a developer teleport for the arena and moves to ring positions to test trial progression. Screenshots are written to `.artifacts`. These checks do not benchmark a physical phone or guarantee a frame rate. The test interface is excluded from production builds.
