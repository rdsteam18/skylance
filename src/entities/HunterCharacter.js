// src/entities/HunterCharacter.js  (Three.js r180)
// "Kestrel": an original 1.78 m hunter with a procedural rig, textures and animation.
//
// CONVENTIONS
//  - The character faces +Z; its left side is +X. `group.position.y` is the support height.
//  - The game owns group position and heading. Keep group scale uniform.
//  - All state vectors and IK targets are WORLD space.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { applyTwoBoneIK, setWorldQuaternion } from './IKSolver.js';

const PI = Math.PI;
const TAU = PI * 2;
const ANKLE_H = 0.09;          // ankle joint height above the sole
const PELVIS_H = 0.97;         // rest pelvis height (keeps a slight knee bend)

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const lerp = (a, b, t) => a + (b - a) * t;
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const damp = (cur, target, rate, dt) => lerp(cur, target, 1 - Math.exp(-rate * dt));

// ---------------------------------------------------------------- joints
const JOINTS = [
  // name, parent, x, y, z
  ['root', null, 0, 0, 0],
  ['pelvis', 'root', 0, PELVIS_H, 0],
  ['spineLower', 'pelvis', 0, 0.08, 0],
  ['spineUpper', 'spineLower', 0, 0.12, 0],
  ['chest', 'spineUpper', 0, 0.13, 0],
  ['neck', 'chest', 0, 0.22, 0],
  ['head', 'neck', 0, 0.09, 0],
  ['clavicleL', 'chest', 0.03, 0.16, 0],
  ['upperArmL', 'clavicleL', 0.165, 0, 0],
  ['forearmL', 'upperArmL', 0, -0.29, 0],
  ['handL', 'forearmL', 0, -0.26, 0],
  ['clavicleR', 'chest', -0.03, 0.16, 0],
  ['upperArmR', 'clavicleR', -0.165, 0, 0],
  ['forearmR', 'upperArmR', 0, -0.29, 0],
  ['handR', 'forearmR', 0, -0.26, 0],
  ['thighL', 'pelvis', 0.095, -0.04, 0],
  ['shinL', 'thighL', 0, -0.43, 0],
  ['footL', 'shinL', 0, -0.41, 0],
  ['toeL', 'footL', 0, -0.055, 0.13],
  ['thighR', 'pelvis', -0.095, -0.04, 0],
  ['shinR', 'thighR', 0, -0.43, 0],
  ['footR', 'shinR', 0, -0.41, 0],
  ['toeR', 'footR', 0, -0.055, 0.13],
];
const J = {};
JOINTS.forEach((j, i) => { J[j[0]] = i; });
const N = JOINTS.length;

const MODE_ALIAS = { ATTACK_COMBO_1_2_3: 'ATTACK_COMBO_1' };
const SEATED = { MOUNT_HORSE: 1, RIDE_HORSE: 1, ENTER_CAR: 1, DRIVE_CAR: 1, RIDE_BIKE: 1 };
const COMBAT = { ATTACK_COMBO_1: 1, ATTACK_COMBO_2: 1, ATTACK_COMBO_3: 1, PARRY_STANCE: 1 };
const ATTACK_TIME = [0.45, 0.45, 0.7];
const ATTACK_MODES = ['ATTACK_COMBO_1', 'ATTACK_COMBO_2', 'ATTACK_COMBO_3'];
const EMOTE_TIME = { WAVE: 2.4, WEAPON_INSPECT: 3.2, VICTORY_POSE: 2.6, SIT_REST: Infinity };

// ---------------------------------------------------------------- procedural PBR textures
function hash(x, y, s) {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(s, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967295;
}
// Tileable value noise: u,v in [0,1), `f` cells per tile.
function noise(u, v, f, seed) {
  const x = u * f, y = v * f;
  const xi = Math.floor(x), yi = Math.floor(y);
  const tx = smooth(x - xi), ty = smooth(y - yi);
  const x0 = ((xi % f) + f) % f, y0 = ((yi % f) + f) % f;
  const x1 = (x0 + 1) % f, y1 = (y0 + 1) % f;
  return lerp(
    lerp(hash(x0, y0, seed), hash(x1, y0, seed), tx),
    lerp(hash(x0, y1, seed), hash(x1, y1, seed), tx), ty);
}
const fbm = (u, v, f, s) =>
  noise(u, v, f, s) * 0.57 + noise(u, v, f * 2, s + 1) * 0.29 + noise(u, v, f * 4, s + 2) * 0.14;

function dataTexture(data, size, srgb, rx, ry) {
  const t = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(rx, ry);
  t.magFilter = THREE.LinearFilter;
  t.minFilter = THREE.LinearMipmapLinearFilter;
  t.generateMipmaps = true;
  t.anisotropy = 4;
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.needsUpdate = true;
  return t;
}

// sample(u,v,out) fills out = [r,g,b, height, roughness, metalness, ao] in 0..1
function bakeMaps(size, sample, bump, rx = 1, ry = 1) {
  const albedo = new Uint8Array(size * size * 4);
  const normal = new Uint8Array(size * size * 4);
  const orm = new Uint8Array(size * size * 4);   // R = AO, G = roughness, B = metalness
  const height = new Float32Array(size * size);
  const s = [0, 0, 0, 0, 0, 0, 0];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      sample(x / size, y / size, s);
      const i = y * size + x, p = i * 4;
      albedo[p] = s[0] * 255; albedo[p + 1] = s[1] * 255; albedo[p + 2] = s[2] * 255; albedo[p + 3] = 255;
      height[i] = s[3];
      orm[p] = s[6] * 255; orm[p + 1] = s[4] * 255; orm[p + 2] = s[5] * 255; orm[p + 3] = 255;
    }
  }
  const k = bump * size / 256;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const xl = (x + size - 1) % size, xr = (x + 1) % size;
      const yd = (y + size - 1) % size, yu = (y + 1) % size;
      const nx = (height[y * size + xl] - height[y * size + xr]) * k;
      const ny = (height[yd * size + x] - height[yu * size + x]) * k;
      const l = Math.hypot(nx, ny, 1);
      const p = (y * size + x) * 4;
      normal[p] = (nx / l * 0.5 + 0.5) * 255;
      normal[p + 1] = (ny / l * 0.5 + 0.5) * 255;
      normal[p + 2] = (1 / l * 0.5 + 0.5) * 255;
      normal[p + 3] = 255;
    }
  }
  return {
    map: dataTexture(albedo, size, true, rx, ry),
    normalMap: dataTexture(normal, size, false, rx, ry),
    orm: dataTexture(orm, size, false, rx, ry),
  };
}

function rgb(out, hex, k) {
  out[0] = clamp(((hex >> 16) & 255) / 255 * k, 0, 1);
  out[1] = clamp(((hex >> 8) & 255) / 255 * k, 0, 1);
  out[2] = clamp((hex & 255) / 255 * k, 0, 1);
}

const RECIPES = {
  leather: (hex) => (u, v, o) => {
    const g = fbm(u, v, 24, 3), w = fbm(u, v, 5, 9);
    rgb(o, hex, 0.75 + g * 0.3 + w * 0.2);
    o[3] = g; o[4] = 0.5 + w * 0.3; o[5] = 0; o[6] = 0.75 + g * 0.25;
  },
  cloth: (hex) => (u, v, o) => {
    const weave = (Math.sin(u * TAU * 48) * Math.sin(v * TAU * 48)) * 0.5 + 0.5;
    const n = fbm(u, v, 8, 21);
    rgb(o, hex, 0.8 + weave * 0.2 + n * 0.15);
    o[3] = weave * 0.6 + n * 0.2; o[4] = 0.82 + n * 0.12; o[5] = 0; o[6] = 0.8 + weave * 0.2;
  },
  ceramic: (hex) => (u, v, o) => {
    const speck = noise(u, v, 64, 31) > 0.82 ? 0.9 : 1;
    const craze = Math.abs(fbm(u, v, 7, 41) - 0.5) < 0.008 ? 0.72 : 1;
    rgb(o, hex, speck * craze * (0.95 + fbm(u, v, 4, 5) * 0.1));
    o[3] = craze; o[4] = craze < 1 ? 0.6 : 0.3; o[5] = 0; o[6] = craze < 1 ? 0.85 : 1;
  },
  brass: () => (u, v, o) => {
    const n = fbm(u, v, 10, 51), scratch = noise(u, v * 8 % 1, 32, 57);
    rgb(o, 0xc79a4b, 0.75 + n * 0.4);
    o[3] = n * 0.5 + scratch * 0.2; o[4] = 0.25 + (1 - n) * 0.3; o[5] = 1; o[6] = 0.85 + n * 0.15;
  },
  damascus: () => (u, v, o) => {
    const warp = fbm(u, v, 4, 61) * 2.2 + fbm(u, v, 9, 67) * 0.7;
    const band = Math.sin((u * 6 + v * 2 + warp) * TAU) * 0.5 + 0.5;
    rgb(o, 0xc4cad1, 0.6 + band * 0.45);
    // roughness/metalness maps are multipliers around the material values
    o[3] = band; o[4] = 0.85 + (1 - band) * 0.15; o[5] = 1; o[6] = 0.9 + band * 0.1;
  },
};

