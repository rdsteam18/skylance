// src/creatures/Wildlife.js  (Three.js r180) — draws CreatureSim and dropped items.
import * as THREE from 'three';
import { CreatureSim } from './CreatureSim.js';
import { MODELS, animateCreature } from './CreatureModels.js';

const DROP_COLOUR = { rawMeat: 0xc4504a, rawChicken: 0xe0a890, hide: 0x8a6238, feather: 0xf0f0f0, fang: 0xece4cc, gel: 0x6fcf5c, stone: 0x9a9ca0, crystal: 0x57e0d8, wood: 0x9a6a3c };
const _out = { y: 0, sy: 1 };

export class Wildlife {
  constructor(scene, { envMap = null, ground, collide } = {}) {
    this.sim = new CreatureSim({ ground, collide });
    this.group = new THREE.Group();
    scene.add(this.group);
    this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, envMap });
    this._geo = new Map();
    this.views = this.sim.list.map((c) => this._build(c));
    this.drops = [];
    this._dropGeo = new THREE.OctahedronGeometry(0.16);
    this._dropMat = {};
  }

  _species(kind) {
    if (!this._geo.has(kind)) {
      this._geo.set(kind, MODELS[kind]().map((p) => {
        const d = p.geo.finish(1), geo = new THREE.BufferGeometry(), c = new THREE.Color(), col = d.color;
        for (let i = 0; i < col.length; i += 3) {
          c.setRGB(col[i], col[i + 1], col[i + 2], THREE.SRGBColorSpace);
          col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
        }
        geo.setAttribute('position', new THREE.BufferAttribute(d.position, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(d.normal, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        geo.setIndex(new THREE.BufferAttribute(d.index, 1));
        return { name: p.name, parent: p.parent, at: p.at, geo };
      }));
    }
    return this._geo.get(kind);
  }

  _build(c) {
    const root = new THREE.Group(), parts = {};
    for (const p of this._species(c.kind)) {
      const mesh = new THREE.Mesh(p.geo, this.material);
      mesh.castShadow = true;
      mesh.position.set(p.at[0], p.at[1], p.at[2]);
      (p.parent ? parts[p.parent] : root).add(mesh);
      parts[p.name] = mesh;
    }
    this.group.add(root);
    const view = { c, root, parts, baseY: parts.body.position.y };
    view.set = (name, x, y, z) => { const m = view.parts[name]; if (m) m.rotation.set(x, y, z); };
    return view;
  }

  drop(id, n, x, y, z) {
    this._dropMat[id] ||= new THREE.MeshStandardMaterial({ color: DROP_COLOUR[id] || 0xffffff, emissive: DROP_COLOUR[id] || 0, emissiveIntensity: 0.35 });
    const mesh = new THREE.Mesh(this._dropGeo, this._dropMat[id]);
    mesh.position.set(x, y + 0.3, z);
    this.group.add(mesh);
    this.drops.push({ id, n, mesh, x, y, z, t: 0 });
  }

  update(dt, player, time, onPickup) {
    const lp = {
      x: player.x - this.group.position.x,
      y: player.y - this.group.position.y,
      z: player.z - this.group.position.z,
    };
    this.sim.update(dt, lp);
    for (let i = 0; i < this.views.length; i++) {
      const v = this.views[i], c = v.c;
      const far = Math.hypot(c.pos.x - lp.x, c.pos.z - lp.z) > 70;
      v.root.visible = !far && !(c.state === 'dead' && c.t > 2.5);
      if (!v.root.visible) continue;
      v.root.position.set(c.pos.x, c.pos.y, c.pos.z);
      v.root.rotation.set(0, c.heading, 0);
      if (c.state === 'dead') {
        const k = Math.min(1, c.t / 0.5);
        if (c.kind === 'tree') v.root.rotation.z = k * k * 1.5;
        else if (c.kind === 'rock' || c.kind === 'golem' || c.kind === 'slime') v.root.scale.setScalar(Math.max(0.01, 1 - k));
        else v.root.rotation.z = k * 1.55;
        v.root.position.y = c.pos.y - c.alt * k - Math.max(0, c.t - 1.6) * 0.4;
        continue;
      }
      v.root.scale.setScalar(1 + c.hurt * 0.35);
      animateCreature(c, v.set, time, _out);
      v.parts.body.position.y = v.baseY + _out.y;
      v.parts.body.scale.set(1 / Math.sqrt(_out.sy), _out.sy, 1 / Math.sqrt(_out.sy));
    }
    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i];
      d.t += dt;
      d.mesh.rotation.y += dt * 2;
      d.mesh.position.y = d.y + 0.3 + Math.sin(d.t * 3) * 0.08;
      if (d.t > 0.4 && Math.hypot(d.x - lp.x, d.z - lp.z) < 1.3 && Math.abs(d.y - lp.y) < 1.6) {
        d.n = onPickup(d.id, d.n);
        if (!d.n) { this.group.remove(d.mesh); this.drops.splice(i, 1); }
        else d.t = -3;
      } else if (d.t > 120) { this.group.remove(d.mesh); this.drops.splice(i, 1); }
    }
  }
}
