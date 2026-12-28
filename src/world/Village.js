// src/world/Village.js  (Three.js r180)
// Renders VillageData, animates doors and hides roofs while the player is indoors.
import * as THREE from 'three';
import { buildVillage, groundAt, collide, rayDistance, houseAt } from './VillageData.js';

export class Village {
  constructor({ seed = 2026, envMap = null } = {}) {
    this.world = buildVillage(seed);
    this.group = new THREE.Group();
    this._geometries = [];
    this.material = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: 0.9, metalness: 0, envMap, side: THREE.DoubleSide, flatShading: true,
    });
    this._add(this.world.ground, false);
    this._add(this.world.scenery, true);
    this._knobGeo = new THREE.BoxGeometry(0.08, 0.14, 0.16);
    this._knobMat = new THREE.MeshStandardMaterial({ color: 0xe3a844, roughness: 0.35, metalness: 0.7, envMap });
    this._geometries.push(this._knobGeo);
    this.houses = this.world.houses.map((h) => {
      const view = {
        data: h,
        base: this._add(h.base, true),
        upper: h.upper.p.length ? this._add(h.upper, true) : null,
        roof: this._add(h.roof, true),
      };
      const d = h.door;
      const pivot = new THREE.Group();
      pivot.position.set(d.hinge[0], d.hinge[1], d.hinge[2]);
      const geo = new THREE.BoxGeometry(d.width, 2.66, 0.09).translate(d.width / 2, 1.33, 0);
      this._geometries.push(geo);
      const leaf = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: d.colour, roughness: 0.7, envMap }));
      leaf.castShadow = true;
      pivot.add(leaf);
      const knob = new THREE.Mesh(this._knobGeo, this._knobMat);
      knob.position.set(d.width - 0.18, 1.02, 0);
      pivot.add(knob);
      pivot.rotation.y = d.quarter * Math.PI / 2;
      this.group.add(pivot);
      view.pivot = pivot; view.leaf = leaf;
      return view;
    });
    this.current = null;
  }

  _add(data, shadow) {
    const geo = new THREE.BufferGeometry();
    const col = new Float32Array(data.c);
    const c = new THREE.Color();
    for (let i = 0; i < col.length; i += 3) {
      c.setRGB(col[i], col[i + 1], col[i + 2], THREE.SRGBColorSpace);
      col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
    }
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(data.p), 3));
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.computeVertexNormals();
    const mesh = new THREE.Mesh(geo, this.material);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    this._geometries.push(geo);
    this.group.add(mesh);
    return mesh;
  }

  groundAt(x, z, feet) {
    const ox = this.group.position.x, oy = this.group.position.y, oz = this.group.position.z;
    const lx = x - ox, lz = z - oz;
    if (Math.abs(lx) > 92 || Math.abs(lz) > 92) return -Infinity;
    return groundAt(this.world, lx, lz, feet - oy) + oy;
  }
  collide(pos, vel) {
    const ox = this.group.position.x, oy = this.group.position.y, oz = this.group.position.z;
    const lx = pos.x - ox, ly = pos.y - oy, lz = pos.z - oz;
    if (Math.abs(lx) > 94 || Math.abs(lz) > 94) return;
    const local = { x: lx, y: ly, z: lz };
    collide(this.world, local, vel);
    if (this.houses[0]?.replaced && Math.abs(local.x)<8.45 && Math.abs(local.z+70)<6.4 && ly<7.5) {
      if (8.45-Math.abs(local.x)<6.4-Math.abs(local.z+70)) local.x=Math.sign(local.x||1)*8.45
      else local.z=-70+Math.sign(local.z+70||1)*6.4
    }
    pos.x = local.x + ox;
    pos.y = local.y + oy;
    pos.z = local.z + oz;
  }
  rayDistance(o, dir, max) { return rayDistance(this.world, o.x, o.y, o.z, dir.x, dir.y, dir.z, max); }

  update(dt, player) {
    // Support world-offset placement cleanly
    const lx = player.x - this.group.position.x;
    const ly = player.y - this.group.position.y;
    const lz = player.z - this.group.position.z;
    const inside = houseAt(this.world, lx, lz);
    this.current = inside;
    for (let i = 0; i < this.houses.length; i++) {
      const v = this.houses[i], d = v.data.door;
      if (v.replaced) continue;
      const near = Math.hypot(lx - d.centre[0], lz - d.centre[2]) < 2.6 && ly < 2;
      d.open += ((near ? 1 : 0) - d.open) * (1 - Math.exp(-7 * dt));
      v.pivot.rotation.y = d.quarter * Math.PI / 2 + d.open * 1.9;
      const here = inside === v.data;
      v.roof.visible = !here;
      if (v.upper) v.upper.visible = !here || ly > 2.2;
    }
  }

  dispose() {
    this._geometries.forEach((g) => g.dispose());
    this.houses.forEach((h) => h.leaf.material.dispose());
    this._knobMat.dispose();
    this.material.dispose();
  }
}
