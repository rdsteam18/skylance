// src/entities/SoldierRigFactory.js
// Procedural articulated medieval/fantasy soldier rigs for skylance-iron-rail.
// Supports three archetypes: 'watchman', 'peacekeeper', 'royal'.
// Uses procedural Canvas2D PBR textures (albedo / roughness / bump),
// MeshStandardMaterial / MeshPhysicalMaterial, zero external URLs,
// zero THREE.PointLights, and zero per-frame allocations in setAnim().

import * as THREE from 'three';

const TWO_PI = Math.PI * 2;
const ARCHETYPE_SET = new Set(['watchman', 'peacekeeper', 'royal']);

// Deterministic tiny PRNG for procedural textures (mulberry32)
function makeRng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeCanvas(size) {
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  return c;
}

function configureTexture(canvas, { isColor = false, repeatX = 1, repeatY = 1 } = {}) {
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = THREE.RepeatWrapping;
  tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(repeatX, repeatY);
  tex.anisotropy = 4;
  tex.colorSpace = isColor ? THREE.SRGBColorSpace : THREE.NoColorSpace;
  tex.needsUpdate = true;
  return tex;
}

// ---------------------------------------------------------------------------
// Procedural Canvas2D PBR texture builders
// Each returns { map, roughnessMap, bumpMap }
// ---------------------------------------------------------------------------

function buildChainmailMaps(seed = 101, size = 256) {
  const cAlb = makeCanvas(size);
  const cRgh = makeCanvas(size);
  const cBmp = makeCanvas(size);
  const aCtx = cAlb.getContext('2d');
  const rCtx = cRgh.getContext('2d');
  const bCtx = cBmp.getContext('2d');
  const rand = makeRng(seed);

  aCtx.fillStyle = '#25282c';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c8c8c8';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#181818';
  bCtx.fillRect(0, 0, size, size);

  const cols = 16;
  const rows = 18;
  const dx = size / cols;
  const dy = size / rows;
  const rad = dx * 0.42;

  for (let row = -1; row <= rows; row++) {
    const offset = (row & 1) ? dx * 0.5 : 0;
    for (let col = -1; col <= cols; col++) {
      const cx = col * dx + offset;
      const cy = row * dy;
      const shade = 115 + Math.floor(rand() * 45);
      const rgh = 85 + Math.floor(rand() * 55);

      // Ring shadow
      aCtx.strokeStyle = '#1b1d20';
      aCtx.lineWidth = 3.2;
      aCtx.beginPath();
      aCtx.ellipse(cx, cy + 1, rad, rad * 0.78, 0, 0, TWO_PI);
      aCtx.stroke();

      // Ring steel highlight
      aCtx.strokeStyle = `rgb(${shade}, ${shade + 4}, ${shade + 10})`;
      aCtx.lineWidth = 2.1;
      aCtx.beginPath();
      aCtx.ellipse(cx, cy, rad, rad * 0.78, 0, 0, TWO_PI);
      aCtx.stroke();

      rCtx.strokeStyle = `rgb(${rgh},${rgh},${rgh})`;
      rCtx.lineWidth = 2.4;
      rCtx.beginPath();
      rCtx.ellipse(cx, cy, rad, rad * 0.78, 0, 0, TWO_PI);
      rCtx.stroke();

      bCtx.strokeStyle = '#dedede';
      bCtx.lineWidth = 2.4;
      bCtx.beginPath();
      bCtx.ellipse(cx, cy, rad, rad * 0.78, 0, 0, TWO_PI);
      bCtx.stroke();
    }
  }

  return {
    map: configureTexture(cAlb, { isColor: true, repeatX: 2, repeatY: 2 }),
    roughnessMap: configureTexture(cRgh, { repeatX: 2, repeatY: 2 }),
    bumpMap: configureTexture(cBmp, { repeatX: 2, repeatY: 2 }),
  };
}

function buildBrigandineMaps(seed = 202, size = 256) {
  const cAlb = makeCanvas(size);
  const cRgh = makeCanvas(size);
  const cBmp = makeCanvas(size);
  const aCtx = cAlb.getContext('2d');
  const rCtx = cRgh.getContext('2d');
  const bCtx = cBmp.getContext('2d');
  const rand = makeRng(seed);

  // Warm dark leather base
  aCtx.fillStyle = '#4e3320';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#bcbcbc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle leather grain
  for (let i = 0; i < 650; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 1 + rand() * 3.5;
    const d = Math.floor(rand() * 24) - 12;
    aCtx.fillStyle = `rgb(${78 + d}, ${51 + Math.floor(d * 0.7)}, ${32 + Math.floor(d * 0.5)})`;
    aCtx.globalAlpha = 0.25;
    aCtx.beginPath();
    aCtx.arc(x, y, r, 0, TWO_PI);
    aCtx.fill();
    bCtx.fillStyle = d > 0 ? '#989898' : '#686868';
    bCtx.globalAlpha = 0.25;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, TWO_PI);
    bCtx.fill();
  }
  aCtx.globalAlpha = 1;
  bCtx.globalAlpha = 1;

  // Quilted leather bands & iron rivets
  const rows = 6;
  const cols = 6;
  const rh = size / rows;
  const cw = size / cols;

  for (let r = 0; r < rows; r++) {
    const y = r * rh;
    aCtx.strokeStyle = '#2d1c10';
    aCtx.lineWidth = 3;
    aCtx.beginPath();
    aCtx.moveTo(0, y);
    aCtx.lineTo(size, y);
    aCtx.stroke();

    bCtx.strokeStyle = '#303030';
    bCtx.lineWidth = 3;
    bCtx.beginPath();
    bCtx.moveTo(0, y);
    bCtx.lineTo(size, y);
    bCtx.stroke();

    for (let c = 0; c < cols; c++) {
      const rx = c * cw + cw * 0.5;
      const ry = y + rh * 0.5;
      // Rivet dark ring
      aCtx.fillStyle = '#26201b';
      aCtx.beginPath();
      aCtx.arc(rx, ry, 4.2, 0, TWO_PI);
      aCtx.fill();
      // Rivet iron dome
      aCtx.fillStyle = '#9aa1a8';
      aCtx.beginPath();
      aCtx.arc(rx - 0.5, ry - 0.5, 2.8, 0, TWO_PI);
      aCtx.fill();

      rCtx.fillStyle = '#5a5a5a';
      rCtx.beginPath();
      rCtx.arc(rx, ry, 3.0, 0, TWO_PI);
      rCtx.fill();

      bCtx.fillStyle = '#f0f0f0';
      bCtx.beginPath();
      bCtx.arc(rx, ry, 3.4, 0, TWO_PI);
      bCtx.fill();
    }
  }

  return {
    map: configureTexture(cAlb, { isColor: true }),
    roughnessMap: configureTexture(cRgh),
    bumpMap: configureTexture(cBmp),
  };
}