// ---------------------------------------------------------------- geometry helpers
// Smooth tapered limb hanging along -Y from its joint, with rounded caps so
// neighbouring segments overlap and never open a gap when the joint bends.
function limbGeo(len, r0, rMid, r1, seg) {
  const pts = [];
  const cap = 5;
  for (let i = 0; i <= cap; i++) {
    const a = -PI / 2 + (i / cap) * (PI / 2);
    pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(a) * r1), -len + Math.sin(a) * r1));
  }
  for (let i = 1; i < 8; i++) {
    const t = i / 8;
    const base = lerp(r1, r0, t);
    const bulge = Math.sin(PI * t) * (rMid - (r0 + r1) / 2);
    pts.push(new THREE.Vector2(base + bulge, -len + len * t));
  }
  for (let i = 0; i <= cap; i++) {
    const a = (i / cap) * (PI / 2);
    pts.push(new THREE.Vector2(Math.max(0.0005, Math.cos(a) * r0), Math.sin(a) * r0));
  }
  return new THREE.LatheGeometry(pts, seg);
}

function latheProfile(profile, seg, start = 0, arc = TAU) {
  return new THREE.LatheGeometry(profile.map((p) => new THREE.Vector2(p[0], p[1])), seg, start, arc);
}

function extrude(points, depth, bevel, curveSegments = 8) {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0], points[0][1]);
  for (let i = 1; i < points.length; i++) {
    const p = points[i];
    if (p.length === 4) shape.quadraticCurveTo(p[0], p[1], p[2], p[3]);
    else shape.lineTo(p[0], p[1]);
  }
  const g = new THREE.ExtrudeGeometry(shape, {
    depth, curveSegments, bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2,
  });
  g.translate(0, 0, -depth / 2);
  return g;
}

// ---------------------------------------------------------------- scratch (no per-frame objects)
const _v1 = new THREE.Vector3(), _v2 = new THREE.Vector3(), _v3 = new THREE.Vector3();
const _pole = new THREE.Vector3(), _target = new THREE.Vector3(), _offset = new THREE.Vector3();
const _footL = new THREE.Vector3(), _footR = new THREE.Vector3();
const _anchor = new THREE.Vector3(), _segA = new THREE.Vector3(), _segB = new THREE.Vector3();
const _q1 = new THREE.Quaternion(), _q2 = new THREE.Quaternion(), _gq = new THREE.Quaternion();
const _qFootL = new THREE.Quaternion(), _qFootR = new THREE.Quaternion();
const _euler = new THREE.Euler();
const UP = new THREE.Vector3(0, 1, 0);

export class HunterCharacter {
  /**
   * @param {object} opts
   * @param {THREE.Texture} [opts.envMap]  PMREM-filtered environment
   * @param {'low'|'medium'|'high'} [opts.qualityTier]
   * @param {(x:number,z:number)=>number} [opts.getGroundHeight] fallback ground query
   * @param {number} [opts.visorColor]  0x49e6ff (cyan) or 0xffb347 (amber)
   */
  constructor({ envMap = null, qualityTier = 'high', getGroundHeight = null, visorColor = 0x49e6ff } = {}) {
    this.group = new THREE.Group();
    this.group.name = 'Kestrel';
    this.envMap = envMap;
    this.getGroundHeight = getGroundHeight;
    this.tier = qualityTier;
    this._seg = qualityTier === 'low' ? 10 : qualityTier === 'medium' ? 16 : 24;
    this._texSize = qualityTier === 'low' ? 128 : qualityTier === 'medium' ? 256 : 512;
    this._textures = [];
    this._materials = [];
    this._geometries = [];
    this._parts = new Map();   // build time only

    this._buildSkeleton();
    this._buildMaterials(visorColor);
    this._buildBody();
    this._buildMask();
    this._buildHands();
    this._buildGear();
    this._buildBlades();
    this._flushParts();
    this._buildScarf();

    // animation state
    this._pose = new Float32Array(N * 3);
    this._pelvis = new THREE.Vector3(0, PELVIS_H, 0);
    this._animQ = this.bones.map(() => new THREE.Quaternion());
    this._fromQ = this.bones.map(() => new THREE.Quaternion());
    this._animPos = new THREE.Vector3(0, PELVIS_H, 0);
    this._fromPos = new THREE.Vector3(0, PELVIS_H, 0);
    this._seatLocal = new THREE.Vector3(0, PELVIS_H, 0);
    this._seatQ = new THREE.Quaternion();
    this._mode = 'IDLE';
    this._requested = 'IDLE';
    this._modeTime = 0;
    this._blend = 1;
    this._blendDur = 0.2;
    this._time = 0;
    this._phase = 0;
    this._gait = 0;
    this._attack = -1;
    this._attackTime = 0;
    this._queued = false;
    this._emote = null;
    this._emoteTime = 0;
    this._land = 0;
    this._wasGrounded = true;
    this._seatW = 0;
    this._footW = 1;
    this._drop = 0;
    this._lookYaw = 0;
    this._lookPitch = 0;
    this._drawn = 0;
    this._curl = 0.3;
    this._flare = 0;
  }

  // ============================================================ construction
  _buildSkeleton() {
    this.bones = JOINTS.map(([name]) => { const b = new THREE.Bone(); b.name = name; return b; });
    JOINTS.forEach(([, parent, x, y, z], i) => {
      this.bones[i].position.set(x, y, z);
      (parent ? this.bones[J[parent]] : this.group).add(this.bones[i]);
    });
    this.joints = {};
    JOINTS.forEach(([name], i) => { this.joints[name] = this.bones[i]; });
  }

  _material(Type, maps, params) {
    const m = new Type({
      envMap: this.envMap,
      map: maps.map, normalMap: maps.normalMap,
      aoMap: maps.orm, roughnessMap: maps.orm, metalnessMap: maps.orm,
      roughness: 1, metalness: 1,   // maps carry the values unless overridden
      ...params,
    });
    this._materials.push(m);
    return m;
  }

  _maps(sample, bump, rx, ry, size = this._texSize) {
    const maps = bakeMaps(size, sample, bump, rx, ry);
    this._textures.push(maps.map, maps.normalMap, maps.orm);
    return maps;
  }

