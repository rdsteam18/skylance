// src/entities/NPCPose.js
// Writes Euler angles (x, y, z per bone, order YXZ) into `p`; returns the hip height offset in metres.
// -X swings a limb forward, +X bends a knee.
import { BONES } from './NPCBody.js';

const B = {};
BONES.forEach((b, i) => { B[b[0]] = i * 3; });

export function npcPose(p, mode, time, phase, traits) {
  p.fill(0);
  const breathe = Math.sin(time * 1.6);
  const stoop = traits.old ? 0.14 : 0;
  let drop = 0;
  p[B.spine] = stoop;
  p[B.chest] = stoop * 0.8 + breathe * 0.018;
  p[B.neck] = -stoop;
  p[B.upperArmL + 2] = 0.07; p[B.upperArmR + 2] = -0.07;
  p[B.forearmL] = -0.16; p[B.forearmR] = -0.16;

  if (mode === 'STRIKE') {
    p[B.upperArmR] = -1.29;
    p[B.forearmR] = -.28;
    p[B.chest + 1] = .35;
    p[B.spine] = .21;
    p[B.upperArmL] = .34;
    p[B.thighL] = -.19;
    drop = -.035;
  } else if (mode === 'WALK' || mode === 'RUN') {
    const run = mode === 'RUN' ? 1 : 0;
    const amp = run ? 0.82 : traits.old ? 0.3 : 0.46;
    for (let i = 0; i < 2; i++) {
      const ph = phase + i * Math.PI, sn = Math.sin(ph), swing = Math.max(0, Math.cos(ph));
      const thigh = i ? B.thighR : B.thighL, shin = i ? B.shinR : B.shinL, foot = i ? B.footR : B.footL;
      const arm = i ? B.upperArmR : B.upperArmL, fore = i ? B.forearmR : B.forearmL;
      p[thigh] = -sn * amp - run * 0.2;
      p[shin] = 0.06 + swing * (run ? 1.6 : 0.95);
      p[foot] = -(p[thigh] + p[shin]) * 0.75;
      p[arm] = sn * amp * 0.8;
      p[fore] = -(run ? 1.4 : 0.28) + sn * 0.18;
    }
    drop = Math.abs(Math.cos(phase)) * (run ? 0.055 : 0.025) - (run ? 0.07 : 0.028);
    p[B.hips + 1] = -Math.sin(phase) * 0.07;
    p[B.chest + 1] = Math.sin(phase) * 0.13;
    p[B.spine] += run * 0.2;
  } else if (mode === 'SIT') {          // place the group so the seat is about 0.45 m up
    drop = -0.4;
    for (let i = 0; i < 2; i++) {
      p[i ? B.thighR : B.thighL] = -1.52;
      p[(i ? B.thighR : B.thighL) + 2] = i ? -0.08 : 0.08;
      p[i ? B.shinR : B.shinL] = 1.48;
      p[i ? B.upperArmR : B.upperArmL] = -0.3;
      p[i ? B.forearmR : B.forearmL] = -0.95;
    }
    p[B.spine] += 0.04;
  } else {
    const shift = Math.sin(time * 0.5);
    p[B.hips + 2] = shift * 0.025; p[B.spine + 2] = -shift * 0.025;
    p[B.head + 1] = Math.sin(time * 0.31) * Math.sin(time * 0.17) * 0.6;
    if (mode === 'TALK') {
      p[B.upperArmR] = -0.35 - Math.sin(time * 2.1) * 0.15;
      p[B.forearmR] = -1.25 - Math.sin(time * 3.3) * 0.3;
      p[B.handR + 1] = Math.sin(time * 2.7) * 0.5;
      p[B.head] = Math.sin(time * 4.2) * 0.05;
      p[B.head + 1] *= 0.3;
    } else if (mode === 'WAVE') {
      p[B.upperArmR] = -0.15; p[B.upperArmR + 2] = -2.1;
      p[B.forearmR] = -0.2; p[B.forearmR + 2] = -0.6 + Math.sin(time * 9) * 0.35;
    }
  }
  return drop;
}
