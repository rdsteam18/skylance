/**
 * MountsAndAnimalsPolish.js
 * AAA-grade procedural mounts & frontier wildlife beside the Showroom (x: -10..-20, z: -56..-66).
 *
 * Exports:
 *   buildMountsAndAnimals(scene, { groundY = (x, z) => 0 } = {})
 *     -> { root, update(dt, time), dispose() }
 *
 * Constraints:
 *   - ZERO external asset URLs (100% procedural geometry + Canvas2D PBR textures)
 *   - ZERO THREE.PointLights (emissive materials only)
 *   - ZERO per-frame allocations inside update()
 */
import * as THREE from 'three';

// ---------------------------------------------------------------------------
// Deterministic pseudo-random helper (no Math.random jitter on reload)
// ---------------------------------------------------------------------------
function mulberry32(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ---------------------------------------------------------------------------
// Resource tracker for clean dispose()
// ---------------------------------------------------------------------------
function createTracker() {
  const geometries = [];
  const materials = [];
  const textures = [];

  return {
    geo(g) {
      geometries.push(g);
      return g;
    },
    mat(m) {
      materials.push(m);
      return m;
    },
    tex(t) {
      textures.push(t);
      return t;
    },
    dispose() {
      for (let i = 0; i < geometries.length; i++) geometries[i].dispose();
      for (let i = 0; i < materials.length; i++) materials[i].dispose();
      for (let i = 0; i < textures.length; i++) textures[i].dispose();
      geometries.length = 0;
      materials.length = 0;
      textures.length = 0;
    },
  };
}

// ---------------------------------------------------------------------------
// Procedural Canvas2D texture generators (zero external URLs)
// ---------------------------------------------------------------------------
function makeCanvas(size) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  return canvas;
}

function createCrimsonFlakePaint(track) {
  const size = 256;
  const rng = mulberry32(0xca51f0);

  // Albedo: deep candy crimson with subtle metallic flake sparkle
  const colCanvas = makeCanvas(size);
  const ctx = colCanvas.getContext('2d');
  const grad = ctx.createLinearGradient(0, 0, size, size);
  grad.addColorStop(0, '#8d0b1a');
  grad.addColorStop(0.5, '#b80f24');
  grad.addColorStop(1, '#750815');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 6500; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const s = 0.7 + rng() * 1.4;
    const bright = rng();
    if (bright > 0.88) {
      ctx.fillStyle = `rgba(255, 115, 115, ${0.28 + rng() * 0.32})`;
    } else if (bright > 0.52) {
      ctx.fillStyle = `rgba(220, 28, 48, ${0.22 + rng() * 0.22})`;
    } else {
      ctx.fillStyle = `rgba(82, 4, 14, ${0.2 + rng() * 0.25})`;
    }
    ctx.fillRect(x, y, s, s);
  }

  // Subtle racing micro-stripe sheen
  ctx.fillStyle = 'rgba(255, 220, 220, 0.04)';
  for (let i = 0; i < 6; i++) {
    ctx.fillRect(0, i * 42 + 12, size, 2);
  }

  const map = new THREE.CanvasTexture(colCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 2);
  map.colorSpace = THREE.SRGBColorSpace;
  track.tex(map);

  // Roughness micro-variation map for metallic flake break-up
  const rCanvas = makeCanvas(size);
  const rctx = rCanvas.getContext('2d');
  rctx.fillStyle = '#363636';
  rctx.fillRect(0, 0, size, size);
  for (let i = 0; i < 5000; i++) {
    const v = 32 + Math.floor(rng() * 68);
    rctx.fillStyle = `rgb(${v},${v},${v})`;
    rctx.fillRect(rng() * size, rng() * size, 1.5, 1.5);
  }
  const roughnessMap = new THREE.CanvasTexture(rCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 2);
  track.tex(roughnessMap);

  return { map, roughnessMap };
}

