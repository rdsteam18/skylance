// src/entities/WeaponManager.js  (Three.js r180)
// Inventory, drawing / swapping animation, per-weapon combos, two-hand grip and arrows.
import * as THREE from 'three';
import { MOVES } from './HeroMoves.js';
import { applyTwoBoneIK } from './IKSolver.js';
import { WEAPONS, WEAPON_MOVES, weaponGeometry } from './WeaponData.js';

Object.assign(MOVES, WEAPON_MOVES);

const SWAP = 0.5;
const NO_HOLD = /^(MOUNT_|RIDE_|ENTER_|DRIVE_)|^(SIT_REST|WAVE|DODGE_ROLL|HERO_(BOW|SALUTE|ARMS_CROSSED|CHEER|MEDITATE|TAUNT|STRETCH))$/;
const _v = new THREE.Vector3(), _pole = new THREE.Vector3(), _dir = new THREE.Vector3();
const _q = new THREE.Quaternion(), _e = new THREE.Euler();
const _up = new THREE.Vector3(0, 1, 0);

export class WeaponManager {
  constructor(hero, scene, { envMap = null, solidDistance = null, getGround = null, onArrowHit = null } = {}) {
    this.hero = hero;
    this.solidDistance = solidDistance;
    this.getGround = getGround;
    this.onArrowHit = onArrowHit;
    this.index = 0;
    this.next = -1;
    this.swap = 0;
    this.combo = 0;
    this.idle = 0;
    this.onChange = null;
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true, metalness: 0.55, roughness: 0.35, envMap, side: THREE.DoubleSide, flatShading: true,
    });
    this._geo = new Map();
    this.items = WEAPONS.map((def) => {
      if (def.id === 'sabres' || def.id === 'fists') return { def, held: null, back: null };
      const held = this._mesh(def.id), back = this._mesh(def.id);
      held.position.set(0, -0.07, 0.01);
      held.rotation.x = Math.PI / 2;
      hero.joints[def.hand === 'L' ? 'handL' : 'handR'].add(held);
      const slot = WEAPONS.indexOf(def);
      back.position.set((slot - 2.5) * 0.07, -0.02, -0.19 - slot * 0.008);
      back.rotation.z = (slot - 2.5) * 0.3;
      back.scale.setScalar(0.85);
      hero.joints.chest.add(back);
      held.visible = false;
      return { def, held, back };
    });
    this.arrows = Array.from({ length: 12 }, () => {
      const mesh = this._mesh('arrow');
      mesh.visible = false;
      scene.add(mesh);
      return { mesh, vel: new THREE.Vector3(), life: 0, stuck: false };
    });
    this._arrow = 0;
    this._fired = false;
  }

  _mesh(id) {
    if (!this._geo.has(id)) {
      const data = weaponGeometry(id), geo = new THREE.BufferGeometry();
      const col = new Float32Array(data.c), c = new THREE.Color();
      for (let i = 0; i < col.length; i += 3) {
        c.setRGB(col[i], col[i + 1], col[i + 2], THREE.SRGBColorSpace);
        col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
      }
      geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.p), 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.computeVertexNormals();
      this._geo.set(id, geo);
    }
    const m = new THREE.Mesh(this._geo.get(id), this.material);
    m.castShadow = true;
    return m;
  }

  get current() { return this.items[this.index].def; }

  equip(which) {
    const i = typeof which === 'number' ? which : this.items.findIndex((w) => w.def.id === which);
    if (i < 0 || i >= this.items.length) return false;
    if (i === this.index && !this.swap) { this.next = -1; return true; }
    this.next = i;
    return true;
  }

  cycle(step = 1) {
    const n = this.items.length, from = this.next >= 0 ? this.next : this.index;
    return this.equip((from + step + n) % n);
  }

  attack() {
    if (this.swap || this.next >= 0) return false;
    const hero = this.hero, combo = this.current.combo;
    if (!combo) { hero.triggerAttack(); return true; }
    if (!hero.doMove(combo[this.combo % combo.length])) return false;
    this.combo++; this.idle = 0; this._fired = false;
    return true;
  }

  preUpdate() {
    if (this.current.id !== 'fists' && this.current.id !== 'sabres') this.hero._drawn = 0.2;
  }

  update(dt) {
    const hero = this.hero, j = hero.joints;
    this.idle += dt;
    if (this.idle > 1.6) this.combo = 0;

    if (this.next >= 0 && !this.swap && !hero.busy) this.swap = 1e-4;
    if (this.swap) {
      this.swap += dt;
      if (this.next >= 0 && this.swap >= SWAP / 2) {
        this.index = this.next; this.next = -1; this.combo = 0;
        if (this.onChange) this.onChange(this.current);
      }
      const k = Math.sin(Math.PI * Math.min(1, this.swap / SWAP));
      j.upperArmR.quaternion.slerp(_q.setFromEuler(_e.set(-2.9, 0, -0.35, 'YXZ')), k);
      j.forearmR.quaternion.slerp(_q.setFromEuler(_e.set(-2.0, 0, 0, 'YXZ')), k);
      if (this.swap >= SWAP) this.swap = 0;
    }

    const mode = hero._mode, holding = !NO_HOLD.test(mode);
    const sabres = this.current.id === 'sabres';
    if (hero._held && hero._sheathed) {
      for (let i = 0; i < 2; i++) {
        if (!sabres) { hero._held[i].visible = false; hero._sheathed[i].visible = false; }
      }
    }
    for (let i = 0; i < this.items.length; i++) {
      const w = this.items[i];
      if (!w.held) continue;
      const active = i === this.index;
      w.held.visible = active && holding;
      w.back.visible = !(active && holding);
    }

    const item = this.items[this.index], def = item.def;
    if ((def.grip !== undefined && holding && !this.swap) || def.id === 'bow') {
      hero.group.updateWorldMatrix(true, true);
      if (def.grip !== undefined && holding && !this.swap) {
        item.held.localToWorld(_v.set(0, def.grip, 0));
        hero.group.getWorldQuaternion(_q);
        _pole.set(0.7, -0.6, -0.4).applyQuaternion(_q);
        applyTwoBoneIK(j.upperArmL, j.forearmL, j.handL, _v, _pole, 0.92);
      }
      if (def.id === 'bow') {
        item.held.parent.getWorldQuaternion(_q).invert();
        hero.group.getWorldQuaternion(item.held.quaternion);
        item.held.quaternion.premultiply(_q);
        const m = hero._move;
        if (m === MOVES.BOW_SHOT && !this._fired && hero._moveTime / m.time >= 0.6) this._shoot(def);
      }
    }
    this._fly(dt);
  }

  _shoot() {
    this._fired = true;
    const a = this.arrows[this._arrow++ % this.arrows.length];
    this.hero.group.getWorldQuaternion(_q);
    this.hero.joints.handL.getWorldPosition(a.mesh.position);
    a.vel.set(0, 0.05, 1).applyQuaternion(_q).multiplyScalar(32);
    a.mesh.quaternion.setFromUnitVectors(_up, _dir.copy(a.vel).normalize());
    a.life = 6; a.stuck = false; a.mesh.visible = true;
  }

  _fly(dt) {
    for (let i = 0; i < this.arrows.length; i++) {
      const a = this.arrows[i];
      if (a.life <= 0) continue;
      a.life -= dt;
      if (a.life <= 0) { a.mesh.visible = false; continue; }
      if (a.stuck) continue;
      a.vel.y -= 9.81 * dt;
      const step = a.vel.length() * dt;
      _dir.copy(a.vel).normalize();
      const hit = this.solidDistance ? this.solidDistance(a.mesh.position, _dir, step) : step;
      a.mesh.position.addScaledVector(_dir, hit);
      a.mesh.quaternion.setFromUnitVectors(_up, _dir);
      if (this.onArrowHit && this.onArrowHit(a.mesh.position)) {
        a.stuck = true;
        continue;
      }
      const gy = this.getGround ? this.getGround(a.mesh.position.x, a.mesh.position.z) : 0;
      if (hit < step || a.mesh.position.y <= gy + 0.05) a.stuck = true;
    }
  }

  dispose() {
    this._geo.forEach((g) => g.dispose());
    this.material.dispose();
    this.arrows.forEach((a) => a.mesh.removeFromParent());
  }
}