function buildPlateMetalMaps(baseHex, accentHex, seed = 303, size = 256) {
  const cAlb = makeCanvas(size);
  const cRgh = makeCanvas(size);
  const cBmp = makeCanvas(size);
  const aCtx = cAlb.getContext('2d');
  const rCtx = cRgh.getContext('2d');
  const bCtx = cBmp.getContext('2d');
  const rand = makeRng(seed);

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#5c5c5c';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Subtle brushed metal horizontal streaks
  for (let i = 0; i < 220; i++) {
    const y = rand() * size;
    const w = 30 + rand() * 140;
    const x = rand() * size;
    const bright = rand() > 0.5;
    aCtx.strokeStyle = bright ? 'rgba(255,255,255,0.06)' : 'rgba(0,0,0,0.07)';
    aCtx.lineWidth = 1;
    aCtx.beginPath();
    aCtx.moveTo(x, y);
    aCtx.lineTo(x + w, y);
    aCtx.stroke();

    rCtx.strokeStyle = bright ? 'rgba(60,60,60,0.22)' : 'rgba(130,130,130,0.2)';
    rCtx.beginPath();
    rCtx.moveTo(x, y);
    rCtx.lineTo(x + w, y);
    rCtx.stroke();

    bCtx.strokeStyle = bright ? 'rgba(170,170,170,0.25)' : 'rgba(90,90,90,0.25)';
    bCtx.beginPath();
    bCtx.moveTo(x, y);
    bCtx.lineTo(x + w, y);
    bCtx.stroke();
  }

  // Hammered dimples
  for (let i = 0; i < 80; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const r = 4 + rand() * 10;
    const grad = bCtx.createRadialGradient(x, y, 0, x, y, r);
    grad.addColorStop(0, 'rgba(95,95,95,0.3)');
    grad.addColorStop(1, 'rgba(128,128,128,0)');
    bCtx.fillStyle = grad;
    bCtx.beginPath();
    bCtx.arc(x, y, r, 0, TWO_PI);
    bCtx.fill();
  }

  // Ornamental trim borders if accent provided
  if (accentHex) {
    aCtx.strokeStyle = accentHex;
    aCtx.lineWidth = 10;
    aCtx.strokeRect(5, 5, size - 10, size - 10);
    aCtx.lineWidth = 3;
    aCtx.strokeRect(18, 18, size - 36, size - 36);

    bCtx.strokeStyle = '#d8d8d8';
    bCtx.lineWidth = 10;
    bCtx.strokeRect(5, 5, size - 10, size - 10);
    bCtx.lineWidth = 3;
    bCtx.strokeRect(18, 18, size - 36, size - 36);

    rCtx.strokeStyle = '#383838';
    rCtx.lineWidth = 10;
    rCtx.strokeRect(5, 5, size - 10, size - 10);
  }

  return {
    map: configureTexture(cAlb, { isColor: true }),
    roughnessMap: configureTexture(cRgh),
    bumpMap: configureTexture(cBmp),
  };
}

function buildClothMaps(baseHex, trimHex, seed = 404, size = 256) {
  const cAlb = makeCanvas(size);
  const cRgh = makeCanvas(size);
  const cBmp = makeCanvas(size);
  const aCtx = cAlb.getContext('2d');
  const rCtx = cRgh.getContext('2d');
  const bCtx = cBmp.getContext('2d');
  const rand = makeRng(seed);

  aCtx.fillStyle = baseHex;
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#dcdcdc';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  // Fine woven crosshatch
  for (let i = 0; i < size; i += 4) {
    aCtx.fillStyle = (i & 4) ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.045)';
    aCtx.fillRect(0, i, size, 2);
    aCtx.fillRect(i, 0, 2, size);

    bCtx.fillStyle = (i & 4) ? 'rgba(165,165,165,0.35)' : 'rgba(95,95,95,0.35)';
    bCtx.fillRect(0, i, size, 2);
    bCtx.fillRect(i, 0, 2, size);
  }

  // Subtle fabric wear
  for (let i = 0; i < 180; i++) {
    const x = rand() * size;
    const y = rand() * size;
    aCtx.fillStyle = rand() > 0.5 ? 'rgba(255,255,255,0.02)' : 'rgba(0,0,0,0.03)';
    aCtx.fillRect(x, y, 8 + rand() * 14, 2 + rand() * 6);
  }

  if (trimHex) {
    aCtx.fillStyle = trimHex;
    aCtx.fillRect(0, size - 22, size, 12);
    aCtx.fillRect(0, size - 6, size, 3);
    bCtx.fillStyle = '#c8c8c8';
    bCtx.fillRect(0, size - 22, size, 12);
    rCtx.fillStyle = '#707070';
    rCtx.fillRect(0, size - 22, size, 12);
  }

  return {
    map: configureTexture(cAlb, { isColor: true }),
    roughnessMap: configureTexture(cRgh),
    bumpMap: configureTexture(cBmp),
  };
}

function buildWoodShieldMaps(seed = 505, size = 256) {
  const cAlb = makeCanvas(size);
  const cRgh = makeCanvas(size);
  const cBmp = makeCanvas(size);
  const aCtx = cAlb.getContext('2d');
  const rCtx = cRgh.getContext('2d');
  const bCtx = cBmp.getContext('2d');
  const rand = makeRng(seed);

  aCtx.fillStyle = '#6c492c';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#c4c4c4';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#808080';
  bCtx.fillRect(0, 0, size, size);

  const planks = 6;
  const pw = size / planks;
  for (let p = 0; p < planks; p++) {
    const x = p * pw;
    const tone = Math.floor(rand() * 18) - 9;
    aCtx.fillStyle = `rgb(${108 + tone}, ${73 + Math.floor(tone * 0.7)}, ${44 + Math.floor(tone * 0.5)})`;
    aCtx.fillRect(x, 0, pw, size);

    // Grain lines
    for (let g = 0; g < 16; g++) {
      const gx = x + rand() * pw;
      aCtx.strokeStyle = rand() > 0.5 ? 'rgba(42,24,10,0.32)' : 'rgba(155,112,72,0.22)';
      aCtx.lineWidth = 1 + rand() * 1.4;
      aCtx.beginPath();
      aCtx.moveTo(gx, 0);
      aCtx.bezierCurveTo(gx + (rand() - 0.5) * 6, size * 0.33, gx + (rand() - 0.5) * 6, size * 0.66, gx, size);
      aCtx.stroke();

      bCtx.strokeStyle = rand() > 0.5 ? '#555555' : '#9c9c9c';
      bCtx.lineWidth = 1;
      bCtx.beginPath();
      bCtx.moveTo(gx, 0);
      bCtx.lineTo(gx, size);
      bCtx.stroke();
    }

    // Plank seam
    aCtx.fillStyle = '#2c1b0d';
    aCtx.fillRect(x, 0, 2.5, size);
    bCtx.fillStyle = '#202020';
    bCtx.fillRect(x, 0, 2.5, size);
  }

  return {
    map: configureTexture(cAlb, { isColor: true }),
    roughnessMap: configureTexture(cRgh),
    bumpMap: configureTexture(cBmp),
  };
}