function createCarbonWeaveTexture(track) {
  const size = 128;
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#14161a';
  ctx.fillRect(0, 0, size, size);

  const cell = 8;
  for (let y = 0; y < size; y += cell) {
    for (let x = 0; x < size; x += cell) {
      const alt = ((x / cell) + (y / cell)) & 1;
      ctx.fillStyle = alt ? '#232830' : '#101216';
      ctx.fillRect(x, y, cell - 1, cell - 1);
      ctx.fillStyle = alt ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.22)';
      ctx.fillRect(x, y + (alt ? 0 : cell * 0.5), cell - 1, 2);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(5, 5);
  tex.colorSpace = THREE.SRGBColorSpace;
  track.tex(tex);
  return tex;
}

function createCoatTexture(track, { baseHex, shadeHex, lightHex, dappleCount = 260, seed = 101, spotCount = 0 }) {
  const size = 256;
  const rng = mulberry32(seed);
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  // Subtle dappled muscle variation
  for (let i = 0; i < dappleCount; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 6 + rng() * 18;
    const g = ctx.createRadialGradient(x, y, 0, x, y, r);
    const col = rng() > 0.45 ? lightHex : shadeHex;
    g.addColorStop(0, col);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fine directional hair strokes
  ctx.lineWidth = 1;
  for (let i = 0; i < 1800; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 4 + rng() * 9;
    ctx.strokeStyle = rng() > 0.5 ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.08)';
    ctx.beginPath();
    ctx.moveTo(x, y);
    ctx.lineTo(x + len, y + (rng() - 0.5) * 2.2);
    ctx.stroke();
  }

  // Optional fawn/deer spots
  for (let i = 0; i < spotCount; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const rx = 2 + rng() * 3.5;
    const ry = 1.5 + rng() * 2.8;
    ctx.fillStyle = 'rgba(242, 224, 192, 0.36)';
    ctx.beginPath();
    ctx.ellipse(x, y, rx, ry, rng() * Math.PI, 0, Math.PI * 2);
    ctx.fill();
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  track.tex(tex);
  return tex;
}

function createLeatherTexture(track) {
  const size = 128;
  const rng = mulberry32(0x7e4a12);
  const canvas = makeCanvas(size);
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#4e2c18';
  ctx.fillRect(0, 0, size, size);

  for (let i = 0; i < 900; i++) {
    const x = rng() * size;
    const y = rng() * size;
    const r = 1 + rng() * 2.5;
    ctx.fillStyle = rng() > 0.5 ? 'rgba(110,64,36,0.22)' : 'rgba(32,16,8,0.22)';
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(2, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  track.tex(tex);
  return tex;
}

// ---------------------------------------------------------------------------
// Utility to enable shadow casting/receiving consistently
// ---------------------------------------------------------------------------
function addMesh(parent, geo, mat, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, cast = true, recv = true } = {}) {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  m.scale.set(sx, sy, sz);
  m.castShadow = cast;
  m.receiveShadow = recv;
  parent.add(m);
  return m;
}

// ---------------------------------------------------------------------------
// 1. AAA SPORT BIKE
// ---------------------------------------------------------------------------
function buildSportBike(track, shared) {
  const bike = new THREE.Group();
  bike.name = 'AAASportBike';

  // Subtle lean on kickstand so silhouette reads dynamic
  const leanGroup = new THREE.Group();
  leanGroup.rotation.z = 0.068;
  bike.add(leanGroup);

  const paintData = createCrimsonFlakePaint(track);
  const paintMat = track.mat(new THREE.MeshPhysicalMaterial({
    map: paintData.map,
    roughnessMap: paintData.roughnessMap,
    color: 0xffffff,
    metalness: 0.72,
    roughness: 0.22,
    clearcoat: 1.0,
    clearcoatRoughness: 0.06,
    reflectivity: 1.0,
    sheen: 0.2,
    sheenColor: new THREE.Color(0xff4455),
  }));

  const carbonTex = createCarbonWeaveTexture(track);
  const carbonMat = track.mat(new THREE.MeshPhysicalMaterial({
    map: carbonTex,
    color: 0xffffff,
    metalness: 0.25,
    roughness: 0.34,
    clearcoat: 0.65,
    clearcoatRoughness: 0.16,
  }));

  const rubberMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x16181c,
    roughness: 0.88,
    metalness: 0.05,
  }));

  const alloyDarkMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x1f232b,
    roughness: 0.28,
    metalness: 0.86,
  }));

  const chromeMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xd9e0e8,
    roughness: 0.12,
    metalness: 0.98,
  }));

  const titaniumMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xb7b2aa,
    roughness: 0.22,
    metalness: 0.92,
  }));

  const heatBlueMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x4b6fb8,
    roughness: 0.2,
    metalness: 0.94,
  }));

  const goldForkMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xd4a438,
    roughness: 0.2,
    metalness: 0.92,
  }));

  const rotorMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xaab2bd,
    roughness: 0.32,
    metalness: 0.88,
  }));

  const caliperMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x202328,
    roughness: 0.3,
    metalness: 0.85,
  }));

  const glassMat = track.mat(new THREE.MeshPhysicalMaterial({
    color: 0x101822,
    roughness: 0.04,
    metalness: 0.1,
    transmission: 0.72,
    transparent: true,
    opacity: 0.85,
    ior: 1.5,
  }));

  const tailLedMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xff1122,
    emissive: new THREE.Color(0xff1420),
    emissiveIntensity: 3.1,
    roughness: 0.15,
    metalness: 0.1,
  }));

  const headlightMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xf4f8ff,
    emissive: new THREE.Color(0xdcebff),
    emissiveIntensity: 2.2,
    roughness: 0.08,
    metalness: 0.1,
  }));

  const seatMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x19191d,
    roughness: 0.9,
    metalness: 0.04,
  }));

  const redTrimMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xd91428,
    roughness: 0.25,
    metalness: 0.5,
  }));

  // --- Wheel builder (wide slick tire + multi-spoke alloy rim + brake discs) ---
  function buildWheel({ radius, tube, zPos, dualDisc }) {
    const wg = new THREE.Group();
    wg.position.set(0, radius + tube * 0.82, zPos);

    // Wide slick tire
    const tireGeo = track.geo(new THREE.TorusGeometry(radius, tube, 20, 48));
    tireGeo.rotateY(Math.PI / 2);
    const tire = addMesh(wg, tireGeo, rubberMat);
    tire.scale.set(1.38, 1, 1);

    // Outer lip rim
    const rimGeo = track.geo(new THREE.TorusGeometry(radius - tube * 0.62, tube * 0.28, 12, 36));
    rimGeo.rotateY(Math.PI / 2);
    addMesh(wg, rimGeo, alloyDarkMat);

    // Red pinstripe ring
    const pinGeo = track.geo(new THREE.TorusGeometry(radius - tube * 0.52, 0.006, 8, 40));
    pinGeo.rotateY(Math.PI / 2);
    addMesh(wg, pinGeo, redTrimMat, { x: 0.068, cast: false });
    addMesh(wg, pinGeo, redTrimMat, { x: -0.068, cast: false });

    // Hub
    const hubGeo = track.geo(new THREE.CylinderGeometry(0.068, 0.068, 0.17, 20));
    hubGeo.rotateZ(Math.PI / 2);
    addMesh(wg, hubGeo, alloyDarkMat);

    // 5 Y-split spokes (10 slender bars)
    const spokeLen = radius - tube * 0.72;
    const spokeGeo = track.geo(new THREE.BoxGeometry(0.018, spokeLen, 0.022));
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2;
      for (const sgn of [-1, 1]) {
        const sp = addMesh(wg, spokeGeo, alloyDarkMat);
        const sa = a + sgn * 0.13;
        sp.position.set(0, Math.cos(sa) * spokeLen * 0.5, Math.sin(sa) * spokeLen * 0.5);
        sp.rotation.x = sa;
      }
    }

    // Brake disc(s)
    const discRadius = dualDisc ? 0.165 : 0.125;
    const discGeo = track.geo(new THREE.RingGeometry(discRadius * 0.58, discRadius, 32));
    discGeo.rotateY(Math.PI / 2);
    const discOuterGeo = track.geo(new THREE.TorusGeometry(discRadius, 0.006, 6, 32));
    discOuterGeo.rotateY(Math.PI / 2);
    const calGeo = track.geo(new THREE.BoxGeometry(0.044, 0.065, 0.088));

    const sides = dualDisc ? [-0.072, 0.072] : [0.088];
    for (const sx of sides) {
      const d = new THREE.Mesh(discGeo, rotorMat);
      d.position.x = sx;
      d.castShadow = false;
      d.receiveShadow = true;
      d.material = rotorMat;
      wg.add(d);

      // Back face of disc so it is visible from both sides
      const dBack = new THREE.Mesh(discGeo, rotorMat);
      dBack.position.x = sx;
      dBack.rotation.y = Math.PI;
      wg.add(dBack);

      addMesh(wg, discOuterGeo, rotorMat, { x: sx, cast: false });

      // Slotted inner carrier buttons
      const btnGeo = track.geo(new THREE.CylinderGeometry(0.008, 0.008, 0.012, 8));
      btnGeo.rotateZ(Math.PI / 2);
      for (let b = 0; b < 8; b++) {
        const ba = (b / 8) * Math.PI * 2;
        addMesh(wg, btnGeo, goldForkMat, {
          x: sx,
          y: Math.cos(ba) * discRadius * 0.62,
          z: Math.sin(ba) * discRadius * 0.62,
          cast: false,
        });
      }

      // Brake caliper
      addMesh(wg, calGeo, caliperMat, {
        x: sx + (sx > 0 ? 0.01 : -0.01),
        y: discRadius * 0.48,
        z: dualDisc ? -discRadius * 0.72 : discRadius * 0.68,
        rx: dualDisc ? -0.55 : 0.45,
      });
    }

    // Center axle bolt
    const axleGeo = track.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.24, 12));
    axleGeo.rotateZ(Math.PI / 2);
    addMesh(wg, axleGeo, chromeMat);

    return wg;
  }

  // Front & Rear wheels (+Z is forward)
  const frontWheel = buildWheel({ radius: 0.245, tube: 0.068, zPos: 0.74, dualDisc: true });
  const rearWheel = buildWheel({ radius: 0.245, tube: 0.088, zPos: -0.72, dualDisc: false });
  leanGroup.add(frontWheel, rearWheel);

  // Adjust vertical offset so bottom of tires sit at y = 0 when leaning
  leanGroup.position.y = 0.01;

  // --- Front upside-down forks & steering triple tree ---
  const forkGroup = new THREE.Group();
  forkGroup.position.set(0, 0.30, 0.74);
  forkGroup.rotation.x = -0.41; // Sport bike rake ~23.5 deg
  leanGroup.add(forkGroup);

  const upperTubeGeo = track.geo(new THREE.CylinderGeometry(0.029, 0.026, 0.42, 16));
  const lowerStanchionGeo = track.geo(new THREE.CylinderGeometry(0.021, 0.021, 0.28, 16));
  const forkFootGeo = track.geo(new THREE.BoxGeometry(0.048, 0.068, 0.072));
  for (const sgn of [-1, 1]) {
    const fx = sgn * 0.115;
    addMesh(forkGroup, upperTubeGeo, goldForkMat, { x: fx, y: 0.38 });
    addMesh(forkGroup, lowerStanchionGeo, chromeMat, { x: fx, y: 0.12 });
    addMesh(forkGroup, forkFootGeo, alloyDarkMat, { x: fx, y: -0.01 });
  }

  // Upper & lower triple clamps
  const clampGeo = track.geo(new THREE.BoxGeometry(0.28, 0.028, 0.095));
  addMesh(forkGroup, clampGeo, alloyDarkMat, { y: 0.56 });
  addMesh(forkGroup, clampGeo, alloyDarkMat, { y: 0.36 });

  // Clip-on handlebars + grips + levers
  const barGeo = track.geo(new THREE.CylinderGeometry(0.012, 0.012, 0.19, 10));
  const gripGeo = track.geo(new THREE.CylinderGeometry(0.017, 0.017, 0.11, 10));
  const leverGeo = track.geo(new THREE.BoxGeometry(0.11, 0.008, 0.014));
  for (const sgn of [-1, 1]) {
    const clip = new THREE.Group();
    clip.position.set(sgn * 0.115, 0.57, -0.03);
    clip.rotation.set(0.12, sgn * -0.28, sgn * -0.18);
    forkGroup.add(clip);
    addMesh(clip, barGeo, alloyDarkMat, { x: sgn * 0.09, rz: Math.PI / 2 });
    addMesh(clip, gripGeo, rubberMat, { x: sgn * 0.16, rz: Math.PI / 2 });
    addMesh(clip, leverGeo, chromeMat, { x: sgn * 0.14, z: 0.045, ry: sgn * 0.18 });
  }

  // Front carbon fender hugger
  const fenderGeo = track.geo(new THREE.TorusGeometry(0.295, 0.048, 10, 20, Math.PI * 0.52));
  fenderGeo.rotateY(Math.PI / 2);
  addMesh(leanGroup, fenderGeo, carbonMat, { y: 0.30, z: 0.74, rx: -1.15, sx: 1.55 });

  // --- Sculpted aerodynamic chassis & fairing ---
  // Main twin-spar aluminum/dark frame
  const sparGeo = track.geo(new THREE.BoxGeometry(0.048, 0.14, 0.72));
  for (const sgn of [-1, 1]) {
    addMesh(leanGroup, sparGeo, alloyDarkMat, { x: sgn * 0.145, y: 0.62, z: 0.08, rx: 0.28 });
  }

  // Dark mechanical engine block core
  const engineGeo = track.geo(new THREE.BoxGeometry(0.28, 0.32, 0.44));
  addMesh(leanGroup, engineGeo, alloyDarkMat, { y: 0.44, z: 0.12 });
  const clutchGeo = track.geo(new THREE.CylinderGeometry(0.095, 0.095, 0.04, 18));
  clutchGeo.rotateZ(Math.PI / 2);
  addMesh(leanGroup, clutchGeo, titaniumMat, { x: 0.155, y: 0.39, z: 0.06 });

  // Sculpted fuel tank (extruded smooth profile)
  const tankShape = new THREE.Shape();
  tankShape.moveTo(-0.32, 0.0);
  tankShape.quadraticCurveTo(-0.24, 0.16, -0.02, 0.24);
  tankShape.quadraticCurveTo(0.22, 0.28, 0.34, 0.12);
  tankShape.lineTo(0.28, -0.02);
  tankShape.lineTo(-0.32, 0.0);
  const tankGeo = track.geo(new THREE.ExtrudeGeometry(tankShape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.065,
    bevelSize: 0.048,
    bevelSegments: 5,
    curveSegments: 16,
  }));
  tankGeo.center();
  tankGeo.rotateY(Math.PI / 2);
  addMesh(leanGroup, tankGeo, paintMat, { y: 0.80, z: 0.16, rx: -0.06 });

  // Side aerodynamic fairings (swept sculpted wings)
  const sideFairingShape = new THREE.Shape();
  sideFairingShape.moveTo(-0.28, -0.20);
  sideFairingShape.lineTo(0.32, -0.18);
  sideFairingShape.quadraticCurveTo(0.46, 0.05, 0.38, 0.24);
  sideFairingShape.lineTo(-0.14, 0.16);
  sideFairingShape.quadraticCurveTo(-0.32, 0.0, -0.28, -0.20);
  const sideFairingGeo = track.geo(new THREE.ExtrudeGeometry(sideFairingShape, {
    depth: 0.028,
    bevelEnabled: true,
    bevelThickness: 0.022,
    bevelSize: 0.018,
    bevelSegments: 3,
    curveSegments: 12,
  }));
  sideFairingGeo.center();
  sideFairingGeo.rotateY(Math.PI / 2);
  for (const sgn of [-1, 1]) {
    addMesh(leanGroup, sideFairingGeo, paintMat, {
      x: sgn * 0.185,
      y: 0.56,
      z: 0.34,
      ry: sgn * 0.12,
      rz: sgn * -0.05,
    });
    // Carbon gill vent trim
    const ventGeo = track.geo(new THREE.BoxGeometry(0.022, 0.12, 0.24));
    addMesh(leanGroup, ventGeo, carbonMat, {
      x: sgn * 0.205,
      y: 0.54,
      z: 0.30,
      rx: 0.26,
      ry: sgn * 0.12,
    });
    // Aero winglet
    const wingGeo = track.geo(new THREE.BoxGeometry(0.095, 0.014, 0.085));
    addMesh(leanGroup, wingGeo, carbonMat, {
      x: sgn * 0.23,
      y: 0.65,
      z: 0.58,
      rx: -0.22,
      rz: sgn * -0.18,
    });
  }

  // Belly pan (carbon)
  const bellyGeo = track.geo(new THREE.BoxGeometry(0.28, 0.085, 0.62));
  addMesh(leanGroup, bellyGeo, carbonMat, { y: 0.26, z: 0.16, rx: -0.08 });

  // Sculpted front nose cowl
  const noseShape = new THREE.Shape();
  noseShape.moveTo(-0.22, -0.06);
  noseShape.quadraticCurveTo(0.05, -0.12, 0.28, -0.02);
  noseShape.quadraticCurveTo(0.16, 0.18, -0.16, 0.20);
  noseShape.lineTo(-0.22, -0.06);
  const noseGeo = track.geo(new THREE.ExtrudeGeometry(noseShape, {
    depth: 0.26,
    bevelEnabled: true,
    bevelThickness: 0.045,
    bevelSize: 0.032,
    bevelSegments: 4,
    curveSegments: 12,
  }));
  noseGeo.center();
  noseGeo.rotateY(Math.PI / 2);
  addMesh(leanGroup, noseGeo, paintMat, { y: 0.77, z: 0.63, rx: 0.12 });

  // Tinted bubble windscreen
  const screenGeo = track.geo(new THREE.SphereGeometry(0.19, 18, 12, 0, Math.PI, 0, Math.PI * 0.55));
  addMesh(leanGroup, screenGeo, glassMat, { y: 0.87, z: 0.54, rx: -0.78, sx: 0.86, sy: 0.9, sz: 1.45, cast: false });

  // Dual recessed LED headlights
  const hlGeo = track.geo(new THREE.BoxGeometry(0.085, 0.028, 0.035));
  for (const sgn of [-1, 1]) {
    addMesh(leanGroup, hlGeo, headlightMat, {
      x: sgn * 0.082,
      y: 0.745,
      z: 0.81,
      ry: sgn * 0.22,
      rz: sgn * 0.14,
      cast: false,
    });
  }

  // Stepped rider seat
  const seatGeo = track.geo(new THREE.BoxGeometry(0.24, 0.065, 0.34));
  addMesh(leanGroup, seatGeo, seatMat, { y: 0.74, z: -0.22, rx: -0.1 });

  // Aggressive upswept tail cowl
  const tailShape = new THREE.Shape();
  tailShape.moveTo(-0.34, 0.06);
  tailShape.lineTo(0.28, -0.06);
  tailShape.quadraticCurveTo(0.32, 0.08, 0.14, 0.14);
  tailShape.lineTo(-0.32, 0.16);
  tailShape.lineTo(-0.34, 0.06);
  const tailGeo = track.geo(new THREE.ExtrudeGeometry(tailShape, {
    depth: 0.18,
    bevelEnabled: true,
    bevelThickness: 0.035,
    bevelSize: 0.026,
    bevelSegments: 4,
    curveSegments: 10,
  }));
  tailGeo.center();
  tailGeo.rotateY(Math.PI / 2);
  addMesh(leanGroup, tailGeo, paintMat, { y: 0.87, z: -0.60, rx: 0.24 });

  // Recessed glowing red LED taillight cavity + glowing strip
  const cavityGeo = track.geo(new THREE.BoxGeometry(0.18, 0.048, 0.055));
  addMesh(leanGroup, cavityGeo, carbonMat, { y: 0.90, z: -0.92, rx: 0.22 });
  const tailStripGeo = track.geo(new THREE.BoxGeometry(0.155, 0.022, 0.026));
  const tailLightMesh = addMesh(leanGroup, tailStripGeo, tailLedMat, { y: 0.90, z: -0.942, rx: 0.22, cast: false });

  // --- Rear swingarm & monoshock ---
  const armGeo = track.geo(new THREE.BoxGeometry(0.038, 0.072, 0.56));
  for (const sgn of [-1, 1]) {
    addMesh(leanGroup, armGeo, alloyDarkMat, { x: sgn * 0.138, y: 0.32, z: -0.44, rx: -0.08 });
  }
  // Red rear shock spring
  const shockGeo = track.geo(new THREE.CylinderGeometry(0.028, 0.028, 0.22, 12));
  addMesh(leanGroup, shockGeo, redTrimMat, { y: 0.49, z: -0.26, rx: 0.48 });

  // --- Twin metallic exhausts (swept dual side-rear titanium cannons) ---
  const pipeCurvePts = [
    new THREE.Vector3(0.14, 0.30, 0.18),
    new THREE.Vector3(0.19, 0.24, -0.18),
    new THREE.Vector3(0.195, 0.38, -0.52),
  ];
  const canisterGeo = track.geo(new THREE.CylinderGeometry(0.044, 0.038, 0.36, 18));
  const tipGeo = track.geo(new THREE.CylinderGeometry(0.036, 0.044, 0.06, 18));
  const boreGeo = track.geo(new THREE.CylinderGeometry(0.028, 0.028, 0.04, 14));
  const blueCollarGeo = track.geo(new THREE.CylinderGeometry(0.040, 0.038, 0.055, 16));
  for (const sgn of [-1, 1]) {
    const curve = new THREE.CatmullRomCurve3(
      pipeCurvePts.map((p) => new THREE.Vector3(p.x * sgn, p.y, p.z))
    );
    const tubeGeo = track.geo(new THREE.TubeGeometry(curve, 16, 0.022, 10, false));
    addMesh(leanGroup, tubeGeo, heatBlueMat);

    const ex = new THREE.Group();
    ex.position.set(sgn * 0.20, 0.48, -0.66);
    ex.rotation.x = Math.PI / 2 - 0.36;
    ex.rotation.z = sgn * -0.08;
    leanGroup.add(ex);

    addMesh(ex, canisterGeo, titaniumMat);
    addMesh(ex, blueCollarGeo, heatBlueMat, { y: 0.16 });
    addMesh(ex, tipGeo, carbonMat, { y: -0.20 });
    addMesh(ex, boreGeo, alloyDarkMat, { y: -0.215 });
  }

  // Kickstand grounded to y = 0 on lean side
  const standGeo = track.geo(new THREE.CylinderGeometry(0.011, 0.009, 0.34, 8));
  addMesh(leanGroup, standGeo, alloyDarkMat, { x: -0.17, y: 0.15, z: -0.04, rz: 0.44, rx: 0.16 });

  return {
    group: bike,
    tailLedMat,
    tailLightMesh,
    leanGroup,
  };
}

