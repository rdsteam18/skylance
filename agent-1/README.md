# Iron Rail · Milestone 1 graphics update

Explore Firstia Outpost with a masked kestrel ranger and a rabbit guide. The horse, open rally car, motorcycle and train are prototype rides with simple controls.

## Play the included build

Use Node.js 22 or newer. In the extracted folder run `node play.mjs` and open the local address it prints. All assets are generated locally. The included build needs no npm installation or network connection. Use a local HTTP server because browsers restrict modules loaded from the filesystem.

## Develop and test

Run `npm ci` once, then `npm run dev`. Run `npm test` for simulation and cleanup checks. Run `npm run build` to refresh `dist/`.

The renderer prefers WebGPU and automatically falls back to WebGL2. Append `?backend=webgl` to the local address to test the fallback explicitly. The simulation runs at 60 Hz with a maximum of three steps per frame. Rendering resolution adapts independently to the device.

## Controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Move and steer | WASD | Drag on the left |
| Sprint | Hold Shift | Push the stick past the outer threshold |
| Look and zoom | Drag and scroll | Drag on the right and pinch |
| Jump / attack | Space / left click | Jump / Attack |
| Mount or dismount | F | Context button on the right |
| Ride faster | Shift | Boost with the stick or Go |
| Inspection camera | C, Q down, E up | Camera button, Down and Up |
| Developer tools | [ or backquote | Sliders button |
| Return to spawn | R | Outpost in the drawer |

Run forward toward the horse. Continue through the flags to the car and motorcycle. The train waits on the eastern track behind the houses until first boarding. Use F near the first flatbed to start the loop. The train keeps moving after dismounting. The Train shortcut places you next to the carriage and pauses it for six seconds.

The drawer shows FPS, current draw calls and the highest draw count observed since launch. Toggle collision wireframes or jump to Outpost, Stables, Highway, Train or Boss Arena. Teleporting returns you to foot travel. Rides remain where you left them. Refresh the page to reset their positions. Boss Arena is a destination at this stage.

## Graphics checks

- Attack to launch a burst of sparks. The simulation reuses a fixed pool of 144 particles on desktop or 64 on the mobile tier.
- Board the train and look down from the bridge to see the river ripples. Two render targets alternate as the source and destination of each GPU simulation. The shaders use TSL on both WebGPU and WebGL2.
- Inspect the rock faces beside the river. The terrain and buildings use procedural anisotropically filtered textures. The cliff shader blends three projections according to slope.
- Watch the boots and wheels on uneven ground. Foot placement, wheel suspension and camera obstruction tests query the terrain BVH. The small shadows under the feet and tires are ground-aligned contact decals.
- The startup sequence precompiles scene and simulation pipelines. Buildings use batched geometry on WebGPU and compatible WebGL2 systems. WebGL2 implementations without multi-draw keep premerged meshes. Trees and meadow plants use instancing.

The 60 FPS target depends on hardware, browser and display resolution. The GPU simulation reuses buffers and uniforms. Drivers, the renderer and browser can still compile, allocate or collect memory during play.

## Module boundaries

`src/main.js` connects the modules through a shared event bus and state. The engine owns shader warmup, rendering, scaling, fixed steps and teardown. The terrain emits its surface sampler and railway curve. Rides register interaction targets. Travel owns movement and seat transitions, and publishes the pose consumed by the character and camera. The HUD receives changes from GameState.

The frame order is controls, simulation, camera, scene and HUD. Geometry, material and texture disposal is batched through ResourceTracker. The simulation tests check a full train circuit and clearance from colliders.