  _buildMaterials(visorColor) {
    const Std = THREE.MeshStandardMaterial, Phys = THREE.MeshPhysicalMaterial;
    const leather = this._maps(RECIPES.leather(0x5a3a26), 2.0, 2, 2);
    const dark = this._maps(RECIPES.leather(0x2b2420), 2.0, 2, 2);
    const cloth = this._maps(RECIPES.cloth(0x2f3a40), 1.2, 2, 2);
    const ceramic = this._maps(RECIPES.ceramic(0xe9e2d0), 0.6, 1, 1);
    const brass = this._maps(RECIPES.brass(), 0.8, 2, 2, 128);
    const steel = this._maps(RECIPES.damascus(), 0.5, 4, 4);
    const red = this._maps(RECIPES.cloth(0xb0121f), 1.0, 1, 3);

    this.mat = {
      leather: this._material(Std, leather, {}),
      dark: this._material(Std, dark, {}),
      cloth: this._material(Std, cloth, {}),
      mask: this._material(Phys, ceramic, { clearcoat: 0.9, clearcoatRoughness: 0.12, side: THREE.DoubleSide }),
      brass: this._material(Std, brass, {}),
      steel: this._material(Std, steel, { metalness: 0.94, roughness: 0.18 }),
      scarf: this._material(Phys, red, {
        side: THREE.DoubleSide, sheen: 0.6, sheenColor: new THREE.Color(0xff6a5a), sheenRoughness: 0.5,
      }),
      visor: new Std({ color: 0x07090b, emissive: visorColor, emissiveIntensity: 1.8, roughness: 0.2 }),
      vein: new Std({ color: 0x0b2a30, emissive: visorColor, emissiveIntensity: 0.6, roughness: 0.3 }),
    };
    this._materials.push(this.mat.visor, this.mat.vein);

    // Cheap translucency: add environment light arriving from behind the cloth.
    this.mat.scarf.onBeforeCompile = (shader) => {
      shader.fragmentShader = shader.fragmentShader.replace(
        '#include <lights_fragment_end>',
        `#include <lights_fragment_end>
        #ifdef USE_ENVMAP
          reflectedLight.indirectDiffuse += diffuseColor.rgb * getIBLIrradiance( -normal ) * 0.45 * RECIPROCAL_PI;
        #endif`);
    };
    this.mat.scarf.customProgramCacheKey = () => 'kestrel-scarf';
  }

  // Queue a static part; parts sharing a parent and material are merged into one draw.
  _part(parent, geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    geo.dispose();
    g.scale(sx, sy, sz);
    g.rotateX(rx); g.rotateY(ry); g.rotateZ(rz);
    g.translate(x, y, z);
    const node = typeof parent === 'string' ? this.joints[parent] : parent;
    if (!this._parts.has(node)) this._parts.set(node, new Map());
    const byMat = this._parts.get(node);
    if (!byMat.has(mat)) byMat.set(mat, []);
    byMat.get(mat).push(g);
  }

  _mesh(parent, geo, mat) {
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = this.tier !== 'low';
    m.receiveShadow = this.tier === 'high';
    this._geometries.push(geo);
    parent.add(m);
    return m;
  }

  _flushParts() {
    this._parts.forEach((byMat, node) => {
      byMat.forEach((list, mat) => {
        const geo = mergeGeometries(list, false);
        list.forEach((g) => g.dispose());
        this._mesh(node, geo, mat);
      });
    });
    this._parts.clear();
  }

  _buildBody() {
    const s = this._seg, m = this.mat;
    const sphere = (r) => new THREE.SphereGeometry(r, s, Math.max(8, s >> 1));
    const ring = (r, t) => new THREE.TorusGeometry(r, t, 8, s);

    // torso: overlapping lathe sections, flattened front to back
    this._part('pelvis', latheProfile([[0.02, -0.1], [0.11, -0.07], [0.14, 0.01], [0.125, 0.09], [0.11, 0.12]], s), m.cloth, 0, 0, 0, 0, 0, 0, 1, 1, 0.74);
    this._part('spineLower', latheProfile([[0.1, -0.05], [0.122, 0.02], [0.118, 0.1], [0.11, 0.15]], s), m.cloth, 0, 0, 0, 0, 0, 0, 1, 1, 0.72);
    this._part('spineUpper', latheProfile([[0.11, -0.04], [0.125, 0.06], [0.145, 0.15]], s), m.dark, 0, 0, 0, 0, 0, 0, 1, 1, 0.72);
    this._part('chest', latheProfile([[0.135, -0.03], [0.165, 0.07], [0.17, 0.13], [0.13, 0.19], [0.07, 0.23], [0.045, 0.24]], s), m.dark, 0, 0, 0, 0, 0, 0, 1.08, 1, 0.7);
    // breast plates and back plate (bevelled extrusions)
    for (const side of [1, -1]) {
      this._part('chest', extrude([[0, 0], [0.11, 0.015], [0.13, 0.08, 0.09, 0.12], [0.005, 0.13]], 0.012, 0.01),
        m.leather, side * 0.008, 0.02, 0.102, -0.06, side > 0 ? 0 : PI, 0);
    }
    this._part('chest', extrude([[-0.11, 0], [0.11, 0], [0.09, 0.16], [0, 0.19, -0.09, 0.16]], 0.018, 0.01), m.leather, 0, 0.0, -0.115);
    this._part('neck', limbGeo(0.07, 0.05, 0.053, 0.058, s), m.dark, 0, 0.07, 0);

    for (const [suf, side] of [['L', 1], ['R', -1]]) {
      // arm
      this._part('clavicle' + suf, sphere(0.075), m.dark, side * 0.1, -0.015, 0, 0, 0, 0, 1.2, 0.8, 0.9);
      this._part('upperArm' + suf, limbGeo(0.29, 0.062, 0.06, 0.042, s), m.cloth);
      for (let i = 0; i < 3; i++) {   // layered pauldron
        this._part('upperArm' + suf, new THREE.SphereGeometry(0.082 - i * 0.006, s, 8, 0, TAU, 0, PI * 0.45),
          i === 1 ? m.dark : m.leather, side * (0.008 + i * 0.006), -i * 0.035, 0, 0, 0, -side * 0.35);
      }
      this._part('forearm' + suf, limbGeo(0.26, 0.044, 0.047, 0.029, s), m.dark);
      this._part('forearm' + suf, latheProfile([[0.049, -0.21], [0.056, -0.12], [0.054, -0.06]], s), m.leather);
      this._part('forearm' + suf, ring(0.05, 0.006), m.brass, 0, -0.2, 0, PI / 2);
      this._part('forearm' + suf, ring(0.055, 0.006), m.brass, 0, -0.075, 0, PI / 2);

      // leg and boot
      this._part('thigh' + suf, limbGeo(0.43, 0.084, 0.079, 0.054, s), m.cloth);
      this._part('thigh' + suf, ring(0.078, 0.008), m.leather, 0, -0.14, 0, PI / 2);
      this._part('shin' + suf, limbGeo(0.41, 0.055, 0.055, 0.042, s), m.cloth);
      this._part('shin' + suf, latheProfile([[0.052, -0.41], [0.056, -0.31], [0.068, -0.19], [0.064, -0.12], [0.07, -0.1]], s), m.leather);
      this._part('shin' + suf, sphere(0.04), m.dark, 0, 0, 0.038, 0, 0, 0, 1.1, 1.35, 0.6);
      for (const y of [-0.18, -0.29]) this._part('shin' + suf, ring(0.064, 0.007), m.dark, 0, y, 0, PI / 2);
      this._part('foot' + suf, sphere(0.055), m.leather, 0, -0.025, 0.035, 0, 0, 0, 0.95, 0.85, 1.55);
      this._part('foot' + suf, extrude([[-0.075, 0], [0.135, 0], [0.135, 0.022], [-0.075, 0.03]], 0.09, 0.007),
        m.dark, 0, -ANKLE_H + 0.007, 0, 0, -PI / 2, 0);
      this._part('toe' + suf, sphere(0.047), m.leather, 0, 0.002, 0.012, 0, 0, 0, 1.05, 0.65, 1.15);
      this._part('toe' + suf, new THREE.BoxGeometry(0.096, 0.022, 0.085), m.dark, 0, -0.024, 0.012);
    }
  }

