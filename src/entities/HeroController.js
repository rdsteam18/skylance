// src/entities/HeroController.js
// Momentum-based movement: acceleration, braking, gravity, jump buffering and coyote time.
import * as THREE from 'three';

const UP = new THREE.Vector3(0, 1, 0);
const _wish = new THREE.Vector3(), _fwd = new THREE.Vector3(), _n = new THREE.Vector3(), _f = new THREE.Vector3();

export class HeroController {
  constructor(hero, getGroundHeight = () => 0) {
    this.hero = hero;
    this.ground = getGroundHeight;
    this.velocity = new THREE.Vector3();
    this.heading = 0;
    this.grounded = true;
    this.coyote = 0; this.buffer = 0; this.rollTime = 0;
    this.state = {
      mode: 'IDLE', speed: 0, velocity: this.velocity, grounded: true,
      groundHeightL: 0, groundHeightR: 0,
      groundNormalL: new THREE.Vector3(0, 1, 0), groundNormalR: new THREE.Vector3(0, 1, 0),
      lookYaw: 0, lookPitch: 0, windVec: new THREE.Vector3(), ikTargets: null,
    };
  }

  jump() { this.buffer = 0.12; }

  roll() { if (this.grounded && this.rollTime <= 0) this.rollTime = 0.6; }

  /** move: world-space direction on XZ (length 0..1). */
  update(dt, move, run = false) {
    dt = Math.min(dt, 1 / 20);
    const hero = this.hero, pos = hero.group.position, v = this.velocity;
    const rolling = this.rollTime > 0;
    this.rollTime -= dt;
    _wish.set(move.x, 0, move.z);
    if (_wish.lengthSq() > 1) _wish.normalize();
    const wants = _wish.lengthSq() > 0.01;

    if (wants && !rolling && !hero.busy) {          // turn toward the input at a limited rate
      const d = Math.atan2(_wish.x, _wish.z) - this.heading;
      this.heading += Math.atan2(Math.sin(d), Math.cos(d)) * (1 - Math.exp(-11 * dt));
    }
    _fwd.set(Math.sin(this.heading), 0, Math.cos(this.heading));
    if (rolling) _wish.copy(_fwd).multiplyScalar(6);
    else if (hero.busy) _wish.copy(_fwd).multiplyScalar(hero.lunge);
    else _wish.multiplyScalar(run ? 6.8 : 2.4);

    const rate = !this.grounded ? 2.5 : _wish.lengthSq() > 0.01 ? 9 : 12;
    const k = 1 - Math.exp(-rate * dt);
    v.x += (_wish.x - v.x) * k;
    v.z += (_wish.z - v.z) * k;

    this.coyote = this.grounded ? 0.1 : this.coyote - dt;
    this.buffer -= dt;
    if (this.buffer > 0 && this.coyote > 0 && !rolling) {
      v.y = 6.2; this.grounded = false; this.coyote = 0; this.buffer = 0;
    }
    v.y -= (v.y > 0 ? 16 : 22) * dt;                // heavier on the way down
    pos.addScaledVector(v, dt);

    const floor = this.ground(pos.x, pos.z);
    const snap = this.grounded && v.y <= 0 && pos.y - floor < 0.25;
    if (pos.y <= floor || snap) {
      if (this.grounded) pos.y += (floor - pos.y) * (1 - Math.exp(-18 * dt));
      else pos.y = floor;
      v.y = 0; this.grounded = true;
    } else this.grounded = false;

    hero.group.quaternion.setFromAxisAngle(UP, this.heading);

    const s = this.state;
    s.speed = Math.hypot(v.x, v.z);
    s.grounded = this.grounded;
    s.mode = this.rollTime > 0 ? 'DODGE_ROLL' : !this.grounded ? (v.y > 0 ? 'JUMP' : 'FALL')
      : s.speed > 5 ? 'SPRINT' : s.speed > 3 ? 'RUN' : s.speed > 0.25 ? 'WALK' : 'IDLE';
    this._feet('L', 'groundHeightL', s.groundNormalL);
    this._feet('R', 'groundHeightR', s.groundNormalR);
    hero.update(dt, s);
  }

  _feet(side, key, normal) {
    this.hero.getFootPosition(side, _f);
    const e = 0.08, h = this.ground(_f.x, _f.z);
    this.state[key] = h;
    _n.set(this.ground(_f.x - e, _f.z) - this.ground(_f.x + e, _f.z), 2 * e,
      this.ground(_f.x, _f.z - e) - this.ground(_f.x, _f.z + e)).normalize();
    normal.copy(_n.y > 0.75 ? _n : UP);             // ignore stair edges
  }
}
