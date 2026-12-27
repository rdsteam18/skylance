// src/entities/NPCCharacter.js  (Three.js r180)
// Random adult NPCs: one SkinnedMesh and one draw call each. Faces +Z.
//
//   const npc = new NPCCharacter({ seed: 42, envMap });
//   scene.add(npc.group);
//   npc.update(dt, { mode: 'WALK', speed: 1.3 }, camera.position.distanceTo(npc.group.position));
//
// Modes: IDLE, WALK, RUN, SIT, TALK, WAVE. The game moves and turns `group`.
import * as THREE from 'three';
import { buildNPCBody, randomTraits } from './NPCBody.js';
import { npcPose } from './NPCPose.js';

const _euler = new THREE.Euler();
const _q = new THREE.Quaternion();
let sharedMaterial = null, sharedEnv = null, users = 0;

export class NPCCharacter {
  constructor({ seed = 1, envMap = null, detail = 'high', traits = {} } = {}) {
    this.traits = randomTraits(seed, traits);
    const data = buildNPCBody(this.traits, detail);

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(data.position, 3));
    geo.setAttribute('normal', new THREE.BufferAttribute(data.normal, 3));
    // vertex colours are authored in sRGB; three expects linear
    const c = new THREE.Color(), col = data.color;
    for (let i = 0; i < col.length; i += 3) {
      c.setRGB(Math.min(1, col[i]), Math.min(1, col[i + 1]), Math.min(1, col[i + 2]), THREE.SRGBColorSpace);
      col[i] = c.r; col[i + 1] = c.g; col[i + 2] = c.b;
    }
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(data.skinIndex, 4));
    geo.setAttribute('skinWeight', new THREE.BufferAttribute(data.skinWeight, 4));
    geo.setIndex(new THREE.BufferAttribute(data.index, 1));

    if (!sharedMaterial || sharedEnv !== envMap) {
      sharedMaterial = new THREE.MeshStandardMaterial({
        vertexColors: true, roughness: 0.72, metalness: 0, envMap, side: THREE.DoubleSide,
      });
      sharedEnv = envMap;
    }
    this.material = sharedMaterial;
    users++;

    this.bones = data.bones.map((b) => { const bone = new THREE.Bone(); bone.name = b.name; return bone; });
    data.bones.forEach((b, i) => {
      const p = b.parent < 0 ? [0, 0, 0] : data.bones[b.parent].position;
      this.bones[i].position.set(b.position[0] - p[0], b.position[1] - p[1], b.position[2] - p[2]);
      if (b.parent >= 0) this.bones[b.parent].add(this.bones[i]);
    });

    this.mesh = new THREE.SkinnedMesh(geo, this.material);
    this.mesh.castShadow = true;
    this.mesh.add(this.bones[0]);
    this.mesh.updateMatrixWorld(true);
    this.mesh.bind(new THREE.Skeleton(this.bones));
    // rest-pose bounds, padded for swinging limbs, so culling stays cheap and correct
    this.mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, this.traits.height / 2, 0), this.traits.height * 0.75);
    this.group = new THREE.Group();
    this.group.add(this.mesh);

    this._hipY = data.bones[0].position[1];
    this._pose = new Float32Array(this.bones.length * 3);
    this._time = (seed % 97) * 0.37;    // desynchronise the crowd
    this._phase = this._time;
    this._skipped = 0;
  }

  update(dt, { mode = 'IDLE', speed = 0 } = {}, cameraDistance = 0) {
    this._skipped += dt;
    const interval = cameraDistance > 60 ? 0.2 : cameraDistance > 25 ? 1 / 20 : 0;
    if (this._skipped < interval) return;
    dt = Math.min(this._skipped, 0.25);
    this._skipped = 0;
    this._time += dt;
    const s = this.traits.height / 1.754;
    if (mode === 'WALK' || mode === 'RUN') this._phase += dt * Math.PI * 2 * (0.55 + (speed || (mode === 'RUN' ? 3.5 : 1.3)) * 0.27 / s);

    const hipDrop = npcPose(this._pose, mode, this._time, this._phase, this.traits);
    const ease = 1 - Math.exp(-12 * dt), p = this._pose;
    for (let i = 0; i < this.bones.length; i++) {
      _euler.set(p[i * 3], p[i * 3 + 1], p[i * 3 + 2], 'YXZ');
      this.bones[i].quaternion.slerp(_q.setFromEuler(_euler), ease);
    }
    const hips = this.bones[0].position;
    hips.y += (this._hipY + hipDrop * s - hips.y) * ease;
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.skeleton.dispose();
    if (this.group.parent) this.group.parent.remove(this.group);
    if (--users === 0 && sharedMaterial) { sharedMaterial.dispose(); sharedMaterial = null; }
  }
}