function buildRoyalEmblemMaps(size = 256) {
  const cAlb = makeCanvas(size);
  const cRgh = makeCanvas(size);
  const cBmp = makeCanvas(size);
  const aCtx = cAlb.getContext('2d');
  const rCtx = cRgh.getContext('2d');
  const bCtx = cBmp.getContext('2d');

  // Deep royal crimson field
  aCtx.fillStyle = '#6f141e';
  aCtx.fillRect(0, 0, size, size);
  rCtx.fillStyle = '#686868';
  rCtx.fillRect(0, 0, size, size);
  bCtx.fillStyle = '#707070';
  bCtx.fillRect(0, 0, size, size);

  // Dark steel outer border with gold trim
  aCtx.strokeStyle = '#d4af37';
  aCtx.lineWidth = 18;
  aCtx.strokeRect(12, 12, size - 24, size - 24);
  aCtx.strokeStyle = '#2b2f38';
  aCtx.lineWidth = 8;
  aCtx.strokeRect(24, 24, size - 48, size - 48);

  bCtx.strokeStyle = '#e5e5e5';
  bCtx.lineWidth = 18;
  bCtx.strokeRect(12, 12, size - 24, size - 24);
  rCtx.strokeStyle = '#363636';
  rCtx.lineWidth = 18;
  rCtx.strokeRect(12, 12, size - 24, size - 24);

  // Center golden cross & sunburst emblem
  const cx = size * 0.5;
  const cy = size * 0.44;
  aCtx.fillStyle = '#dfb844';
  bCtx.fillStyle = '#f2f2f2';
  rCtx.fillStyle = '#323232';

  // Vertical & horizontal bars
  aCtx.fillRect(cx - 10, 42, 20, size - 84);
  aCtx.fillRect(42, cy - 10, size - 84, 20);
  bCtx.fillRect(cx - 10, 42, 20, size - 84);
  bCtx.fillRect(42, cy - 10, size - 84, 20);
  rCtx.fillRect(cx - 10, 42, 20, size - 84);
  rCtx.fillRect(42, cy - 10, size - 84, 20);

  // Sunburst medallion
  for (let i = 0; i < 8; i++) {
    const ang = (i / 8) * TWO_PI;
    aCtx.save();
    aCtx.translate(cx, cy);
    aCtx.rotate(ang);
    aCtx.beginPath();
    aCtx.moveTo(-6, -12);
    aCtx.lineTo(0, -48);
    aCtx.lineTo(6, -12);
    aCtx.closePath();
    aCtx.fill();
    aCtx.restore();
  }

  aCtx.beginPath();
  aCtx.arc(cx, cy, 24, 0, TWO_PI);
  aCtx.fill();
  aCtx.fillStyle = '#991b27';
  aCtx.beginPath();
  aCtx.arc(cx, cy, 13, 0, TWO_PI);
  aCtx.fill();

  return {
    map: configureTexture(cAlb, { isColor: true }),
    roughnessMap: configureTexture(cRgh),
    bumpMap: configureTexture(cBmp),
  };
}

// ---------------------------------------------------------------------------
// Ref-counted texture pack cache (prevents duplicate Canvas2D generation)
// ---------------------------------------------------------------------------

const textureCache = new Map();

function acquireTextures(archetype) {
  let entry = textureCache.get(archetype);
  if (entry) {
    entry.refs++;
    return entry.pack;
  }

  let pack;
  if (archetype === 'watchman') {
    pack = {
      chainmail: buildChainmailMaps(101),
      brigandine: buildBrigandineMaps(202),
      iron: buildPlateMetalMaps('#6e747c', null, 303),
      cloth: buildClothMaps('#4a4e3b', null, 404),
      wood: buildWoodShieldMaps(505),
    };
  } else if (archetype === 'peacekeeper') {
    pack = {
      chainmail: buildChainmailMaps(111),
      steel: buildPlateMetalMaps('#b5c0cc', '#dce6f2', 313),
      bluePlate: buildPlateMetalMaps('#1c467e', '#cfdbe8', 323),
      cloth: buildClothMaps('#1c4478', '#d0dbe8', 414),
      wood: buildWoodShieldMaps(515),
    };
  } else {
    pack = {
      chainmail: buildChainmailMaps(121),
      plate: buildPlateMetalMaps('#2d3138', '#d4af37', 333),
      gold: buildPlateMetalMaps('#d8b243', null, 343),
      capeCloth: buildClothMaps('#8f1522', '#d4af37', 424),
      emblem: buildRoyalEmblemMaps(256),
    };
  }

  entry = { pack, refs: 1 };
  textureCache.set(archetype, entry);
  return pack;
}

function releaseTextures(archetype) {
  const entry = textureCache.get(archetype);
  if (!entry) return;
  entry.refs--;
  if (entry.refs <= 0) {
    const groups = Object.values(entry.pack);
    for (let i = 0; i < groups.length; i++) {
      const g = groups[i];
      if (g.map) g.map.dispose();
      if (g.roughnessMap) g.roughnessMap.dispose();
      if (g.bumpMap) g.bumpMap.dispose();
    }
    textureCache.delete(archetype);
  }
}

// ---------------------------------------------------------------------------
// Main Factory
// ---------------------------------------------------------------------------

