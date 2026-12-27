// src/entities/HeroCharacter.js  (Three.js r180)
// HunterCharacter with a continuous skinned body, extra moves and secondary physics.
import * as THREE from 'three';
import { HunterCharacter } from './HunterCharacter.js';
import { buildHeroBody } from './HeroBody.js';
import { MOVES, sampleMove } from './HeroMoves.js';

export { MOVES };

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3();
const _v = new THREE.Vector3(), _d = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _e = new THREE.Euler();
const SEATED = /^(MOUNT_|RIDE_|ENTER_|DRIVE_)/;

// Damped spring, sub-stepped so it stays stable at low frame rates.
class Spring {
  constructor(k, c) { this.k = k; this.c = c; this.x = 0; this.v = 0; }
  step(dt, target = 0) {
    const h = dt / 3;
    for (let i = 0; i < 3; i++) { this.v += ((target - this.x) * this.k - this.v * this.c) * h; this.x += this.v * h; }
    return this.x;
  }
}

// Verlet coat tail hanging from the hips; collides with both legs.
class CoatTail {
  constructor(hero, side, material) {
    this.hero = hero; this.side = side;
    this.cols = 4; this.rows = 7; this.drop = 0.078;
    const n = this.cols * this.rows;
    this.p = Array.from({ length: n }, () => new THREE.Vector3());
    this.q = Array.from({ length: n }, () => new THREE.Vector3());
    this.anchor = Array.from({ length: this.cols }, (_, c) => {
      const o = new THREE.Object3D(), x = side * (0.012 + c * 0.043);
      o.position.set(x, 0.045, -0.112 + c * c * 0.006);
      hero.joints.pelvis.add(o);
      return o;
    });
    const idx = [];
    for (let r = 0; r < this.rows - 1; r++) {
      for (let c = 0; c < this.cols - 1; c++) {
        const a = r * this.cols + c, b = a + 1, d = a + this.cols, e = d + 1;
        idx.push(a, d, b, b, d, e);
      }
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    geo.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2).map((_, i) =>
      (i % 2 ? Math.floor(i / 2 / this.cols) / 6 : ((i / 2) % this.cols) / 3)), 2));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    hero.group.add(this.mesh);
    this.ready = false;
  }

  update(dt, wind) {
    const { p, q, cols, rows, drop } = this, hero = this.hero, j = hero.joints;
    for (let c = 0; c < cols; c++) this.anchor[c].getWorldPosition(p[c]);
    if (!this.ready || p[0].distanceToSquared(p[cols]) > 4) {
      for (let i = cols; i < p.length; i++) { p[i].copy(p[i % cols]).y -= Math.floor(i / cols) * drop; q[i].copy(p[i]); }
      this.ready = true;
    }
    for (let i = cols; i < p.length; i++) {
      _v.subVectors(p[i], q[i]).multiplyScalar(0.965);
      q[i].copy(p[i]);
      p[i].add(_v);
      if (wind) p[i].addScaledVector(wind, dt * dt * 3);
      p[i].y -= 9.81 * dt * dt;
    }
    for (let it = 0; it < 4; it++) {
      for (let i = cols; i < p.length; i++) {
        this._link(i, i - cols, drop, i - cols < cols);
        if (i % cols) this._link(i, i - 1, 0.043 + Math.floor(i / cols) * 0.004, false);
      }
      for (let s = 0; s < 2; s++) {
        const S = s ? 'R' : 'L';
        this._collide(j['thigh' + S], j['shin' + S], 0.108);
        this._collide(j['shin' + S], j['foot' + S], 0.078);
      }
    }
    const pos = this.mesh.geometry.attributes.position;
    for (let i = 0; i < p.length; i++) {
      hero.group.worldToLocal(_v.copy(p[i]));
      pos.setXYZ(i, _v.x, _v.y, _v.z);
    }
    pos.needsUpdate = true;

    const nor = this.mesh.geometry.attributes.normal;
    for (let i = 0; i < p.length; i++) {          // normals from grid neighbours
      const c = i % cols, r = Math.floor(i / cols);
      _a.subVectors(p[r * cols + Math.min(c + 1, cols - 1)], p[r * cols + Math.max(c - 1, 0)]);
      _b.subVectors(p[Math.min(r + 1, rows - 1) * cols + c], p[Math.max(r - 1, 0) * cols + c]);
      _v.crossVectors(_b, _a).normalize();
      hero.group.getWorldQuaternion(_q).invert();
      _v.applyQuaternion(_q);
      nor.setXYZ(i, _v.x, _v.y, _v.z);
    }
    nor.needsUpdate = true;
  }

  _link(i, k, len, pinned) {
    _v.subVectors(this.p[i], this.p[k]);
    const l = _v.length();
    if (l < 1e-6) return;
    _v.multiplyScalar((l - len) / l);
    if (pinned) this.p[i].sub(_v);
    else { this.p[i].addScaledVector(_v, -0.5); this.p[k].addScaledVector(_v, 0.5); }
  }

  _collide(from, to, radius) {
    from.getWorldPosition(_a); to.getWorldPosition(_b);
    _b.sub(_a);
    const len2 = Math.max(_b.lengthSq(), 1e-6);
    for (let i = this.cols; i < this.p.length; i++) {
      const t = clamp(_c.subVectors(this.p[i], _a).dot(_b) / len2, 0, 1);
      _c.copy(_a).addScaledVector(_b, t);
      _d.subVectors(this.p[i], _c);
      const d = _d.length();
      if (d < radius && d > 1e-5) this.p[i].copy(_c).addScaledVector(_d, radius / d);
    }
  }
}