  _buildMask() {
    const s = this._seg, m = this.mat;
    // Faceted ceramic shell: few lathe segments + flat shading gives the planes.
    const facets = latheProfile([[0.001, 0.17], [0.055, 0.162], [0.096, 0.125], [0.104, 0.07], [0.09, 0.015], [0.055, -0.025], [0.001, -0.035]], 9, PI / 9)
      .toNonIndexed();
    facets.computeVertexNormals();
    this._part('head', facets, m.mask, 0, 0, 0, 0, 0, 0, 0.95, 1, 1.05);
    // face plate and brow ridge
    this._part('head', extrude([[-0.072, 0.075], [0.072, 0.075], [0.058, 0.005], [0, -0.04], [-0.058, 0.005]], 0.014, 0.008), m.mask, 0, 0, 0.098, -0.06);
    this._part('head', extrude([[-0.094, 0.098], [0, 0.084], [0.094, 0.098], [0.08, 0.128], [0, 0.116], [-0.08, 0.128]], 0.03, 0.006), m.mask, 0, -0.002, 0.092);
    // single recessed light slit between brow and plate
    this._part('head', new THREE.BoxGeometry(0.15, 0.011, 0.012), m.visor, 0, 0.084, 0.1);
    // swept brass fin
    this._part('head', extrude([[0.07, 0], [0.02, 0.055, -0.15, 0.065], [-0.085, 0.025], [-0.07, -0.015]], 0.008, 0.003), m.brass, 0, 0.155, -0.02, 0, -PI / 2, 0);
    // side discs, straps and buckles
    for (const side of [1, -1]) {
      this._part('head', new THREE.CylinderGeometry(0.026, 0.03, 0.018, s), m.brass, side * 0.1, 0.065, 0, 0, 0, PI / 2);
      this._part('head', new THREE.BoxGeometry(0.008, 0.13, 0.022), m.leather, side * 0.074, -0.005, 0.015, 0.25, 0, side * 0.3);
      this._part('head', new THREE.TorusGeometry(0.014, 0.0035, 6, 4), m.brass, side * 0.071, -0.04, 0.008, 0, PI / 2, PI / 4);
    }
    this._part('neck', new THREE.TorusGeometry(0.056, 0.009, 8, s), m.leather, 0, 0.045, 0, PI / 2);
  }

  _buildHands() {
    const s = Math.max(8, this._seg >> 1), m = this.mat;
    this._fingers = [];
    for (const [suf, side] of [['L', 1], ['R', -1]]) {
      const hand = this.joints['hand' + suf];
      this._part(hand, new THREE.SphereGeometry(0.043, s, s), m.dark, 0, -0.045, 0, 0, 0, 0, 0.62, 1.2, 1);
      // four fingers: knuckle -> middle joint, curling toward the body
      for (let f = 0; f < 4; f++) {
        const base = new THREE.Bone(), tip = new THREE.Bone();
        base.position.set(0, -0.088, 0.03 - f * 0.02);
        tip.position.set(0, -0.038, 0);
        hand.add(base); base.add(tip);
        this._part(base, limbGeo(0.038, 0.011, 0.011, 0.01, s), m.dark);
        this._part(tip, limbGeo(0.032, 0.01, 0.01, 0.008, s), m.leather);
        this._fingers.push({ base, tip, side, thumb: false });
      }
      const base = new THREE.Bone(), tip = new THREE.Bone();
      base.position.set(-side * 0.008, -0.035, 0.035);
      base.rotation.x = -0.6;
      tip.position.set(0, -0.036, 0);
      hand.add(base); base.add(tip);
      this._part(base, limbGeo(0.036, 0.014, 0.013, 0.012, s), m.dark);
      this._part(tip, limbGeo(0.026, 0.012, 0.011, 0.009, s), m.leather);
      this._fingers.push({ base, tip, side, thumb: true });
    }
  }

  _buildGear() {
    const s = this._seg, m = this.mat;
    this._part('pelvis', new THREE.TorusGeometry(0.132, 0.022, 8, s * 2), m.leather, 0, 0.065, 0, PI / 2, 0, 0, 1, 0.76, 1);
    this._part('pelvis', new THREE.TorusGeometry(0.03, 0.007, 6, 4), m.brass, 0, 0.065, 0.122, 0, 0, PI / 4);
    for (const [x, z, ry] of [[0.14, 0.03, 1.4], [-0.14, 0.03, -1.4], [0.075, -0.11, PI]]) {
      this._part('pelvis', extrude([[-0.035, -0.05], [0.035, -0.05], [0.04, 0.035], [-0.04, 0.035]], 0.032, 0.012), m.leather, x, 0.02, z, 0, ry, 0);
      this._part('pelvis', new THREE.SphereGeometry(0.009, 8, 6), m.brass, x * 1.16, 0.035, z * 1.25);
    }
    for (const side of [1, -1]) {
      this._part('pelvis', new THREE.TorusGeometry(0.022, 0.005, 8, 16), m.brass, side * 0.1, 0.035, 0.095, 0, side * 0.7, 0);
      // hip tassets
      this._part('pelvis', extrude([[-0.055, 0], [0.055, 0], [0.035, -0.15], [-0.035, -0.17]], 0.008, 0.005), m.dark, side * 0.15, 0.03, -0.015, 0, side * PI / 2, side * 0.12);
      // crossed chest straps
      this._part('chest', new THREE.BoxGeometry(0.026, 0.34, 0.008), m.leather, 0, 0.06, 0.13, -0.04, 0, side * 0.72);
    }
  }