// ---------------------------------------------------------------------------
// 2. ROYAL WARHORSE
// ---------------------------------------------------------------------------
function buildRoyalWarhorse(track) {
  const horse = new THREE.Group();
  horse.name = 'RoyalWarhorse';

  const coatTex = createCoatTexture(track, {
    baseHex: '#4b2817',
    shadeHex: 'rgba(34,14,6,0.28)',
    lightHex: 'rgba(132,76,40,0.22)',
    dappleCount: 320,
    seed: 0x918273,
  });
  const coatMat = track.mat(new THREE.MeshStandardMaterial({
    map: coatTex,
    color: 0xffffff,
    roughness: 0.62,
    metalness: 0.06,
  }));

  const darkHairMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x161210,
    roughness: 0.86,
    metalness: 0.02,
  }));

  const hoofMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x1c1a18,
    roughness: 0.42,
    metalness: 0.1,
  }));

  const leatherTex = createLeatherTexture(track);
  const leatherMat = track.mat(new THREE.MeshStandardMaterial({
    map: leatherTex,
    color: 0xffffff,
    roughness: 0.56,
    metalness: 0.08,
  }));

  const brassMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xd9ad4a,
    roughness: 0.24,
    metalness: 0.92,
  }));

  const blanketMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x6e1422,
    roughness: 0.82,
    metalness: 0.05,
  }));

  const eyeMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x090808,
    roughness: 0.08,
    metalness: 0.25,
  }));

  // Torso group (moves slightly for breathing)
  const torso = new THREE.Group();
  torso.position.set(0, 1.24, 0);
  horse.add(torso);

  // Muscular barreled ribcage
  const barrelGeo = track.geo(new THREE.CapsuleGeometry(0.32, 0.72, 12, 20));
  barrelGeo.rotateX(Math.PI / 2);
  addMesh(torso, barrelGeo, coatMat, { sx: 0.94, sy: 1.04, sz: 1.08 });

  // Broad muscular chest
  const chestGeo = track.geo(new THREE.SphereGeometry(0.34, 20, 16));
  addMesh(torso, chestGeo, coatMat, { y: 0.06, z: 0.46, sx: 0.92, sy: 1.02, sz: 0.95 });

  // Powerful hindquarters (croup)
  const croupGeo = track.geo(new THREE.SphereGeometry(0.35, 20, 16));
  addMesh(torso, croupGeo, coatMat, { y: 0.04, z: -0.48, sx: 0.96, sy: 0.98, sz: 1.05 });

  // Withers ridge
  const withersGeo = track.geo(new THREE.SphereGeometry(0.22, 16, 12));
  addMesh(torso, withersGeo, coatMat, { y: 0.28, z: 0.34, sx: 0.78, sy: 0.9, sz: 1.2 });

  // --- Arched Neck & Sculpted Head ---
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.16, 0.56);
  torso.add(neckPivot);

  const neckGeo = track.geo(new THREE.CylinderGeometry(0.145, 0.27, 0.78, 16));
  addMesh(neckPivot, neckGeo, coatMat, { y: 0.32, z: 0.19, rx: 0.54, sx: 0.82, sz: 1.15 });

  // Muscular crest arch
  const crestGeo = track.geo(new THREE.SphereGeometry(0.18, 14, 12));
  addMesh(neckPivot, crestGeo, coatMat, { y: 0.46, z: 0.12, sx: 0.62, sy: 1.35, sz: 0.95, rx: 0.52 });

  // Flowing sculpted mane (layered dark tufts)
  const maneGeo = track.geo(new THREE.BoxGeometry(0.055, 0.14, 0.18));
  for (let i = 0; i < 8; i++) {
    const t = i / 7;
    addMesh(neckPivot, maneGeo, darkHairMat, {
      x: (i % 2 === 0 ? 0.025 : -0.015),
      y: 0.26 + t * 0.44,
      z: -0.04 + t * 0.28,
      rx: -0.4 + t * 0.2,
      rz: (i % 2 === 0 ? 0.22 : -0.18),
      sx: 0.85,
      sy: 0.9 + Math.sin(t * Math.PI) * 0.35,
    });
  }

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.64, 0.42);
  neckPivot.add(headPivot);

  // Cranium / jaw
  const skullGeo = track.geo(new THREE.SphereGeometry(0.155, 16, 14));
  addMesh(headPivot, skullGeo, coatMat, { y: 0.02, z: 0.06, sx: 0.82, sy: 0.95, sz: 1.15 });

  // Tapered muzzle
  const muzzleGeo = track.geo(new THREE.CylinderGeometry(0.072, 0.115, 0.34, 14));
  muzzleGeo.rotateX(Math.PI / 2);
  addMesh(headPivot, muzzleGeo, coatMat, { y: -0.08, z: 0.25, rx: 0.42 });

  // Dark nostrils nose cap
  const noseCapGeo = track.geo(new THREE.SphereGeometry(0.078, 12, 10));
  addMesh(headPivot, noseCapGeo, hoofMat, { y: -0.15, z: 0.39, sx: 0.95, sy: 0.78, sz: 0.9 });

  // Glossy eyes
  const eyeGeo = track.geo(new THREE.SphereGeometry(0.024, 10, 10));
  for (const sgn of [-1, 1]) {
    addMesh(headPivot, eyeGeo, eyeMat, { x: sgn * 0.105, y: 0.05, z: 0.11, cast: false });
  }

  // Alert ears
  const earGeo = track.geo(new THREE.ConeGeometry(0.036, 0.13, 10));
  const ears = [];
  for (const sgn of [-1, 1]) {
    const ear = addMesh(headPivot, earGeo, coatMat, {
      x: sgn * 0.072,
      y: 0.19,
      z: -0.01,
      rx: -0.16,
      rz: sgn * -0.18,
    });
    ears.push(ear);
  }

  // Forelock tuft
  const forelockGeo = track.geo(new THREE.ConeGeometry(0.055, 0.20, 8));
  addMesh(headPivot, forelockGeo, darkHairMat, { y: 0.08, z: 0.14, rx: 2.35 });

  // Leather bridle + brass buckles + noseband + browband
  const browGeo = track.geo(new THREE.BoxGeometry(0.24, 0.022, 0.026));
  addMesh(headPivot, browGeo, leatherMat, { y: 0.095, z: 0.08 });
  const noseBandGeo = track.geo(new THREE.TorusGeometry(0.098, 0.014, 8, 18));
  addMesh(headPivot, noseBandGeo, leatherMat, { y: -0.095, z: 0.29, rx: 0.44 });
  const cheekGeo = track.geo(new THREE.BoxGeometry(0.016, 0.022, 0.30));
  const ringGeo = track.geo(new THREE.TorusGeometry(0.026, 0.006, 6, 12));
  ringGeo.rotateY(Math.PI / 2);
  for (const sgn of [-1, 1]) {
    addMesh(headPivot, cheekGeo, leatherMat, { x: sgn * 0.105, y: -0.01, z: 0.19, rx: 0.44 });
    // Brass bit ring
    addMesh(headPivot, ringGeo, brassMat, { x: sgn * 0.092, y: -0.135, z: 0.34 });
  }

  // Reins draped gently to pommel
  for (const sgn of [-1, 1]) {
    const reinCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(sgn * 0.095, 1.80, 1.32),
      new THREE.Vector3(sgn * 0.18, 1.56, 0.88),
      new THREE.Vector3(sgn * 0.11, 1.62, 0.34),
    ]);
    const reinGeo = track.geo(new THREE.TubeGeometry(reinCurve, 14, 0.011, 6, false));
    addMesh(horse, reinGeo, leatherMat);
  }

  // --- Saddle, Royal Blanket, Brass Trim & Stirrups ---
  const blanketGeo = track.geo(new THREE.BoxGeometry(0.60, 0.032, 0.62));
  addMesh(torso, blanketGeo, blanketMat, { y: 0.28, z: 0.02, rx: -0.02 });
  const trimGeo = track.geo(new THREE.BoxGeometry(0.62, 0.018, 0.64));
  addMesh(torso, trimGeo, brassMat, { y: 0.268, z: 0.02, rx: -0.02 });

  // Side saddle flaps
  const flapGeo = track.geo(new THREE.BoxGeometry(0.035, 0.38, 0.38));
  for (const sgn of [-1, 1]) {
    addMesh(torso, flapGeo, leatherMat, { x: sgn * 0.295, y: 0.09, z: 0.02, rz: sgn * 0.18 });
    // Stirrup strap + brass iron
    const strapGeo = track.geo(new THREE.BoxGeometry(0.02, 0.44, 0.024));
    addMesh(torso, strapGeo, leatherMat, { x: sgn * 0.315, y: -0.08, z: 0.06, rz: sgn * 0.06 });
    const stirrupGeo = track.geo(new THREE.TorusGeometry(0.055, 0.011, 8, 14));
    addMesh(torso, stirrupGeo, brassMat, { x: sgn * 0.33, y: -0.30, z: 0.06, ry: Math.PI / 2 });
  }

  // Saddle seat, pommel & cantle
  const seatGeo = track.geo(new THREE.BoxGeometry(0.42, 0.08, 0.44));
  addMesh(torso, seatGeo, leatherMat, { y: 0.31, z: 0.0 });
  const pommelGeo = track.geo(new THREE.CylinderGeometry(0.055, 0.09, 0.13, 12));
  addMesh(torso, pommelGeo, leatherMat, { y: 0.39, z: 0.20, rx: -0.2 });
  addMesh(torso, track.geo(new THREE.SphereGeometry(0.04, 10, 8)), brassMat, { y: 0.455, z: 0.205 });
  const cantleGeo = track.geo(new THREE.BoxGeometry(0.32, 0.11, 0.06));
  addMesh(torso, cantleGeo, leatherMat, { y: 0.385, z: -0.21, rx: -0.28 });

  // Girth strap around belly
  const girthGeo = track.geo(new THREE.TorusGeometry(0.325, 0.018, 8, 24));
  addMesh(torso, girthGeo, leatherMat, { z: 0.04, sx: 0.94, sy: 1.03 });

  // --- Articulated 4 Legs with Hooves (exact grounding at y = 0) ---
  const upperLegGeo = track.geo(new THREE.CylinderGeometry(0.082, 0.058, 0.50, 12));
  const kneeGeo = track.geo(new THREE.SphereGeometry(0.056, 10, 10));
  const cannonGeo = track.geo(new THREE.CylinderGeometry(0.048, 0.042, 0.46, 12));
  const fetlockGeo = track.geo(new THREE.SphereGeometry(0.044, 10, 10));
  const hoofGeo = track.geo(new THREE.CylinderGeometry(0.048, 0.066, 0.10, 12));

  const legs = [];
  const legSpecs = [
    { x: -0.18, z: 0.44, isFront: true },
    { x: 0.18, z: 0.44, isFront: true },
    { x: -0.19, z: -0.46, isFront: false },
    { x: 0.19, z: -0.46, isFront: false },
  ];
  for (const spec of legSpecs) {
    const legRoot = new THREE.Group();
    legRoot.position.set(spec.x, 1.04, spec.z);
    horse.add(legRoot);

    addMesh(legRoot, upperLegGeo, coatMat, { y: -0.24, z: spec.isFront ? 0.01 : -0.02, rx: spec.isFront ? 0.04 : -0.06 });
    addMesh(legRoot, kneeGeo, coatMat, { y: -0.49, z: spec.isFront ? 0.02 : -0.04 });
    addMesh(legRoot, cannonGeo, coatMat, { y: -0.73, z: spec.isFront ? 0.02 : -0.02, rx: spec.isFront ? 0.0 : 0.04 });
    addMesh(legRoot, fetlockGeo, coatMat, { y: -0.95, z: 0.01 });
    addMesh(legRoot, hoofGeo, hoofMat, { y: -0.99, z: 0.02 });
    legs.push(legRoot);
  }

  // --- Flowing Multi-Segment Tail ---
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.16, -0.74);
  torso.add(tailPivot);

  const tailRootGeo = track.geo(new THREE.ConeGeometry(0.095, 0.56, 12));
  addMesh(tailPivot, tailRootGeo, darkHairMat, { y: -0.24, z: -0.14, rx: -0.38 });
  const tailMidGeo = track.geo(new THREE.ConeGeometry(0.115, 0.52, 12));
  addMesh(tailPivot, tailMidGeo, darkHairMat, { y: -0.58, z: -0.22, rx: -0.14 });

  return {
    group: horse,
    torso,
    neckPivot,
    headPivot,
    tailPivot,
    ears,
    legs,
  };
}