export function createSoldierRig(archetype = 'watchman', { envMap = null } = {}) {
  const kind = ARCHETYPE_SET.has(archetype) ? archetype : 'watchman';
  const tex = acquireTextures(kind);

  const geometries = [];
  const materials = [];

  const trackGeo = (g) => {
    geometries.push(g);
    return g;
  };
  const trackMat = (m) => {
    if (envMap) m.envMap = envMap;
    materials.push(m);
    return m;
  };
  const addMesh = (parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    if (rx || ry || rz) m.rotation.set(rx, ry, rz);
    m.castShadow = true;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  };

  // Common materials
  const skinMat = trackMat(new THREE.MeshStandardMaterial({
    color: kind === 'royal' ? 0xd9b08c : 0xd2a47d,
    roughness: 0.72,
    metalness: 0.0,
  }));
  const darkLeatherMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x312015,
    roughness: 0.82,
    metalness: 0.04,
  }));
  const eyeMat = trackMat(new THREE.MeshStandardMaterial({
    color: 0x161618,
    roughness: 0.25,
    metalness: 0.1,
  }));
  const chainMat = trackMat(new THREE.MeshStandardMaterial({
    map: tex.chainmail.map,
    roughnessMap: tex.chainmail.roughnessMap,
    bumpMap: tex.chainmail.bumpMap,
    bumpScale: 0.018,
    roughness: 0.52,
    metalness: 0.78,
  }));

  // Archetype-specific PBR materials
  let armorMat, secondaryMat, trimMat, clothMat, woodMat, bladeMat, capeMat;
  let lanternBulbMat = null;

  if (kind === 'watchman') {
    armorMat = trackMat(new THREE.MeshStandardMaterial({
      map: tex.brigandine.map,
      roughnessMap: tex.brigandine.roughnessMap,
      bumpMap: tex.brigandine.bumpMap,
      bumpScale: 0.022,
      roughness: 0.76,
      metalness: 0.18,
    }));
    secondaryMat = trackMat(new THREE.MeshStandardMaterial({
      map: tex.iron.map,
      roughnessMap: tex.iron.roughnessMap,
      bumpMap: tex.iron.bumpMap,
      bumpScale: 0.014,
      roughness: 0.42,
      metalness: 0.82,
    }));
    trimMat = darkLeatherMat;
    clothMat = trackMat(new THREE.MeshStandardMaterial({
      map: tex.cloth.map,
      roughnessMap: tex.cloth.roughnessMap,
      bumpMap: tex.cloth.bumpMap,
      bumpScale: 0.01,
      roughness: 0.9,
      metalness: 0.0,
    }));
    woodMat = trackMat(new THREE.MeshStandardMaterial({
      map: tex.wood.map,
      roughnessMap: tex.wood.roughnessMap,
      bumpMap: tex.wood.bumpMap,
      bumpScale: 0.02,
      roughness: 0.8,
      metalness: 0.02,
    }));
    bladeMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xaab2ba,
      roughness: 0.28,
      metalness: 0.92,
    }));
    capeMat = null;
  } else if (kind === 'peacekeeper') {
    armorMat = trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.bluePlate.map,
      roughnessMap: tex.bluePlate.roughnessMap,
      bumpMap: tex.bluePlate.bumpMap,
      bumpScale: 0.016,
      roughness: 0.34,
      metalness: 0.72,
      clearcoat: 0.45,
      clearcoatRoughness: 0.25,
    }));
    secondaryMat = trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.steel.map,
      roughnessMap: tex.steel.roughnessMap,
      bumpMap: tex.steel.bumpMap,
      bumpScale: 0.012,
      roughness: 0.24,
      metalness: 0.92,
      clearcoat: 0.35,
      clearcoatRoughness: 0.22,
    }));
    trimMat = secondaryMat;
    clothMat = trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.cloth.map,
      roughnessMap: tex.cloth.roughnessMap,
      bumpMap: tex.cloth.bumpMap,
      bumpScale: 0.012,
      roughness: 0.86,
      metalness: 0.0,
      sheen: 0.45,
      sheenRoughness: 0.65,
      sheenColor: new THREE.Color(0x6c9ee0),
      side: THREE.DoubleSide,
    }));
    woodMat = trackMat(new THREE.MeshStandardMaterial({
      map: tex.wood.map,
      roughnessMap: tex.wood.roughnessMap,
      bumpMap: tex.wood.bumpMap,
      bumpScale: 0.018,
      roughness: 0.76,
      metalness: 0.04,
    }));
    bladeMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xd8e0e8,
      roughness: 0.18,
      metalness: 0.96,
    }));
    capeMat = clothMat;
    // Emissive-only lantern bulb (NO THREE.PointLight)
    lanternBulbMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xffe8a6,
      emissive: new THREE.Color(0xffb845),
      emissiveIntensity: 2.4,
      roughness: 0.15,
      metalness: 0.0,
    }));
  } else {
    // Royal Castle Army
    armorMat = trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.plate.map,
      roughnessMap: tex.plate.roughnessMap,
      bumpMap: tex.plate.bumpMap,
      bumpScale: 0.016,
      roughness: 0.26,
      metalness: 0.88,
      clearcoat: 0.6,
      clearcoatRoughness: 0.18,
    }));
    secondaryMat = trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x454b54,
      roughness: 0.25,
      metalness: 0.9,
      clearcoat: 0.4,
      clearcoatRoughness: 0.22,
    }));
    trimMat = trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.gold.map,
      roughnessMap: tex.gold.roughnessMap,
      bumpMap: tex.gold.bumpMap,
      bumpScale: 0.014,
      roughness: 0.22,
      metalness: 0.96,
      clearcoat: 0.45,
      clearcoatRoughness: 0.15,
    }));
    clothMat = trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.capeCloth.map,
      roughnessMap: tex.capeCloth.roughnessMap,
      bumpMap: tex.capeCloth.bumpMap,
      bumpScale: 0.014,
      roughness: 0.84,
      metalness: 0.02,
      sheen: 0.7,
      sheenRoughness: 0.52,
      sheenColor: new THREE.Color(0xe04f58),
      side: THREE.DoubleSide,
    }));
    woodMat = darkLeatherMat;
    bladeMat = trackMat(new THREE.MeshStandardMaterial({
      color: 0xe6edf5,
      roughness: 0.14,
      metalness: 0.98,
    }));
    capeMat = clothMat;
  }

  // -------------------------------------------------------------------------
  // Root & Body Pivot (facing +Z, feet on y = 0)
  // -------------------------------------------------------------------------
  const root = new THREE.Group();
  root.name = `SoldierRig_${kind}`;

  const bodyPivot = new THREE.Group();
  bodyPivot.name = 'bodyPivot';
  root.add(bodyPivot);

  const torsoScale = kind === 'royal' ? 1.08 : (kind === 'peacekeeper' ? 1.02 : 0.98);

  // Pelvis / hips
  const pelvisGeo = trackGeo(new THREE.BoxGeometry(0.32 * torsoScale, 0.16, 0.21 * torsoScale));
  addMesh(bodyPivot, pelvisGeo, kind === 'watchman' ? chainMat : armorMat, 0, 0.93, 0);

  // Tassets / skirt plates
  const tassetCount = kind === 'watchman' ? 4 : 4;
  const tassetGeo = trackGeo(new THREE.BoxGeometry(0.14 * torsoScale, 0.20, 0.04));
  addMesh(bodyPivot, tassetGeo, kind === 'watchman' ? clothMat : armorMat, -0.095, 0.80, 0.105, -0.14, 0, -0.06);
  addMesh(bodyPivot, tassetGeo, kind === 'watchman' ? clothMat : armorMat, 0.095, 0.80, 0.105, -0.14, 0, 0.06);
  addMesh(bodyPivot, tassetGeo, kind === 'watchman' ? clothMat : armorMat, -0.095, 0.80, -0.105, 0.14, 0, -0.06);
  addMesh(bodyPivot, tassetGeo, kind === 'watchman' ? clothMat : armorMat, 0.095, 0.80, -0.105, 0.14, 0, 0.06);
  if (tassetCount && kind === 'royal') {
    const tTrimGeo = trackGeo(new THREE.BoxGeometry(0.155 * torsoScale, 0.03, 0.048));
    addMesh(bodyPivot, tTrimGeo, trimMat, -0.095, 0.71, 0.118, -0.14, 0, -0.06);
    addMesh(bodyPivot, tTrimGeo, trimMat, 0.095, 0.71, 0.118, -0.14, 0, 0.06);
  }

  // Waist belt & buckle
  const beltGeo = trackGeo(new THREE.BoxGeometry(0.35 * torsoScale, 0.07, 0.24 * torsoScale));
  addMesh(bodyPivot, beltGeo, darkLeatherMat, 0, 0.96, 0);
  const buckleGeo = trackGeo(new THREE.BoxGeometry(0.08, 0.08, 0.04));
  addMesh(bodyPivot, buckleGeo, kind === 'royal' ? trimMat : secondaryMat, 0, 0.96, 0.125 * torsoScale);

  // Torso / Chest / Breastplate
  const chestGeo = trackGeo(new THREE.BoxGeometry(0.37 * torsoScale, 0.42, 0.24 * torsoScale));
  addMesh(bodyPivot, chestGeo, armorMat, 0, 1.20, 0);

  // Chest detail per archetype
  if (kind === 'watchman') {
    // Crossed leather strap
    const strapGeo = trackGeo(new THREE.BoxGeometry(0.055, 0.50, 0.025));
    addMesh(bodyPivot, strapGeo, darkLeatherMat, 0, 1.21, 0.125, 0, 0, 0.55);
    // Chainmail under-collar
    const gorgetGeo = trackGeo(new THREE.CylinderGeometry(0.13, 0.18, 0.07, 12));
    addMesh(bodyPivot, gorgetGeo, chainMat, 0, 1.41, 0);
  } else if (kind === 'peacekeeper') {
    // Sculpted silver breastplate ridge & blue surcoat stripe
    const plateFrontGeo = trackGeo(new THREE.BoxGeometry(0.30, 0.30, 0.06));
    addMesh(bodyPivot, plateFrontGeo, secondaryMat, 0, 1.23, 0.115);
    const chevronGeo = trackGeo(new THREE.BoxGeometry(0.09, 0.26, 0.02));
    addMesh(bodyPivot, chevronGeo, armorMat, 0, 1.22, 0.15);
    const gorgetGeo = trackGeo(new THREE.CylinderGeometry(0.12, 0.17, 0.08, 12));
    addMesh(bodyPivot, gorgetGeo, secondaryMat, 0, 1.41, 0);

    // Waist lantern bulb (emissive ONLY — ZERO PointLight!)
    const lanternGroup = new THREE.Group();
    lanternGroup.name = 'waistLantern';
    lanternGroup.position.set(0.20, 0.87, 0.09);
    const lCapTop = trackGeo(new THREE.ConeGeometry(0.055, 0.05, 6));
    addMesh(lanternGroup, lCapTop, secondaryMat, 0, 0.09, 0);
    const lBulb = trackGeo(new THREE.CylinderGeometry(0.036, 0.032, 0.085, 8));
    addMesh(lanternGroup, lBulb, lanternBulbMat, 0, 0.03, 0);
    const lBase = trackGeo(new THREE.CylinderGeometry(0.048, 0.042, 0.025, 6));
    addMesh(lanternGroup, lBase, secondaryMat, 0, -0.02, 0);
    const lRing = trackGeo(new THREE.TorusGeometry(0.02, 0.006, 6, 10));
    addMesh(lanternGroup, lRing, secondaryMat, 0, 0.125, 0);
    bodyPivot.add(lanternGroup);
  } else {
    // Royal sculpted cuirass with gold trim & sternum ridge
    const breastGeo = trackGeo(new THREE.BoxGeometry(0.35, 0.32, 0.07));
    addMesh(bodyPivot, breastGeo, armorMat, 0, 1.23, 0.12);
    const trimV = trackGeo(new THREE.BoxGeometry(0.04, 0.34, 0.025));
    addMesh(bodyPivot, trimV, trimMat, 0, 1.22, 0.155);
    const trimTop = trackGeo(new THREE.BoxGeometry(0.37, 0.038, 0.27));
    addMesh(bodyPivot, trimTop, trimMat, 0, 1.38, 0);
    const trimBot = trackGeo(new THREE.BoxGeometry(0.35, 0.035, 0.25));
    addMesh(bodyPivot, trimBot, trimMat, 0, 1.03, 0);
    const gorgetGeo = trackGeo(new THREE.CylinderGeometry(0.14, 0.19, 0.09, 12));
    addMesh(bodyPivot, gorgetGeo, trimMat, 0, 1.42, 0);
  }

  // -------------------------------------------------------------------------
  // Head & Helmets (pivoted at neck base)
  // -------------------------------------------------------------------------
  const head = new THREE.Group();
  head.name = 'head';
  head.position.set(0, 1.44, 0);
  bodyPivot.add(head);

  const neckGeo = trackGeo(new THREE.CylinderGeometry(0.068, 0.08, 0.09, 10));
  addMesh(head, neckGeo, kind === 'watchman' ? skinMat : chainMat, 0, 0.03, 0);

  const skullGeo = trackGeo(new THREE.BoxGeometry(0.20, 0.22, 0.21));
  addMesh(head, skullGeo, skinMat, 0, 0.17, 0.01);

  if (kind === 'watchman') {
    // Eyes
    const eyeGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.018, 0.015));
    addMesh(head, eyeGeo, eyeMat, -0.045, 0.18, 0.115);
    addMesh(head, eyeGeo, eyeMat, 0.045, 0.18, 0.115);

    // Classic iron kettle helm (wide sloping brim + rounded dome)
    const domeGeo = trackGeo(new THREE.SphereGeometry(0.135, 14, 10, 0, TWO_PI, 0, Math.PI * 0.56));
    addMesh(head, domeGeo, secondaryMat, 0, 0.22, 0);
    const brimGeo = trackGeo(new THREE.ConeGeometry(0.24, 0.09, 16, 1, true));
    const brimMat = secondaryMat.clone();
    brimMat.side = THREE.DoubleSide;
    trackMat(brimMat);
    addMesh(head, brimGeo, brimMat, 0, 0.23, 0);
    const helmRimGeo = trackGeo(new THREE.TorusGeometry(0.235, 0.012, 6, 18));
    addMesh(head, helmRimGeo, secondaryMat, 0, 0.185, 0, Math.PI * 0.5, 0, 0);
    // Chin strap
    const chinGeo = trackGeo(new THREE.BoxGeometry(0.022, 0.14, 0.02));
    addMesh(head, chinGeo, darkLeatherMat, -0.10, 0.14, 0.03, 0, 0, 0.15);
    addMesh(head, chinGeo, darkLeatherMat, 0.10, 0.14, 0.03, 0, 0, -0.15);
  } else if (kind === 'peacekeeper') {
    // Eyes visible beneath brow guard
    const eyeGeo = trackGeo(new THREE.BoxGeometry(0.026, 0.018, 0.015));
    addMesh(head, eyeGeo, eyeMat, -0.045, 0.175, 0.115);
    addMesh(head, eyeGeo, eyeMat, 0.045, 0.175, 0.115);

    // Plumed steel helm
    const helmGeo = trackGeo(new THREE.SphereGeometry(0.138, 16, 12, 0, TWO_PI, 0, Math.PI * 0.62));
    addMesh(head, helmGeo, secondaryMat, 0, 0.21, 0);
    const bandGeo = trackGeo(new THREE.TorusGeometry(0.138, 0.014, 6, 18));
    addMesh(head, bandGeo, armorMat, 0, 0.205, 0, Math.PI * 0.5, 0, 0);
    const cheekGeo = trackGeo(new THREE.BoxGeometry(0.03, 0.13, 0.12));
    addMesh(head, cheekGeo, secondaryMat, -0.11, 0.135, 0.03);
    addMesh(head, cheekGeo, secondaryMat, 0.11, 0.135, 0.03);
    const noseBarGeo = trackGeo(new THREE.BoxGeometry(0.024, 0.10, 0.025));
    addMesh(head, noseBarGeo, secondaryMat, 0, 0.17, 0.125);
    // Steel crest & royal blue plume
    const crestGeo = trackGeo(new THREE.BoxGeometry(0.035, 0.06, 0.18));
    addMesh(head, crestGeo, secondaryMat, 0, 0.345, -0.01);
    const plumeMat = trackMat(new THREE.MeshPhysicalMaterial({
      color: 0x2665c4,
      roughness: 0.78,
      metalness: 0.0,
      sheen: 0.65,
      sheenColor: new THREE.Color(0x88b8ff),
    }));
    const plumeGeo = trackGeo(new THREE.SphereGeometry(0.055, 10, 8));
    const plume = addMesh(head, plumeGeo, plumeMat, 0, 0.40, -0.04);
    plume.scale.set(0.65, 1.35, 2.3);
    const plumeTail = addMesh(head, trackGeo(new THREE.ConeGeometry(0.055, 0.20, 8)), plumeMat, 0, 0.34, -0.18, -1.05, 0, 0);
    plumeTail.scale.set(0.75, 1, 1);
  } else {
    // Royal visored knight helmet with gold trim & crimson crest
    const helmGeo = trackGeo(new THREE.BoxGeometry(0.24, 0.25, 0.26));
    addMesh(head, helmGeo, armorMat, 0, 0.18, 0.01);
    const crownDome = trackGeo(new THREE.SphereGeometry(0.142, 16, 10, 0, TWO_PI, 0, Math.PI * 0.55));
    addMesh(head, crownDome, armorMat, 0, 0.25, 0);
    // Pointed visor beak
    const visorGeo = trackGeo(new THREE.ConeGeometry(0.125, 0.16, 4));
    addMesh(head, visorGeo, secondaryMat, 0, 0.165, 0.14, Math.PI * 0.5, Math.PI * 0.25, 0);
    // Dark eye slit
    const slitGeo = trackGeo(new THREE.BoxGeometry(0.17, 0.022, 0.02));
    addMesh(head, slitGeo, eyeMat, 0, 0.195, 0.142);
    // Gold brow band & crest
    const gBand = trackGeo(new THREE.BoxGeometry(0.255, 0.028, 0.275));
    addMesh(head, gBand, trimMat, 0, 0.245, 0.01);
    const crestFin = trackGeo(new THREE.BoxGeometry(0.032, 0.08, 0.24));
    addMesh(head, crestFin, trimMat, 0, 0.37, -0.01);
    const royalPlume = addMesh(head, trackGeo(new THREE.ConeGeometry(0.06, 0.26, 8)), clothMat, 0, 0.38, -0.17, -1.15, 0, 0);
    royalPlume.scale.set(0.6, 1, 1.2);
  }

  // -------------------------------------------------------------------------
  // Arms & Pauldrons (pivoted at shoulder sockets)
  // -------------------------------------------------------------------------
  const shoulderX = 0.25 * torsoScale;
  const shoulderY = 1.35;

  function buildArm(side) {
    const sign = side === 'L' ? 1 : -1;
    const arm = new THREE.Group();
    arm.name = side === 'L' ? 'armL' : 'armR';
    arm.position.set(sign * shoulderX, shoulderY, 0);
    bodyPivot.add(arm);

    // Pauldron
    const pRadius = kind === 'royal' ? 0.115 : (kind === 'peacekeeper' ? 0.098 : 0.082);
    const pauldronGeo = trackGeo(new THREE.SphereGeometry(pRadius, 12, 8, 0, TWO_PI, 0, Math.PI * 0.6));
    addMesh(arm, pauldronGeo, kind === 'watchman' ? secondaryMat : armorMat, sign * 0.015, 0.02, 0, 0, 0, -sign * 0.32);
    if (kind === 'royal') {
      const pTrim = trackGeo(new THREE.TorusGeometry(pRadius * 0.98, 0.012, 6, 14));
      addMesh(arm, pTrim, trimMat, sign * 0.015, -0.01, 0, Math.PI * 0.5, 0, -sign * 0.32);
    }

    // Upper arm
    const upperGeo = trackGeo(new THREE.CylinderGeometry(0.058, 0.052, 0.28, 10));
    addMesh(arm, upperGeo, kind === 'royal' ? armorMat : chainMat, sign * 0.02, -0.13, 0);

    // Elbow cop
    const elbowGeo = trackGeo(new THREE.SphereGeometry(0.058, 8, 8));
    addMesh(arm, elbowGeo, secondaryMat, sign * 0.02, -0.28, 0);

    // Forearm / Vambrace
    const foreGeo = trackGeo(new THREE.CylinderGeometry(0.054, 0.044, 0.25, 10));
    addMesh(arm, foreGeo, kind === 'watchman' ? darkLeatherMat : secondaryMat, sign * 0.02, -0.41, 0.02, -0.12, 0, 0);

    // Gauntlet / Hand
    const handGeo = trackGeo(new THREE.BoxGeometry(0.075, 0.085, 0.08));
    addMesh(arm, handGeo, kind === 'watchman' ? skinMat : (kind === 'royal' ? trimMat : secondaryMat), sign * 0.02, -0.56, 0.04);

    return arm;
  }

  const armL = buildArm('L');
  const armR = buildArm('R');

  // -------------------------------------------------------------------------
  // Legs & Boots (pivoted at hip sockets, resting on y = 0)
  // -------------------------------------------------------------------------
  const hipX = 0.105 * torsoScale;
  const hipY = 0.88;

  function buildLeg(side) {
    const sign = side === 'L' ? 1 : -1;
    const leg = new THREE.Group();
    leg.name = side === 'L' ? 'legL' : 'legR';
    leg.position.set(sign * hipX, hipY, 0);
    bodyPivot.add(leg);

    const thighGeo = trackGeo(new THREE.CylinderGeometry(0.078, 0.064, 0.42, 10));
    addMesh(leg, thighGeo, kind === 'royal' ? armorMat : clothMat, 0, -0.21, 0);

    const kneeGeo = trackGeo(new THREE.SphereGeometry(0.066, 8, 8));
    addMesh(leg, kneeGeo, kind === 'watchman' ? darkLeatherMat : secondaryMat, 0, -0.43, 0.012);

    const shinGeo = trackGeo(new THREE.CylinderGeometry(0.064, 0.052, 0.37, 10));
    addMesh(leg, shinGeo, kind === 'watchman' ? darkLeatherMat : (kind === 'royal' ? armorMat : secondaryMat), 0, -0.62, 0);

    // Boot / Sabaton resting cleanly at local y = -0.88 (world y = 0)
    const bootGeo = trackGeo(new THREE.BoxGeometry(0.11, 0.10, 0.21));
    addMesh(leg, bootGeo, kind === 'royal' ? secondaryMat : darkLeatherMat, 0, -0.83, 0.045);

    if (kind === 'royal') {
      const kneeTrim = trackGeo(new THREE.TorusGeometry(0.064, 0.009, 6, 12));
      addMesh(leg, kneeTrim, trimMat, 0, -0.43, 0.012, Math.PI * 0.5, 0, 0);
    }
    return leg;
  }

  const legL = buildLeg('L');
  const legR = buildLeg('R');

  // -------------------------------------------------------------------------
  // Weapon (attached to armR hand)
  // -------------------------------------------------------------------------
  const weapon = new THREE.Group();
  weapon.name = 'weapon';
  weapon.position.set(-0.02, -0.57, 0.07);
  weapon.rotation.set(Math.PI * 0.44, 0, 0);
  armR.add(weapon);

  if (kind === 'watchman') {
    // Iron broadsword
    addMesh(weapon, trackGeo(new THREE.CylinderGeometry(0.016, 0.018, 0.18, 8)), darkLeatherMat, 0, -0.04, 0);
    addMesh(weapon, trackGeo(new THREE.SphereGeometry(0.028, 8, 8)), secondaryMat, 0, -0.14, 0);
    addMesh(weapon, trackGeo(new THREE.BoxGeometry(0.20, 0.026, 0.042)), secondaryMat, 0, 0.06, 0);
    addMesh(weapon, trackGeo(new THREE.BoxGeometry(0.056, 0.68, 0.016)), bladeMat, 0, 0.41, 0);
    addMesh(weapon, trackGeo(new THREE.ConeGeometry(0.039, 0.12, 4)), bladeMat, 0, 0.80, 0, 0, Math.PI * 0.25, 0);
  } else if (kind === 'peacekeeper') {
    // Tall steel halberd / spear
    weapon.position.set(-0.02, -0.55, 0.06);
    weapon.rotation.set(Math.PI * 0.18, 0, 0);
    addMesh(weapon, trackGeo(new THREE.CylinderGeometry(0.02, 0.022, 2.05, 8)), woodMat, 0, 0.45, 0);
    addMesh(weapon, trackGeo(new THREE.CylinderGeometry(0.026, 0.026, 0.14, 8)), secondaryMat, 0, 1.38, 0);
    // Spear tip
    const tip = addMesh(weapon, trackGeo(new THREE.ConeGeometry(0.042, 0.28, 4)), bladeMat, 0, 1.58, 0, 0, Math.PI * 0.25, 0);
    tip.scale.set(0.42, 1, 1.15);
    // Halberd axe blade
    const axe = addMesh(weapon, trackGeo(new THREE.BoxGeometry(0.016, 0.22, 0.17)), bladeMat, 0, 1.35, 0.09);
    axe.rotation.x = 0.18;
    // Counter spike
    addMesh(weapon, trackGeo(new THREE.ConeGeometry(0.022, 0.11, 4)), bladeMat, 0, 1.36, -0.08, -Math.PI * 0.5, 0, 0);
  } else {
    // Royal greatsword with gold crossguard & fuller
    addMesh(weapon, trackGeo(new THREE.CylinderGeometry(0.018, 0.02, 0.28, 8)), darkLeatherMat, 0, -0.08, 0);
    addMesh(weapon, trackGeo(new THREE.OctahedronGeometry(0.036)), trimMat, 0, -0.24, 0);
    addMesh(weapon, trackGeo(new THREE.BoxGeometry(0.32, 0.034, 0.052)), trimMat, 0, 0.07, 0);
    addMesh(weapon, trackGeo(new THREE.BoxGeometry(0.075, 0.96, 0.020)), bladeMat, 0, 0.56, 0);
    addMesh(weapon, trackGeo(new THREE.BoxGeometry(0.022, 0.72, 0.024)), trimMat, 0, 0.44, 0);
    const tip = addMesh(weapon, trackGeo(new THREE.ConeGeometry(0.052, 0.18, 4)), bladeMat, 0, 1.12, 0, 0, Math.PI * 0.25, 0);
    tip.scale.set(1, 1, 0.32);
  }

  // -------------------------------------------------------------------------
  // Shield (attached to armL)
  // -------------------------------------------------------------------------
  let shield = null;
  if (kind === 'watchman') {
    shield = new THREE.Group();
    shield.name = 'shield';
    shield.position.set(0.09, -0.40, 0.07);
    shield.rotation.set(0, Math.PI * 0.5, 0);
    armL.add(shield);

    const discGeo = trackGeo(new THREE.CylinderGeometry(0.28, 0.28, 0.038, 18));
    addMesh(shield, discGeo, woodMat, 0, 0, 0, Math.PI * 0.5, 0, 0);
    const rimGeo = trackGeo(new THREE.TorusGeometry(0.28, 0.02, 8, 22));
    addMesh(shield, rimGeo, secondaryMat, 0, 0, 0);
    const bossGeo = trackGeo(new THREE.SphereGeometry(0.068, 10, 8, 0, TWO_PI, 0, Math.PI * 0.55));
    addMesh(shield, bossGeo, secondaryMat, 0, 0, 0.015, Math.PI * 0.5, 0, 0);
  } else if (kind === 'royal') {
    shield = new THREE.Group();
    shield.name = 'shield';
    shield.position.set(0.11, -0.36, 0.11);
    shield.rotation.set(0, Math.PI * 0.38, 0);
    armL.add(shield);

    const towerMat = trackMat(new THREE.MeshPhysicalMaterial({
      map: tex.emblem.map,
      roughnessMap: tex.emblem.roughnessMap,
      bumpMap: tex.emblem.bumpMap,
      bumpScale: 0.02,
      roughness: 0.32,
      metalness: 0.65,
      clearcoat: 0.5,
      clearcoatRoughness: 0.2,
    }));
    addMesh(shield, trackGeo(new THREE.BoxGeometry(0.46, 0.86, 0.045)), towerMat, 0, -0.02, 0);
    addMesh(shield, trackGeo(new THREE.BoxGeometry(0.49, 0.04, 0.058)), trimMat, 0, 0.41, 0);
    addMesh(shield, trackGeo(new THREE.BoxGeometry(0.49, 0.04, 0.058)), trimMat, 0, -0.45, 0);
  }

  // -------------------------------------------------------------------------
  // Cape / Surcoat tail (articulated segments for flowing motion)
  // -------------------------------------------------------------------------
  let cape = null;
  let capeSeg1 = null;
  let capeSeg2 = null;

  if (kind === 'royal') {
    cape = new THREE.Group();
    cape.name = 'cape';
    cape.position.set(0, 1.38, -0.145);
    bodyPivot.add(cape);

    // Gold clasp medallions
    addMesh(cape, trackGeo(new THREE.SphereGeometry(0.032, 8, 8)), trimMat, -0.14, 0, 0.02);
    addMesh(cape, trackGeo(new THREE.SphereGeometry(0.032, 8, 8)), trimMat, 0.14, 0, 0.02);

    const topGeo = trackGeo(new THREE.BoxGeometry(0.40, 0.42, 0.02));
    addMesh(cape, topGeo, capeMat, 0, -0.21, -0.01);

    capeSeg1 = new THREE.Group();
    capeSeg1.position.set(0, -0.42, -0.01);
    cape.add(capeSeg1);
    addMesh(capeSeg1, trackGeo(new THREE.BoxGeometry(0.46, 0.42, 0.018)), capeMat, 0, -0.21, 0);

    capeSeg2 = new THREE.Group();
    capeSeg2.position.set(0, -0.42, 0);
    capeSeg1.add(capeSeg2);
    addMesh(capeSeg2, trackGeo(new THREE.BoxGeometry(0.52, 0.34, 0.016)), capeMat, 0, -0.17, 0);
    addMesh(capeSeg2, trackGeo(new THREE.BoxGeometry(0.53, 0.04, 0.022)), trimMat, 0, -0.32, 0);
  } else if (kind === 'peacekeeper') {
    cape = new THREE.Group();
    cape.name = 'cape';
    cape.position.set(0, 1.36, -0.135);
    bodyPivot.add(cape);

    addMesh(cape, trackGeo(new THREE.BoxGeometry(0.32, 0.34, 0.016)), capeMat, 0, -0.17, -0.005);
    capeSeg1 = new THREE.Group();
    capeSeg1.position.set(0, -0.34, -0.005);
    cape.add(capeSeg1);
    addMesh(capeSeg1, trackGeo(new THREE.BoxGeometry(0.36, 0.28, 0.014)), capeMat, 0, -0.14, 0);
  }

  // -------------------------------------------------------------------------
  // Animation controller — ZERO per-frame allocations
  // -------------------------------------------------------------------------
  const weaponBaseRotX = kind === 'peacekeeper' ? Math.PI * 0.18 : Math.PI * 0.44;
  const isHeavy = kind === 'royal';
  const isPolearm = kind === 'peacekeeper';

  function setAnim(mode = 'idle', time = 0) {
    // Reset baseline transforms cleanly
    bodyPivot.position.y = 0;
    bodyPivot.rotation.x = 0;
    bodyPivot.rotation.z = 0;
    head.rotation.x = 0;
    head.rotation.y = 0;
    head.rotation.z = 0;
    armL.rotation.x = 0;
    armL.rotation.y = 0;
    armL.rotation.z = 0;
    armR.rotation.x = 0;
    armR.rotation.y = 0;
    armR.rotation.z = 0;
    legL.rotation.x = 0;
    legR.rotation.x = 0;
    weapon.rotation.x = weaponBaseRotX;

    let capeLift = 0.08;
    let capeWave = 0.04;
    let capeFreq = 1.8;

    if (mode === 'walk' || mode === 'patrol' || mode === 'march') {
      const freq = mode === 'march' ? 5.6 : 4.2;
      const amp = mode === 'march' ? 0.52 : 0.42;
      const phase = time * freq;
      const s = Math.sin(phase);
      const bob = Math.abs(Math.sin(phase)) * 0.032;

      bodyPivot.position.y = bob;
      bodyPivot.rotation.x = mode === 'march' ? 0.04 : 0.025;
      bodyPivot.rotation.z = Math.cos(phase) * 0.022;

      legL.rotation.x = s * amp;
      legR.rotation.x = -s * amp;
      armL.rotation.x = -s * (amp * (shield ? 0.35 : 0.65));
      armR.rotation.x = isPolearm ? -0.25 + s * 0.14 : s * (amp * 0.6);
      head.rotation.y = Math.sin(time * 0.9) * 0.08;

      capeLift = 0.22;
      capeWave = 0.10;
      capeFreq = freq;
    } else if (mode === 'run') {
      const phase = time * 8.6;
      const s = Math.sin(phase);
      bodyPivot.position.y = Math.abs(Math.sin(phase)) * 0.055;
      bodyPivot.rotation.x = 0.14;
      legL.rotation.x = s * 0.78;
      legR.rotation.x = -s * 0.78;
      armL.rotation.x = shield ? -0.35 - s * 0.2 : -s * 0.72;
      armR.rotation.x = isPolearm ? -0.55 + s * 0.22 : s * 0.72;

      capeLift = 0.52;
      capeWave = 0.18;
      capeFreq = 9.0;
    } else if (mode === 'attack') {
      const cycle = (time * (isHeavy ? 2.4 : 3.2)) % 1.0;
      let swing = 0;
      if (cycle < 0.35) {
        // Wind-up
        swing = -(cycle / 0.35) * 1.45;
      } else if (cycle < 0.58) {
        // Strike down
        const t = (cycle - 0.35) / 0.23;
        swing = -1.45 + t * 2.55;
      } else {
        // Recover
        const t = (cycle - 0.58) / 0.42;
        swing = 1.10 * (1.0 - t);
      }
      bodyPivot.rotation.x = 0.08 + swing * 0.08;
      armR.rotation.x = -0.35 + swing;
      armR.rotation.z = isPolearm ? 0 : -0.18;
      armL.rotation.x = shield ? -0.55 : -0.25;
      legL.rotation.x = -0.22;
      legR.rotation.x = 0.22;
      weapon.rotation.x = weaponBaseRotX + (cycle > 0.35 && cycle < 0.65 ? 0.22 : 0);

      capeLift = 0.30;
      capeWave = 0.14;
      capeFreq = 5.0;
    } else if (mode === 'guard' || mode === 'alert') {
      const breathe = Math.sin(time * 2.8) * 0.015;
      bodyPivot.position.y = breathe;
      bodyPivot.rotation.x = 0.04;
      armL.rotation.x = shield ? -0.68 : -0.35;
      armL.rotation.y = shield ? 0.35 : 0;
      armR.rotation.x = isPolearm ? -0.42 : -0.38;
      legL.rotation.x = -0.14;
      legR.rotation.x = 0.14;
      head.rotation.y = mode === 'alert' ? Math.sin(time * 2.2) * 0.32 : 0;

      capeLift = 0.12;
      capeWave = 0.06;
    } else if (mode === 'shield_wall') {
      const brace = Math.sin(time * 2.2) * 0.01;
      bodyPivot.position.y = -0.05 + brace;
      bodyPivot.rotation.x = 0.1;
      armL.rotation.x = -0.95;
      armL.rotation.y = 0.42;
      armR.rotation.x = isPolearm ? -0.78 : -0.48;
      armR.rotation.z = isPolearm ? 0 : -0.14;
      legL.rotation.x = -0.28;
      legR.rotation.x = 0.28;
      head.rotation.x = -0.04;
      capeLift = 0.14;
      capeWave = 0.05;
    } else if (mode === 'salute') {
      bodyPivot.position.y = Math.sin(time * 1.8) * 0.008;
      armR.rotation.x = -1.15;
      armR.rotation.z = 0.48;
      armL.rotation.x = shield ? -0.2 : 0;
      head.rotation.x = -0.06;
      capeLift = 0.09;
      capeWave = 0.04;
    } else {
      // Idle breathing & subtle head scan
      const breathe = Math.sin(time * 2.0);
      bodyPivot.position.y = breathe * 0.012;
      armR.rotation.x = isPolearm ? -0.08 + breathe * 0.02 : breathe * 0.03;
      armL.rotation.x = -breathe * 0.025;
      head.rotation.y = Math.sin(time * 0.65) * 0.12;
      head.rotation.x = Math.sin(time * 1.1) * 0.03;
    }

    if (cape) {
      const w1 = Math.sin(time * capeFreq) * capeWave;
      const w2 = Math.sin(time * capeFreq - 1.1) * (capeWave * 1.35);
      cape.rotation.x = capeLift + w1 * 0.45;
      if (capeSeg1) capeSeg1.rotation.x = 0.06 + w1;
      if (capeSeg2) capeSeg2.rotation.x = 0.08 + w2;
    }
  }

  let veteran = false;
  function setVeteran(isVet) {
    veteran = !!isVet;
    if (cape && cape.material?.emissive) {
      cape.material.emissive.setHex(veteran ? 0x6b4b0a : 0x000000);
      cape.material.emissiveIntensity = veteran ? 0.45 : 0;
    }
    if (head) {
      head.traverse((n) => {
        if (n.isMesh && n.material && 'metalness' in n.material && n.material.metalness > 0.5) {
          n.material.emissive?.setHex?.(veteran ? 0x8a6416 : 0x000000);
          if ('emissiveIntensity' in n.material) n.material.emissiveIntensity = veteran ? 0.3 : 0;
        }
      });
    }
  }

  // Initialize in idle pose
  setAnim('idle', 0);

  let disposed = false;
  function dispose() {
    if (disposed) return;
    disposed = true;
    for (let i = 0; i < geometries.length; i++) {
      geometries[i].dispose();
    }
    for (let i = 0; i < materials.length; i++) {
      materials[i].dispose();
    }
    releaseTextures(kind);
  }

  return {
    root,
    head,
    armR,
    armL,
    legL,
    legR,
    cape,
    weapon,
    shield,
    setAnim,
    setVeteran,
    dispose,
  };
}