export class HeroCharacter extends HunterCharacter {
  constructor(options) {
    super(options);
    this._index = {};
    this.bones.forEach((b, i) => { this._index[b.name] = i; });
    this._move = null;
    this._moveTime = 0;
    this._out = [0, 0];
    this._land3 = new Spring(170, 19);       // landing compression
    this._leanX = new Spring(60, 12);        // forward / back
    this._leanZ = new Spring(60, 12);        // into turns
    this._headLag = new Spring(120, 14);
    this._lastVel = new THREE.Vector3();
    this._fallSpeed = 0;
    this._airborne = false;
    this._tails = [new CoatTail(this, 1, this.mat.scarf), new CoatTail(this, -1, this.mat.scarf)];
  }

  // Replaces the rigid torso and limbs; boots and armour stay as rigid pieces.
  _buildBody() {
    const index = {};
    this.bones.forEach((b, i) => { index[b.name] = i; });
    const data = buildHeroBody(index, this.tier);
    const c = new THREE.Color(), col = data.color;
    for (let i = 0; i < col.length; i += 3) {
      c.setRGB(col[i], col[i + 1], col[i + 2], THREE.SRGBColorSpace);
      col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(data.skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(data.skinWeight, 4));
    geo.setIndex(new THREE.BufferAttribute(data.index, 1));
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, metalness: 0, envMap: this.envMap });
    this._materials.push(mat);
    this._geometries.push(geo);
    this.body = new THREE.SkinnedMesh(geo, mat);
    this.body.castShadow = true;
    this.body.frustumCulled = false;
    this.group.add(this.body);
    this.group.updateWorldMatrix(true, true);
    this.body.bind(new THREE.Skeleton(this.bones));