// ---------------------------------------------------------------------------
// 3A. GRAZING DEER / STAG
// ---------------------------------------------------------------------------
function buildDeer(track, { isStag = true, antlerScale = 1.0, seed = 1, coatMat, darkMat, whiteMat }) {
  const deer = new THREE.Group();
  deer.name = isStag ? 'FrontierStag' : 'FrontierDoe';

  const body = new THREE.Group();
  body.position.set(0, 0.92, 0);
  deer.add(body);

  // Slender athletic torso
  const torsoGeo = track.geo(new THREE.CapsuleGeometry(0.20, 0.58, 10, 16));
  torsoGeo.rotateX(Math.PI / 2);
  addMesh(body, torsoGeo, coatMat, { sx: 0.88, sy: 0.98, sz: 1.0 });

  // Pale underbelly / rump tuft
  const rumpGeo = track.geo(new THREE.SphereGeometry(0.11, 10, 10));
  addMesh(body, rumpGeo, whiteMat, { y: 0.04, z: -0.44, sx: 0.85, sy: 1.1, sz: 0.65 });

  // Small white tail
  const tailGeo = track.geo(new THREE.ConeGeometry(0.045, 0.14, 8));
  const tail = addMesh(body, tailGeo, whiteMat, { y: 0.11, z: -0.48, rx: -0.65 });

  // Neck pivot (bobs smoothly down to graze)
  const neckPivot = new THREE.Group();
  neckPivot.position.set(0, 0.08, 0.38);
  body.add(neckPivot);

  const neckGeo = track.geo(new THREE.CylinderGeometry(0.085, 0.145, 0.56, 12));
  addMesh(neckPivot, neckGeo, coatMat, { y: 0.22, z: 0.12, rx: 0.45 });

  // Head pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.46, 0.25);
  neckPivot.add(headPivot);

  const headGeo = track.geo(new THREE.SphereGeometry(0.105, 12, 10));
  addMesh(headPivot, headGeo, coatMat, { sx: 0.78, sy: 0.88, sz: 1.18 });
  const snoutGeo = track.geo(new THREE.CylinderGeometry(0.04, 0.068, 0.20, 10));
  snoutGeo.rotateX(Math.PI / 2);
  addMesh(headPivot, snoutGeo, coatMat, { y: -0.04, z: 0.16, rx: 0.22 });
  addMesh(headPivot, track.geo(new THREE.SphereGeometry(0.036, 8, 8)), darkMat, { y: -0.06, z: 0.255 });

  // Large alert ears
  const earGeo = track.geo(new THREE.ConeGeometry(0.034, 0.15, 8));
  for (const sgn of [-1, 1]) {
    addMesh(headPivot, earGeo, coatMat, { x: sgn * 0.075, y: 0.11, z: -0.03, rx: -0.25, rz: sgn * -0.58 });
  }

  // Branching antlers for stags
  if (isStag) {
    const antlerMat = track.mat(new THREE.MeshStandardMaterial({
      color: 0xcabca2,
      roughness: 0.68,
      metalness: 0.06,
    }));
    const mainGeo = track.geo(new THREE.CylinderGeometry(0.011, 0.020, 0.48 * antlerScale, 8));
    const tineGeo = track.geo(new THREE.CylinderGeometry(0.008, 0.014, 0.20 * antlerScale, 6));
    for (const sgn of [-1, 1]) {
      const ag = new THREE.Group();
      ag.position.set(sgn * 0.055, 0.09, -0.02);
      ag.rotation.set(-0.35, sgn * 0.28, sgn * -0.45);
      headPivot.add(ag);
      addMesh(ag, mainGeo, antlerMat, { y: 0.22 * antlerScale });
      addMesh(ag, tineGeo, antlerMat, { x: sgn * 0.05, y: 0.18 * antlerScale, z: 0.07, rx: 0.85, rz: sgn * -0.35 });
      addMesh(ag, tineGeo, antlerMat, { x: sgn * 0.07, y: 0.30 * antlerScale, z: 0.04, rx: 0.65, rz: sgn * -0.55 });
      if (antlerScale > 0.9) {
        addMesh(ag, tineGeo, antlerMat, { x: sgn * 0.03, y: 0.40 * antlerScale, z: -0.03, rx: -0.4, rz: sgn * -0.28 });
      }
    }
  }

  // Articulated slender legs grounded to y = 0
  const upperGeo = track.geo(new THREE.CylinderGeometry(0.048, 0.032, 0.42, 10));
  const lowerGeo = track.geo(new THREE.CylinderGeometry(0.028, 0.022, 0.44, 8));
  const hoofGeo = track.geo(new THREE.CylinderGeometry(0.025, 0.032, 0.05, 8));
  const legSpecs = [
    { x: -0.12, z: 0.30 },
    { x: 0.12, z: 0.30 },
    { x: -0.13, z: -0.32 },
    { x: 0.13, z: -0.32 },
  ];
  const legs = [];
  for (const s of legSpecs) {
    const lg = new THREE.Group();
    lg.position.set(s.x, 0.84, s.z);
    deer.add(lg);
    addMesh(lg, upperGeo, coatMat, { y: -0.20 });
    addMesh(lg, lowerGeo, coatMat, { y: -0.60 });
    addMesh(lg, hoofGeo, darkMat, { y: -0.815 });
    legs.push(lg);
  }

  return {
    group: deer,
    body,
    neckPivot,
    headPivot,
    tail,
    legs,
    phase: seed * 1.73,
  };
}