  _makeSabre(parent) {
    const g = new THREE.Group();
    parent.add(g);
    const m = this.mat;
    // crescent blade along +Y
    this._part(g, extrude([[-0.018, 0.08], [-0.052, 0.34, 0.075, 0.62], [0.066, 0.36, 0.022, 0.08]], 0.005, 0.0045, this._seg), m.steel);
    // raised ridges framing the fuller groove, on both faces
    for (const z of [0.0078, -0.0078]) {
      for (const [a, b, c] of [[-0.004, -0.026, 0.045], [0.012, 0.012, 0.052]]) {
        const curve = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(a, 0.11, z), new THREE.Vector3(b, 0.34, z), new THREE.Vector3(c, 0.54, z * 0.4));
        this._part(g, new THREE.TubeGeometry(curve, 20, 0.0022, 5), m.steel);
      }
    }
    // glowing edge vein
    const edge = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.022, 0.09, 0), new THREE.Vector3(-0.057, 0.34, 0), new THREE.Vector3(0.075, 0.624, 0));
    this._part(g, new THREE.TubeGeometry(edge, 28, 0.0028, 6), m.vein);
    // guard, wrapped hilt, pommel
    this._part(g, extrude([[-0.05, 0.072], [0.048, 0.062], [0.052, 0.082], [-0.046, 0.096]], 0.016, 0.004), m.brass);
    this._part(g, new THREE.CylinderGeometry(0.0145, 0.016, 0.15, 10), m.dark);
    for (let i = 0; i < 7; i++) this._part(g, new THREE.TorusGeometry(0.016, 0.0035, 5, 10), m.leather, 0, -0.06 + i * 0.02, 0, PI / 2 + 0.3);
    this._part(g, new THREE.OctahedronGeometry(0.023), m.brass, 0, -0.088, 0);
    return g;
  }

  _buildBlades() {
    // Two copies of each sabre (hand / sheath); visibility swaps, so no reparenting.
    this._held = [];
    this._sheathed = [];
    for (const [suf, side] of [['L', 1], ['R', -1]]) {
      const held = this._makeSabre(this.joints['hand' + suf]);
      held.position.set(0, -0.07, 0.01);
      held.rotation.x = PI / 2;
      held.rotation.y = PI / 2;                          // blade upright, edge down
      held.visible = false;
      this._held.push(held);

      const sheath = new THREE.Group();
      sheath.position.set(side * 0.085, 0.14, -0.175);
      sheath.rotation.z = PI - side * 0.62;   // hilt up and out, tip down and across
      this.joints.chest.add(sheath);
      this._part(sheath, extrude([[-0.036, 0.085], [-0.07, 0.36, 0.08, 0.66], [0.09, 0.34, 0.04, 0.085]], 0.022, 0.006), this.mat.dark, 0, 0, side * 0.012);
      this._part(sheath, new THREE.TorusGeometry(0.043, 0.006, 6, 12), this.mat.brass, 0, 0.11, side * 0.012, PI / 2, 0, 0, 1, 0.5, 1);
      const stored = this._makeSabre(sheath);
      stored.position.z = side * 0.012;
      this._sheathed.push(stored);
    }
  }

  // ============================================================ scarf (Verlet, world space)
  _buildScarf() {
    const SEG = 8, COLS = 3, rows = SEG + 1;
    this._scarfN = rows;
    this._scarfAnchor = new THREE.Object3D();
    this._scarfAnchor.position.set(0, 0.215, -0.1);
    this.joints.chest.add(this._scarfAnchor);
    this._sp = []; this._sq = [];
    for (let i = 0; i < rows; i++) { this._sp.push(new THREE.Vector3()); this._sq.push(new THREE.Vector3()); }
    this._scarfReady = false;

    const pos = new Float32Array(rows * COLS * 3);
    const nor = new Float32Array(rows * COLS * 3);
    const uv = new Float32Array(rows * COLS * 2);
    const idx = [];
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < COLS; c++) {
        uv[(r * COLS + c) * 2] = c / (COLS - 1);
        uv[(r * COLS + c) * 2 + 1] = r / SEG;
        if (r < SEG && c < COLS - 1) {
          const a = r * COLS + c, b = a + 1, d = a + COLS, e = d + 1;
          idx.push(a, d, b, b, d, e);
        }
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    geo.setIndex(idx);
    this._scarfGeo = geo;
    this._mesh(this.group, geo, this.mat.scarf).frustumCulled = false;

    // collar wrap (static)
    const collar = this._mesh(this.joints.chest, new THREE.TorusGeometry(0.075, 0.033, 10, this._seg), this.mat.scarf);
    collar.position.set(0, 0.215, -0.008);
    collar.rotation.x = PI / 2 - 0.15;
  }

  _updateScarf(dt, state) {
    const p = this._sp, q = this._sq, rows = this._scarfN, len = 0.095;
    this._scarfAnchor.getWorldPosition(_anchor);
    if (!this._scarfReady || p[0].distanceToSquared(_anchor) > 4) {   // spawn / teleport
      for (let i = 0; i < rows; i++) { p[i].copy(_anchor).y -= i * len; q[i].copy(p[i]); }
      this._scarfReady = true;
    }
    this.group.getWorldQuaternion(_gq);
    this.joints.chest.getWorldPosition(_segA);
    this.joints.pelvis.getWorldPosition(_segB);

    const steps = 2, h = Math.max(dt / steps, 1e-4);
    const speed = state.speed || 0;
    for (let s = 0; s < steps; s++) {
      p[0].copy(_anchor);
      for (let i = 1; i < rows; i++) {
        _v1.subVectors(p[i], q[i]).multiplyScalar(1 / h);          // velocity
        _v2.set(0, 0, 0);
        if (state.windVec) _v2.copy(state.windVec);
        _v2.sub(_v1).multiplyScalar(Math.min(1, 2.4 * h));          // air drag toward wind
        _v1.add(_v2);
        _v1.y -= 9.81 * h;
        const flutter = (0.4 + speed * 0.35) * h * 9;
        _v1.x += Math.sin(this._time * 11 + i * 0.9) * flutter * 0.4;
        _v1.y += Math.sin(this._time * 14 + i * 1.3) * flutter * 0.5;
        _v1.multiplyScalar(0.99);
        q[i].copy(p[i]);
        p[i].addScaledVector(_v1, h);
      }
      for (let it = 0; it < 3; it++) {
        for (let i = 1; i < rows; i++) {
          // torso capsule collision
          _v2.subVectors(_segB, _segA);
          const t = clamp(_v3.subVectors(p[i], _segA).dot(_v2) / Math.max(_v2.lengthSq(), 1e-6), 0, 1);
          _v3.copy(_segA).addScaledVector(_v2, t);
          _v1.subVectors(p[i], _v3);
          const d = _v1.length();
          if (d < 0.19 && d > 1e-5) p[i].copy(_v3).addScaledVector(_v1, 0.19 / d);
          // inextensible chain, resolved away from the anchor
          _v1.subVectors(p[i], p[i - 1]);
          const l = _v1.length();
          if (l > 1e-6) p[i].copy(p[i - 1]).addScaledVector(_v1, len / l);
        }
      }
    }

    // write ribbon vertices in group space
    const pos = this._scarfGeo.attributes.position, nor = this._scarfGeo.attributes.normal;
    _v3.set(1, 0, 0).applyQuaternion(_gq);                          // ribbon width axis
    for (let r = 0; r < rows; r++) {
      const half = lerp(0.065, 0.045, r / (rows - 1));
      _v1.subVectors(p[Math.min(r + 1, rows - 1)], p[Math.max(r - 1, 0)]);
      _v2.crossVectors(_v3, _v1).normalize();                        // ribbon normal
      _q1.copy(_gq).invert();
      _v2.applyQuaternion(_q1);
      for (let c = 0; c < 3; c++) {
        _v1.copy(p[r]).addScaledVector(_v3, (c - 1) * half);
        this.group.worldToLocal(_v1);
        const bulge = c === 1 ? Math.sin(this._time * 8 + r) * 0.008 * Math.min(r, 3) / 3 : 0;
        const k = r * 3 + c;
        pos.setXYZ(k, _v1.x + _v2.x * bulge, _v1.y + _v2.y * bulge, _v1.z + _v2.z * bulge);
        nor.setXYZ(k, _v2.x, _v2.y, _v2.z);
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }

  // ============================================================ public API
  setEmote(name) {
    if (name && !(name in EMOTE_TIME)) return false;
    this._emote = name || null;
    this._emoteTime = 0;
    return true;
  }

  /** Start the combo, or buffer the next hit while one is playing. */
  triggerAttack() {
    if (this._attack < 0) { this._attack = 0; this._attackTime = 0; this._emote = null; }
    else this._queued = true;
  }

  /** World position of an ankle, for the game's own ground raycasts. */
  getFootPosition(side, out) {
    return this.joints[side === 'L' ? 'footL' : 'footR'].getWorldPosition(out);
  }

  dispose() {
    this._geometries.forEach((g) => g.dispose());
    this._materials.forEach((m) => m.dispose());
    this._textures.forEach((t) => t.dispose());
    this._geometries.length = this._materials.length = this._textures.length = 0;
    if (this.group.parent) this.group.parent.remove(this.group);
  }

  // ============================================================ update
  update(dt, state) {
    dt = Math.min(dt, 1 / 20);
    if (dt <= 0) return;
    this._time += dt;
    const mode = this._resolveMode(dt, state);

    if (mode !== this._mode) {                          // start a cross-fade
      for (let i = 0; i < N; i++) this._fromQ[i].copy(this._animQ[i]);
      this._fromPos.copy(this._animPos);
      this._blend = 0;
      this._blendDur = mode === 'DODGE_ROLL' || COMBAT[mode] ? 0.08 : SEATED[mode] ? 0.35 : 0.2;
      this._mode = mode;
      this._modeTime = 0;
    } else {
      this._modeTime += dt;
    }

    this._animate(dt, state, mode);
    this._applyPose(dt);
    this.group.updateWorldMatrix(true, true);
    this._applySeat(dt, state, mode);
    this._applyLook(dt, state, mode);
    this.group.updateWorldMatrix(false, true);
    this._applyFootIK(dt, state, mode);
    this._applySocketIK(state);
    this._applyHandsAndBlades(dt, mode);
    this.group.updateWorldMatrix(false, true);
    this._updateScarf(dt, state);
  }

  // Priority: vehicle > roll > attack > parry > emote > locomotion.
  _resolveMode(dt, state) {
    let mode = MODE_ALIAS[state.mode] || state.mode || 'IDLE';
    if (mode !== this._requested) {                     // react to the request edge only
      if (mode.startsWith('ATTACK_COMBO_')) {
        this._attack = clamp((+mode.slice(-1) || 1) - 1, 0, 2); this._attackTime = 0; this._queued = false;
      }
      this._requested = mode;
    }

    const grounded = state.grounded !== false;
    if (grounded && !this._wasGrounded && !SEATED[mode]) this._land = 1;
    this._wasGrounded = grounded;
    this._land = Math.max(0, this._land - dt / 0.28);

    if (SEATED[mode] || mode === 'DODGE_ROLL') {
      this._attack = -1; this._queued = false; this._emote = null;
      return mode;
    }
    if (this._attack >= 0) {
      this._attackTime += dt;
      if (this._attackTime >= ATTACK_TIME[this._attack]) {
        if (this._queued && this._attack < 2) { this._attack++; this._attackTime = 0; this._queued = false; }
        else { this._attack = -1; this._queued = false; }
      }
      if (this._attack >= 0) return ATTACK_MODES[this._attack];
    }
    if (mode.startsWith('ATTACK_COMBO_')) mode = 'IDLE';

    if (this._emote) {
      this._emoteTime += dt;
      if (this._emoteTime > EMOTE_TIME[this._emote] || (state.speed || 0) > 0.3 || !grounded) this._emote = null;
      else return this._emote;
    }
    if (mode === 'EMOTE') mode = 'IDLE';
    if (mode === 'LAND') this._land = Math.max(this._land, 1 - this._modeTime / 0.28);
    return mode;
  }

  _set(j, x, y = 0, z = 0) {
    const p = this._pose, i = j * 3;
    p[i] = x; p[i + 1] = y; p[i + 2] = z;
  }

  _arm(side, shX, shY, shZ, elbow, wristX = 0) {
    const L = side > 0;
    this._set(L ? J.upperArmL : J.upperArmR, shX, shY * side, shZ * side);
    this._set(L ? J.forearmL : J.forearmR, -elbow);
    this._set(L ? J.handL : J.handR, wristX);
  }

  _leg(side, hip, knee, spread = 0, ankle = -(hip + knee)) {
    const L = side > 0;
    this._set(L ? J.thighL : J.thighR, hip, 0, spread * side);
    this._set(L ? J.shinL : J.shinR, knee);
    this._set(L ? J.footL : J.footR, ankle);
  }

  // Writes the keyframe target into this._pose / this._pelvis.
  // Sign guide: -X swings a limb forward, +X bends a knee, +X leans the spine forward.
  _animate(dt, state, mode) {
    this._pose.fill(0);
    const t = this._modeTime, time = this._time, speed = state.speed || 0;
    const breathe = Math.sin(time * 1.7);
    this._pelvis.set(0, PELVIS_H, 0);
    this._curlTarget = 0.3;

    // relaxed base
    this._arm(1, 0.04, 0, 0.11, 0.18);
    this._arm(-1, 0.04, 0, 0.11, 0.18);
    this._leg(1, -0.04, 0.08, 0.03);
    this._leg(-1, -0.04, 0.08, 0.03);
    this._set(J.spineUpper, 0.015 * breathe);
    this._set(J.chest, 0.022 * breathe);

    switch (mode) {
      case 'IDLE': {
        const shift = Math.sin(time * 0.55);
        this._pelvis.x = shift * 0.018;
        this._pelvis.y += breathe * 0.003;
        this._set(J.pelvis, 0, 0, shift * 0.025);
        this._set(J.spineLower, 0, 0, -shift * 0.02);
        break;
      }
      case 'WALK': case 'RUN': case 'SPRINT': {
        const run = mode === 'WALK' ? 0 : mode === 'RUN' ? 0.65 : 1;
        const v = speed || (mode === 'WALK' ? 1.5 : mode === 'RUN' ? 4 : 7);
        this._phase = (this._phase + dt * TAU * clamp(0.55 + v * 0.22, 0.6, 2.2)) % TAU;
        const amp = lerp(0.42, 0.95, run);
        for (let side = 1; side >= -1; side -= 2) {
          const ph = this._phase + (side > 0 ? 0 : PI);
          const sn = Math.sin(ph), swing = Math.max(0, Math.cos(ph));
          const hip = -sn * amp - run * 0.18;
          const knee = 0.1 + swing * lerp(0.9, 1.75, run) + run * 0.25;
          this._leg(side, hip, knee, 0.02);
          this._arm(side, sn * amp * 0.85, 0, 0.1, lerp(0.3, 1.45, run) - sn * 0.2);
        }
        this._pelvis.y += Math.abs(Math.cos(this._phase)) * lerp(0.025, 0.06, run) - lerp(0.02, 0.07, run);
        this._set(J.pelvis, run * 0.06, -Math.sin(this._phase) * 0.08);
        this._set(J.spineLower, run * 0.14);
        this._set(J.spineUpper, run * 0.13 + 0.03, Math.sin(this._phase) * 0.09);
        this._set(J.chest, run * 0.08, Math.sin(this._phase) * 0.08);
        this._set(J.neck, -run * 0.2);
        this._curlTarget = lerp(0.35, 1, run);
        break;
      }
      case 'JUMP': {
        const crouch = 1 - smooth(t / 0.14);             // anticipation, then stretch
        this._pelvis.y += -0.17 * crouch + 0.03 * (1 - crouch);
        this._set(J.spineLower, 0.3 * crouch - 0.05);
        this._leg(1, -0.9 * crouch - 0.55 * (1 - crouch), 1.4 * crouch + 0.95 * (1 - crouch), 0.05);
        this._leg(-1, -0.9 * crouch + 0.1 * (1 - crouch), 1.4 * crouch + 0.35 * (1 - crouch), 0.05);
        const up = 1 - crouch;
        this._arm(1, 0.6 * crouch - 1.1 * up, 0, 0.35, 0.6);
        this._arm(-1, 0.6 * crouch - 0.4 * up, 0, 0.55, 0.5);
        break;
      }
      case 'FALL': {
        const f = Math.sin(time * 9) * 0.07;
        this._set(J.spineLower, 0.1);
        this._leg(1, -0.55 + f, 0.8, 0.09);
        this._leg(-1, -0.2 - f, 0.55, 0.09);
        this._arm(1, -0.25 + f, 0, 1.0, 0.45);
        this._arm(-1, -0.25 - f, 0, 1.0, 0.45);
        this._curlTarget = 0.1;
        break;
      }
      case 'DODGE_ROLL': {
        const k = clamp(t / 0.6, 0, 1);
        const tuck = Math.sin(PI * clamp(k * 1.1, 0, 1));
        this._set(J.pelvis, smooth(k) * TAU);
        this._pelvis.y -= 0.52 * tuck;
        this._set(J.spineLower, 0.55 * tuck); this._set(J.spineUpper, 0.45 * tuck);
        this._set(J.neck, 0.4 * tuck);
        this._leg(1, -1.8 * tuck, 2.1 * tuck + 0.1, 0.08);
        this._leg(-1, -1.7 * tuck, 2.0 * tuck + 0.1, 0.08);
        this._arm(1, -0.9 * tuck, 0, 0.2, 1.7 * tuck);
        this._arm(-1, -0.9 * tuck, 0, 0.2, 1.7 * tuck);
        this._curlTarget = 1;
        break;
      }
      case 'ATTACK_COMBO_1': case 'ATTACK_COMBO_2': case 'ATTACK_COMBO_3': {
        const i = this._attack < 0 ? 0 : this._attack;
        const k = clamp(this._attackTime / ATTACK_TIME[i], 0, 1);
        const wind = smooth(k / 0.3), cut = smooth((k - 0.3) / 0.28);
        this._pelvis.y -= 0.09;
        this._leg(1, -0.42, 0.5, 0.12);
        this._leg(-1, 0.22, 0.38, 0.12);
        if (i === 2) {                                   // both blades, overhead to ground
          const raise = -2.75 * wind * (1 - cut) - 0.45 * cut;
          this._arm(1, raise, 0, 0.3, 0.9 * (1 - cut) + 0.15, -0.3 * cut);
          this._arm(-1, raise, 0, 0.3, 0.9 * (1 - cut) + 0.15, -0.3 * cut);
          this._set(J.spineLower, -0.18 * wind * (1 - cut) + 0.35 * cut);
          this._set(J.spineUpper, -0.15 * wind * (1 - cut) + 0.3 * cut);
          this._pelvis.y -= 0.12 * cut;
        } else {                                         // horizontal arcs, alternating hands
          const s = i === 0 ? -1 : 1;                    // striking side
          const twist = s * (0.65 * wind - 1.35 * cut);
          this._set(J.spineUpper, 0.1, twist * 0.5);
          this._set(J.chest, 0.05, twist * 0.5);
          this._set(J.neck, 0, -twist * 0.6);
          this._arm(s, -1.35 * wind, -0.3, 1.25 * wind * (1 - cut) - 0.35 * cut, 1.1 * (1 - cut) + 0.2);
          this._arm(-s, -0.45, 0, 0.35, 1.25);
        }
        this._curlTarget = 1;
        break;
      }
      case 'PARRY_STANCE': {
        this._pelvis.y -= 0.13;
        this._leg(1, -0.55, 0.75, 0.16);
        this._leg(-1, 0.18, 0.55, 0.16);
        this._set(J.spineLower, 0.14);
        this._arm(1, -0.95, -0.55, 0.12, 1.45, -0.35);
        this._arm(-1, -0.8, -0.65, 0.12, 1.65, -0.35);
        this._curlTarget = 1;
        break;
      }
      case 'WAVE': {
        this._arm(-1, -0.2, 0, 2.15, 0.2);
        this._set(J.forearmR, -0.25, 0, -0.55 + Math.sin(time * 9) * 0.35);
        this._set(J.head, 0, -0.08, 0.07);
        this._curlTarget = 0.05;
        break;
      }
      case 'WEAPON_INSPECT': {
        const turn = Math.sin(this._emoteTime * 2.2);
        this._arm(-1, -0.75, -0.3, 0.12, 1.35);
        this._set(J.handR, 0, turn * 1.1);
        this._arm(1, -0.45, -0.25, 0.15, 1.1);
        this._set(J.neck, 0.2, -0.12); this._set(J.head, 0.18, -0.12 + turn * 0.04);
        this._curlTarget = 0.95;
        break;
      }
      case 'VICTORY_POSE': {
        this._arm(-1, -2.75, 0, 0.3, 0.15);
        this._arm(1, 0.15, 0, 0.55, 0.9);
        this._leg(1, -0.18, 0.12, 0.16);
        this._leg(-1, 0.05, 0.08, 0.16);
        this._set(J.chest, -0.12, -0.12); this._set(J.head, -0.12);
        this._curlTarget = 1;
        break;
      }
      case 'SIT_REST': {
        this._pelvis.set(0, 0.17, -0.1);
        this._set(J.pelvis, -0.2);
        this._set(J.spineLower, 0.18); this._set(J.spineUpper, 0.14 + 0.015 * breathe);
        this._leg(1, -1.75, 1.75, 0.22, 0.2);
        this._leg(-1, -1.35, 0.55, 0.12, 0.1);
        this._arm(1, -0.75, 0, 0.2, 0.85);
        this._arm(-1, 0.55, 0, 0.3, 0.1, -0.5);
        break;
      }
      case 'MOUNT_HORSE': case 'RIDE_HORSE': {
        this._gait = (this._gait + dt * TAU * clamp(0.8 + speed * 0.14, 0.8, 2.4)) % TAU;
        const gait = state.gaitPhase !== undefined ? state.gaitPhase : this._gait;
        const k = clamp(speed / 8, 0, 1), bounce = Math.sin(gait);
        this._pelvis.y += Math.max(0, bounce) * 0.055 * k;
        this._leg(1, -1.05, 1.15, 0.48, -0.1);
        this._leg(-1, -1.05, 1.15, 0.48, -0.1);
        this._set(J.spineLower, 0.08 + 0.22 * k - bounce * 0.07 * k);
        this._set(J.spineUpper, 0.06 + 0.14 * k - Math.cos(gait) * 0.05 * k);
        this._set(J.neck, -0.18 * k);
        this._arm(1, -0.5, -0.15, 0.1, 1.05);
        this._arm(-1, -0.5, -0.15, 0.1, 1.05);
        this._curlTarget = 0.9;
        break;
      }
      case 'ENTER_CAR': case 'DRIVE_CAR': {
        const sway = clamp((state.lateralAccel || 0) * 0.018, -0.18, 0.18);
        this._set(J.pelvis, -0.16);
        this._set(J.spineLower, 0.04, 0, sway * 0.5);
        this._set(J.spineUpper, 0.05, 0, sway * 0.5);
        this._set(J.head, 0.05, 0, -sway * 0.7);
        this._leg(1, -1.38, 1.05, 0.1);
        this._leg(-1, -1.42, 1.0, 0.1);
        this._arm(1, -0.95, 0, 0.12, 0.65);
        this._arm(-1, -0.95, 0, 0.12, 0.65);
        this._curlTarget = 0.9;
        break;
      }
      case 'RIDE_BIKE': {
        const roll = state.vehicleRoll || 0;              // seatQuat already carries the roll
        this._set(J.pelvis, 0.28);
        this._set(J.spineLower, 0.3); this._set(J.spineUpper, 0.24, 0, -roll * 0.12);
        this._set(J.neck, -0.38, 0, -roll * 0.18); this._set(J.head, -0.28, 0, -roll * 0.25);
        this._leg(1, -1.35, 1.7, 0.16);
        this._leg(-1, -1.35, 1.7, 0.16);
        this._arm(1, -1.3, 0, 0.14, 0.45);
        this._arm(-1, -1.3, 0, 0.14, 0.45);
        this._curlTarget = 1;
        break;
      }
      default: break;                                     // LAND and unknown: base pose
    }

    if (this._land > 0 && !SEATED[mode] && mode !== 'DODGE_ROLL') {   // landing squash
      const s = Math.sin(PI * (1 - this._land)) * 0.9;
      this._pelvis.y -= 0.17 * s;
      this._pose[J.spineLower * 3] += 0.3 * s;
      this._pose[J.thighL * 3] -= 0.55 * s; this._pose[J.thighR * 3] -= 0.55 * s;
      this._pose[J.shinL * 3] += 1.0 * s; this._pose[J.shinR * 3] += 1.0 * s;
      this._pose[J.footL * 3] -= 0.45 * s; this._pose[J.footR * 3] -= 0.45 * s;
    }
  }

  // Keyframe target -> quaternions, cross-faded from the pose at the last mode change.
  _applyPose(dt) {
    this._blend = Math.min(1, this._blend + dt / this._blendDur);
    const k = smooth(this._blend), p = this._pose;
    for (let i = 1; i < N; i++) {
      _euler.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], 'YXZ');
      const q = this._animQ[i];
      q.setFromEuler(_euler);
      if (k < 1) { _q1.copy(q); q.copy(this._fromQ[i]).slerp(_q1, k); }
      this.bones[i].quaternion.copy(q);
    }
    this._animPos.copy(this._pelvis);
    if (k < 1) this._animPos.lerpVectors(this._fromPos, this._pelvis, k);
    this.joints.pelvis.position.copy(this._animPos);
  }

  // Blend the pelvis onto the vehicle / saddle socket.
  _applySeat(dt, state, mode) {
    const t = state.ikTargets;
    const want = SEATED[mode] && t && t.seatPos;
    this._seatW = clamp(this._seatW + (want ? dt / 0.8 : -dt / 0.35), 0, 1);
    if (this._seatW <= 0) return;
    if (want) {
      this.group.worldToLocal(this._seatLocal.copy(t.seatPos));
      if (t.seatQuat) {
        this.group.getWorldQuaternion(_gq).invert();
        this._seatQ.multiplyQuaternions(_gq, t.seatQuat);
      } else this._seatQ.identity();
    }
    const w = smooth(this._seatW), pelvis = this.joints.pelvis;
    pelvis.position.lerp(this._seatLocal, w);
    if (mode === 'MOUNT_HORSE') pelvis.position.y += Math.sin(PI * w) * 0.28;   // swing-over arc
    _q1.multiplyQuaternions(this._seatQ, pelvis.quaternion);
    pelvis.quaternion.slerp(_q1, w);
  }

  // Clamped look-at spread across chest, neck and head.
  _applyLook(dt, state, mode) {
    let yaw = state.lookYaw || 0, pitch = state.lookPitch || 0;
    if (state.lookTarget) {
      this.joints.head.getWorldPosition(_v1);
      _v2.subVectors(state.lookTarget, _v1);
      this.group.getWorldQuaternion(_gq).invert();
      _v2.applyQuaternion(_gq);
      yaw = Math.atan2(_v2.x, _v2.z);
      pitch = Math.atan2(_v2.y, Math.hypot(_v2.x, _v2.z));
    }
    yaw = Math.atan2(Math.sin(yaw), Math.cos(yaw));
    const off = mode === 'DODGE_ROLL' || mode === 'WEAPON_INSPECT' || Math.abs(yaw) > 2.3;
    this._lookYaw = damp(this._lookYaw, off ? 0 : clamp(yaw, -1.2, 1.2), 9, dt);
    this._lookPitch = damp(this._lookPitch, off ? 0 : clamp(pitch, -0.6, 0.7), 9, dt);
    this._turn(this.joints.chest, 0.25);
    this._turn(this.joints.neck, 0.32);
    this._turn(this.joints.head, 0.43);
  }

  _turn(bone, share) {
    _euler.set(-this._lookPitch * share, this._lookYaw * share, 0, 'YXZ');
    bone.quaternion.premultiply(_q1.setFromEuler(_euler));
  }

  _applyFootIK(dt, state, mode) {
    const active = state.grounded !== false && !SEATED[mode] && mode !== 'SIT_REST' && mode !== 'DODGE_ROLL';
    this._footW = damp(this._footW, active ? 1 : 0, 14, dt);
    if (!active) this._drop = damp(this._drop, 0, 10, dt);
    if (this._footW < 0.01) return;

    const J_ = this.joints;
    this.group.getWorldPosition(_v3);
    const baseY = _v3.y;
    J_.footL.getWorldPosition(_footL);
    J_.footR.getWorldPosition(_footR);
    J_.footL.getWorldQuaternion(_qFootL);
    J_.footR.getWorldQuaternion(_qFootR);

    const gl = this._ground(state.groundHeightL, _footL, baseY);
    const gr = this._ground(state.groundHeightR, _footR, baseY);
    const dl = clamp(gl - baseY, -0.45, 0.45), dr = clamp(gr - baseY, -0.45, 0.45);

    // lower the hips so the downhill foot can still reach
    if (active) this._drop = damp(this._drop, Math.min(0, dl, dr), 12, dt);
    J_.pelvis.position.y += this._drop / (this.group.scale.y || 1);
    J_.pelvis.updateWorldMatrix(false, true);

    this._plant(1, _footL, _qFootL, dl, gl, state.groundNormalL);
    this._plant(-1, _footR, _qFootR, dr, gr, state.groundNormalR);
  }

  _ground(given, foot, fallback) {
    if (Number.isFinite(given)) return given;
    const surface = this.getGroundHeight?.(foot.x, foot.z, fallback);
    return Number.isFinite(surface) ? Math.max(fallback - .25, Math.min(surface, fallback + .48)) : fallback;
  }

  _plant(side, foot, footQ, delta, ground, normal) {
    const L = side > 0, j = this.joints;
    const scale = this.group.scale.y || 1;
    _target.copy(foot);
    _target.y = Math.max(foot.y + delta, ground + ANKLE_H * scale);
    this.group.getWorldQuaternion(_gq);
    _pole.set(side * 0.12, 0, 1).applyQuaternion(_gq);
    const footBone = L ? j.footL : j.footR;
    applyTwoBoneIK(L ? j.thighL : j.thighR, L ? j.shinL : j.shinR, footBone, _target, _pole, this._footW);

    // keep the animated sole angle, then tilt it to the surface while in contact
    if (normal) {
      const contact = 1 - clamp((_target.y - ground - ANKLE_H * scale) / 0.12, 0, 1);
      _q2.setFromUnitVectors(UP, _v1.copy(normal).normalize());
      _q1.identity().slerp(_q2, contact * this._footW);
      footQ.premultiply(_q1);
    }
    setWorldQuaternion(footBone, footQ);
    footBone.updateWorldMatrix(false, true);
  }

  _applySocketIK(state) {
    const t = state.ikTargets;
    if (!t || this._seatW <= 0) return;
    const w = smooth(this._seatW);
    this._socketArm(1, t.leftHand, w);
    this._socketArm(-1, t.rightHand, w);
    this._socketLeg(1, t.leftFoot, w);
    this._socketLeg(-1, t.rightFoot, w);
  }

  _readTarget(src, out) {
    return src.isObject3D ? src.getWorldPosition(out) : out.copy(src);
  }

  // Hand targets are GRIP points (centre of the palm), not wrists.
  _socketArm(side, src, w) {
    if (!src) return;
    const L = side > 0, j = this.joints;
    const hand = L ? j.handL : j.handR;
    this.group.getWorldQuaternion(_gq);
    _pole.set(side * 0.7, -0.6, -0.5).applyQuaternion(_gq);
    const align = src.isObject3D && src.userData.alignHand;
    for (let it = 0; it < 2; it++) {                       // palm offset depends on wrist rotation
      if (align) {
        src.getWorldQuaternion(_q2);
        hand.getWorldQuaternion(_q1).slerp(_q2, w);
        setWorldQuaternion(hand, _q1);
        hand.updateWorldMatrix(false, true);
      }
      hand.getWorldQuaternion(_q1);
      _offset.set(0, -0.07 * (this.group.scale.y || 1), 0).applyQuaternion(_q1);
      this._readTarget(src, _target).sub(_offset);
      applyTwoBoneIK(L ? j.upperArmL : j.upperArmR, L ? j.forearmL : j.forearmR, hand, _target, _pole, it ? 1 : w);
      if (w < 1) break;
    }
  }

  // Foot targets are SOLE points (where the ball of the boot touches the stirrup / pedal / peg).
  _socketLeg(side, src, w) {
    if (!src) return;
    const L = side > 0, j = this.joints;
    const foot = L ? j.footL : j.footR;
    const scale = this.group.scale.y || 1;
    this.group.getWorldQuaternion(_gq);
    _pole.set(side * 0.35, 0.35, 1).applyQuaternion(_gq);
    foot.getWorldQuaternion(_qFootL);
    _offset.set(0, -ANKLE_H * scale, 0.07 * scale).applyQuaternion(_qFootL);
    this._readTarget(src, _target).sub(_offset);
    applyTwoBoneIK(L ? j.thighL : j.thighR, L ? j.shinL : j.shinR, foot, _target, _pole, w);
    setWorldQuaternion(foot, _qFootL);
    foot.updateWorldMatrix(false, true);
  }

  _applyHandsAndBlades(dt, mode) {
    const wantsBlades = COMBAT[mode] || mode === 'WEAPON_INSPECT' || mode === 'VICTORY_POSE';
    if (wantsBlades) this._drawn = mode === 'WEAPON_INSPECT' || mode === 'VICTORY_POSE' ? 0.01 : 4;
    else this._drawn = SEATED[mode] || mode === 'SIT_REST' || mode === 'WAVE' || mode === 'DODGE_ROLL'
      ? 0 : Math.max(0, this._drawn - dt);
    const drawn = this._drawn > 0;
    for (let i = 0; i < 2; i++) { this._held[i].visible = drawn; this._sheathed[i].visible = !drawn; }

    this._curl = damp(this._curl, drawn ? 1 : this._curlTarget, 16, dt);
    for (let i = 0; i < this._fingers.length; i++) {
      const f = this._fingers[i];
      const bend = -f.side * this._curl;                  // curl toward the thigh
      if (f.thumb) { f.base.rotation.z = bend * 0.5; f.tip.rotation.z = bend * 0.6; }
      else { f.base.rotation.z = bend * 1.35; f.tip.rotation.z = bend * 1.45; }
    }

    let flare = 0;
    if (this._attack >= 0) flare = Math.sin(PI * clamp(this._attackTime / ATTACK_TIME[this._attack], 0, 1));
    else if (mode === 'PARRY_STANCE') flare = 0.55 + 0.25 * Math.sin(this._time * 10);
    this._flare = damp(this._flare, flare, 18, dt);
    this.mat.vein.emissiveIntensity = 0.6 + this._flare * 3.2;
  }
}