    const s = this._seg, m = this.mat;
    const lathe = (pts) => new THREE.LatheGeometry(pts.map((p) => new THREE.Vector2(p[0], p[1])), s);
    const ring = (r, t) => new THREE.TorusGeometry(r, t, 8, s);
    for (const S of ['L', 'R']) {
      this._part('forearm' + S, lathe([[0.033, -0.245], [0.051, -0.14], [0.052, -0.07]]), m.leather);
      this._part('forearm' + S, ring(0.04, 0.006), m.brass, 0, -0.215, 0, Math.PI / 2);
      this._part('shin' + S, lathe([[0.05, -0.41], [0.053, -0.33], [0.07, -0.2], [0.069, -0.13], [0.076, -0.11]]), m.leather);
      this._part('shin' + S, ring(0.069, 0.007), m.dark, 0, -0.2, 0, Math.PI / 2);
      this._part('foot' + S, new THREE.SphereGeometry(0.055, s, 12), m.leather, 0, -0.025, 0.035, 0, 0, 0, 0.98, 0.9, 1.6);
      this._part('foot' + S, new THREE.BoxGeometry(0.1, 0.028, 0.21), m.dark, 0, -0.076, 0.03);
      this._part('toe' + S, new THREE.SphereGeometry(0.047, s, 10), m.leather, 0, 0.002, 0.012, 0, 0, 0, 1.08, 0.68, 1.15);
      this._part('toe' + S, new THREE.BoxGeometry(0.098, 0.024, 0.085), m.dark, 0, -0.023, 0.012);
    }
    for (let i = 0; i < 3; i++) {      // single pauldron on the lead shoulder
      this._part('upperArmL', new THREE.SphereGeometry(0.084 - i * 0.006, s, 8, 0, Math.PI * 2, 0, Math.PI * 0.45),
        i === 1 ? m.dark : m.leather, 0.01 + i * 0.006, -0.015 - i * 0.033, 0, 0, 0, -0.38);
    }
  }

  /** Start a fighting move or hero emote by name (see MOVES). */
  doMove(name) {
    const move = MOVES[name];
    if (!move) return false;
    if (this._move && this._move.combat && this._moveTime < this._move.time * 0.7) return false;
    this._move = move; this._moveName = name; this._moveTime = 0;
    this._requestedRestart = true;
    this._emote = null; this._attack = -1;
    return true;
  }

  setEmote(name) {
    if (MOVES[name]) return this.doMove(name);
    if (!name) this._move = null;
    return super.setEmote(name);
  }

  /** Forward speed (m/s) the current move wants; the game or controller applies it. */
  get lunge() {
    if (!this._move || !this._move.lunge) return 0;
    const k = this._moveTime / this._move.time;
    return k > 0.15 && k < 0.65 ? this._move.lunge : 0;
  }

  get busy() { return !!(this._move && this._move.combat) || this._attack >= 0; }

  _resolveMode(dt, state) {
    const base = super._resolveMode(dt, state);
    const m = this._move;
    if (!m) return base;
    this._moveTime += dt;
    const interrupted = SEATED.test(base) || base === 'DODGE_ROLL' || this._attack >= 0
      || (!m.combat && ((state.speed || 0) > 0.3 || state.grounded === false));
    if (interrupted || (!m.loop && this._moveTime >= m.time)) { this._move = null; return base; }
    if (this._requestedRestart) { this._mode = ''; this._requestedRestart = false; }   // restart the cross-fade
    return 'HERO_' + this._moveName;
  }

  _animate(dt, state, mode) {
    if (!mode.startsWith('HERO_')) {
      super._animate(dt, state, mode);
      if (mode === 'IDLE') {             // proud, grounded stance
        const p = this._pose, i = this._index;
        p[i.chest * 3] -= 0.04; p[i.upperArmL * 3 + 2] += 0.04; p[i.upperArmR * 3 + 2] -= 0.04;
        p[i.thighL * 3 + 2] += 0.035; p[i.thighR * 3 + 2] -= 0.035;
      }
      return;
    }
    const m = this._move;
    const [dy, spin] = sampleMove(m, clamp(this._moveTime / m.time, 0, 1), this._index, this._pose, this._out);
    this._pelvis.set(0, 0.97 + dy, 0);
    this._pose[this._index.pelvis * 3 + 1] += spin;
    this._pose[this._index.spineUpper * 3] += 0.015 * Math.sin(this._time * 1.7);
    this._curlTarget = m.combat ? 1 : 0.3;
  }

  // Momentum on top of the keyframes, before IK so planted feet absorb it.
  _applyLook(dt, state, mode) {
    const seated = SEATED.test(mode);
    const v = state.velocity;
    let ax = 0, az = 0;
    if (v) {
      this.group.getWorldQuaternion(_q).invert();
      _v.subVectors(v, this._lastVel).multiplyScalar(1 / dt).applyQuaternion(_q);
      ax = clamp(_v.x, -25, 25); az = clamp(_v.z, -25, 25);
      this._lastVel.copy(v);
    }
    if (state.grounded === false) { this._airborne = true; this._fallSpeed = v ? Math.max(0, -v.y) : 4; }
    else if (this._airborne) { this._airborne = false; this._land3.v -= Math.min(this._fallSpeed, 9) * 0.28; }

    const dip = clamp(this._land3.step(dt), -0.28, 0.06);
    const lx = this._leanX.step(dt, seated ? 0 : clamp(az * 0.014, -0.22, 0.26));
    const lz = this._leanZ.step(dt, seated ? 0 : clamp(-ax * 0.012, -0.2, 0.2));
    const hl = this._headLag.step(dt, clamp(-az * 0.008, -0.14, 0.14) - dip * 0.9);
    const j = this.joints;
    j.pelvis.position.y += dip;
    this._nudge(j.spineLower, lx * 0.6 - dip * 0.9, lz * 0.6);
    this._nudge(j.spineUpper, lx * 0.4, lz * 0.4);
    this._nudge(j.head, hl, -lz * 0.6);
    super._applyLook(dt, state, mode);
  }

  _nudge(bone, x, z) { bone.quaternion.multiply(_q.setFromEuler(_e.set(x, 0, z, 'YXZ'))); }

  _applyFootIK(dt, state, mode) {
    if (this._move && this._move.floor && mode.startsWith('HERO_')) { this._footW = 0; return; }
    super._applyFootIK(dt, state, mode);
  }

  _applyHandsAndBlades(dt, mode) {
    if (mode.startsWith('HERO_')) this._drawn = this._move.combat ? 4 : 0;
    super._applyHandsAndBlades(dt, mode);
    if (mode.startsWith('HERO_') && this._move.combat) {
      const k = clamp(this._moveTime / this._move.time, 0, 1);
      this.mat.vein.emissiveIntensity = 0.6 + Math.sin(Math.PI * k) * 3.2;
    }
  }

  update(dt, state) {
    dt = Math.min(dt, 1 / 20);
    if (dt <= 0) return;
    super.update(dt, state);
    for (let i = 0; i < 2; i++) this._tails[i].update(dt, state.windVec);
  }

  dispose() {
    this._tails.forEach((t) => t.mesh.geometry.dispose());
    this.body.skeleton.dispose();
    super.dispose();
  }
}