// ---------------------------------------------------------------------------
// 3B. PATROL HOUND
// ---------------------------------------------------------------------------
function buildPatrolHound(track, { seed = 1, coatMat, darkMat, brassMat, leatherMat }) {
  const hound = new THREE.Group();
  hound.name = 'PatrolHound';

  const body = new THREE.Group();
  body.position.set(0, 0.46, 0);
  hound.add(body);

  // Muscular deep chest + slightly tucked waist
  const chestGeo = track.geo(new THREE.SphereGeometry(0.145, 14, 12));
  addMesh(body, chestGeo, coatMat, { y: 0.02, z: 0.18, sx: 0.85, sy: 1.0, sz: 1.25 });
  const waistGeo = track.geo(new THREE.CapsuleGeometry(0.11, 0.30, 8, 12));
  waistGeo.rotateX(Math.PI / 2);
  addMesh(body, waistGeo, coatMat, { y: 0.02, z: -0.06, sx: 0.84, sy: 0.88 });

  // Leather collar + brass tag
  const collarGeo = track.geo(new THREE.TorusGeometry(0.105, 0.016, 8, 16));
  addMesh(body, collarGeo, leatherMat, { y: 0.09, z: 0.28, rx: 0.48 });
  const tagGeo = track.geo(new THREE.CylinderGeometry(0.022, 0.022, 0.008, 10));
  tagGeo.rotateX(Math.PI / 2);
  addMesh(body, tagGeo, brassMat, { y: 0.01, z: 0.37, cast: false });

  // Head & neck pivot
  const headPivot = new THREE.Group();
  headPivot.position.set(0, 0.14, 0.30);
  body.add(headPivot);

  const skullGeo = track.geo(new THREE.SphereGeometry(0.10, 12, 10));
  addMesh(headPivot, skullGeo, coatMat, { y: 0.04, z: 0.05, sx: 0.9, sy: 0.92, sz: 1.1 });
  const snoutGeo = track.geo(new THREE.BoxGeometry(0.095, 0.078, 0.16));
  addMesh(headPivot, snoutGeo, coatMat, { y: 0.01, z: 0.16 });
  addMesh(headPivot, track.geo(new THREE.SphereGeometry(0.028, 8, 8)), darkMat, { y: 0.02, z: 0.24 });

  // Alert semi-erect hound ears
  const earGeo = track.geo(new THREE.ConeGeometry(0.036, 0.11, 8));
  for (const sgn of [-1, 1]) {
    addMesh(headPivot, earGeo, darkMat, { x: sgn * 0.072, y: 0.11, z: 0.02, rx: 0.15, rz: sgn * -0.25 });
  }

  // Curved tail pivot (wagging idle)
  const tailPivot = new THREE.Group();
  tailPivot.position.set(0, 0.07, -0.29);
  body.add(tailPivot);
  const tailGeo = track.geo(new THREE.CylinderGeometry(0.016, 0.032, 0.28, 8));
  addMesh(tailPivot, tailGeo, coatMat, { y: 0.09, z: -0.09, rx: -0.82 });

  // 4 legs with paws grounded to y = 0
  const legGeo = track.geo(new THREE.CylinderGeometry(0.038, 0.026, 0.39, 10));
  const pawGeo = track.geo(new THREE.SphereGeometry(0.034, 8, 8));
  const legSpecs = [
    { x: -0.095, z: 0.20 },
    { x: 0.095, z: 0.20 },
    { x: -0.095, z: -0.22 },
    { x: 0.095, z: -0.22 },
  ];
  const legs = [];
  for (const s of legSpecs) {
    const lg = new THREE.Group();
    lg.position.set(s.x, 0.42, s.z);
    hound.add(lg);
    addMesh(lg, legGeo, coatMat, { y: -0.19 });
    addMesh(lg, pawGeo, darkMat, { y: -0.39, z: 0.018, sx: 1.0, sy: 0.72, sz: 1.25 });
    legs.push(lg);
  }

  return {
    group: hound,
    body,
    headPivot,
    tailPivot,
    legs,
    phase: seed * 2.17,
  };
}

// ---------------------------------------------------------------------------
// Public Entry Point
// ---------------------------------------------------------------------------
export function buildMountsAndAnimals(scene, { groundY = () => 0 } = {}) {
  const track = createTracker();
  const root = new THREE.Group();
  root.name = 'MountsAndAnimalsPolish';

  if (scene && typeof scene.add === 'function') {
    scene.add(root);
  }

  const placeGrounded = (obj, x, z, rotY) => {
    const y = typeof groundY === 'function' ? Number(groundY(x, z)) || 0 : 0;
    obj.position.set(x, y, z);
    obj.rotation.y = rotY;
    root.add(obj);
  };

  // 1. AAA Sport Bike — beside showroom (x: -12.6, z: -58.2)
  const bike = buildSportBike(track);
  placeGrounded(bike.group, -12.6, -58.2, -0.58);

  // 2. Royal Warhorse — beside showroom (x: -16.8, z: -58.5)
  const horse = buildRoyalWarhorse(track);
  placeGrounded(horse.group, -16.8, -58.5, 0.48);

  // Shared wildlife materials
  const deerCoatTex = createCoatTexture(track, {
    baseHex: '#9c7146',
    shadeHex: 'rgba(84,54,28,0.28)',
    lightHex: 'rgba(196,158,112,0.25)',
    dappleCount: 220,
    seed: 0x334455,
    spotCount: 38,
  });
  const deerCoatMat = track.mat(new THREE.MeshStandardMaterial({
    map: deerCoatTex,
    color: 0xffffff,
    roughness: 0.82,
    metalness: 0.02,
  }));
  const darkMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x1d1815,
    roughness: 0.72,
    metalness: 0.05,
  }));
  const whiteMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xeae1cf,
    roughness: 0.88,
    metalness: 0.0,
  }));

  const houndCoatTex = createCoatTexture(track, {
    baseHex: '#5c4634',
    shadeHex: 'rgba(30,22,16,0.34)',
    lightHex: 'rgba(156,122,82,0.28)',
    dappleCount: 240,
    seed: 0x778899,
  });
  const houndCoatMat = track.mat(new THREE.MeshStandardMaterial({
    map: houndCoatTex,
    color: 0xffffff,
    roughness: 0.78,
    metalness: 0.03,
  }));
  const houndLeatherMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0x3b1f14,
    roughness: 0.6,
    metalness: 0.08,
  }));
  const brassMat = track.mat(new THREE.MeshStandardMaterial({
    color: 0xd9ad4a,
    roughness: 0.25,
    metalness: 0.9,
  }));

  // 3. Wild Frontier Herd — 3 grazing deer/stags + 2 patrol hounds inside x:-10..-20, z:-56..-66
  const deerList = [
    buildDeer(track, { isStag: true, antlerScale: 1.08, seed: 1, coatMat: deerCoatMat, darkMat, whiteMat }),
    buildDeer(track, { isStag: true, antlerScale: 0.78, seed: 2, coatMat: deerCoatMat, darkMat, whiteMat }),
    buildDeer(track, { isStag: false, antlerScale: 0.0, seed: 3, coatMat: deerCoatMat, darkMat, whiteMat }),
  ];
  placeGrounded(deerList[0].group, -11.6, -63.2, 1.9);
  placeGrounded(deerList[1].group, -15.0, -64.6, 0.7);
  placeGrounded(deerList[2].group, -18.3, -63.6, -0.8);

  const houndList = [
    buildPatrolHound(track, { seed: 1, coatMat: houndCoatMat, darkMat, brassMat, leatherMat: houndLeatherMat }),
    buildPatrolHound(track, { seed: 2, coatMat: houndCoatMat, darkMat, brassMat, leatherMat: houndLeatherMat }),
  ];
  placeGrounded(houndList[0].group, -14.6, -60.8, 0.35);
  placeGrounded(houndList[1].group, -18.6, -60.8, 0.85);

  // Zero-allocation animation state
  let elapsed = 0;

  function update(dt, time) {
    if (typeof time === 'number' && Number.isFinite(time)) {
      elapsed = time;
    } else if (typeof dt === 'number' && Number.isFinite(dt)) {
      elapsed += dt;
    }
    const t = elapsed;

    // Sport Bike: subtle LED taillight pulse + micro idle poise
    bike.tailLedMat.emissiveIntensity = 2.85 + Math.sin(t * 2.6) * 0.35;

    // Royal Warhorse: gentle breathing, head nod, ear flicks, tail swish
    const breath = Math.sin(t * 1.45);
    horse.torso.position.y = 1.24 + breath * 0.014;
    horse.torso.scale.set(1 + breath * 0.012, 1 + breath * 0.015, 1);
    horse.neckPivot.rotation.x = 0.04 * Math.sin(t * 0.72);
    horse.headPivot.rotation.x = 0.055 * Math.sin(t * 0.95 + 0.6);
    horse.headPivot.rotation.y = 0.07 * Math.sin(t * 0.42);
    horse.tailPivot.rotation.z = Math.sin(t * 1.9) * 0.22 + Math.sin(t * 3.1) * 0.05;
    horse.tailPivot.rotation.x = 0.05 * Math.cos(t * 1.3);
    const earTwitch = Math.pow(Math.max(0, Math.sin(t * 0.9)), 12);
    horse.ears[0].rotation.z = 0.18 + earTwitch * 0.22;
    horse.ears[1].rotation.z = -0.18 - earTwitch * 0.14;

    // Grazing deer/stags: smooth head-bob grazing cycle + subtle leg weight shift
    for (let i = 0; i < deerList.length; i++) {
      const d = deerList[i];
      const p = t * 0.68 + d.phase;
      const grazeWave = 0.5 + 0.5 * Math.sin(p);
      d.neckPivot.rotation.x = 0.22 + grazeWave * 0.95;
      d.headPivot.rotation.x = -0.18 - grazeWave * 0.35 + Math.sin(t * 2.1 + d.phase) * 0.06;
      d.headPivot.rotation.y = Math.sin(t * 0.5 + d.phase) * 0.12;
      d.body.position.y = 0.92 + Math.sin(t * 1.5 + d.phase) * 0.01;
      d.tail.rotation.z = Math.sin(t * 2.6 + d.phase) * 0.18;
      d.legs[0].rotation.x = Math.sin(t * 0.55 + d.phase) * 0.04;
      d.legs[2].rotation.x = -Math.sin(t * 0.55 + d.phase) * 0.035;
    }

    // Patrol hounds: alert head-bob, brisk tail wag, breathing & subtle leg idle
    for (let i = 0; i < houndList.length; i++) {
      const h = houndList[i];
      const p = t + h.phase;
      h.body.position.y = 0.46 + Math.sin(p * 2.4) * 0.008;
      h.headPivot.rotation.x = Math.sin(p * 1.3) * 0.07;
      h.headPivot.rotation.y = Math.sin(p * 0.72) * 0.16;
      h.tailPivot.rotation.z = Math.sin(p * 4.8) * 0.34;
      h.legs[0].rotation.x = Math.sin(p * 1.1) * 0.05;
      h.legs[1].rotation.x = -Math.sin(p * 1.1) * 0.05;
      h.legs[2].rotation.x = -Math.sin(p * 1.1) * 0.04;
      h.legs[3].rotation.x = Math.sin(p * 1.1) * 0.04;
    }
  }

  function dispose() {
    if (root.parent) root.parent.remove(root);
    track.dispose();
  }

  // Apply initial idle pose immediately
  update(0, 0);

  return { root, update, dispose };
}
