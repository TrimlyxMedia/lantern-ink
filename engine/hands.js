import * as THREE from 'three';
import { makeGrip } from './grip.js';
const solver = makeGrip(THREE);
const G = solver;
const v3 = (...args) => new THREE.Vector3(...args),
  D2R = Math.PI / 180;

// Return the body's shared skeleton for an Actor.
export const skel = (actor) => actor.parts.body.skeleton;
// Return upper arm, forearm, wrist and 15 finger bones for Left or Right.
export function chain(actor, side) {
  const hand = solver.handModel(skel(actor), side);
  return [hand.A.upper, hand.A.lower, hand.A.hand, ...solver.FINGERS.flatMap((name) => hand.fingers[name].ph.map((joint) => joint.bone))];
}
const segseg = (p1, q1, p2, q2) => {
  const d1 = q1.clone().sub(p1),
    d2 = q2.clone().sub(p2),
    r = p1.clone().sub(p2),
    a = d1.dot(d1),
    e = d2.dot(d2),
    f = d2.dot(r),
    c = d1.dot(r),
    b = d1.dot(d2),
    den = a * e - b * b;
  const cl = (x) => Math.min(1, Math.max(0, x));
  let s = den > 1e-12 ? cl((b * f - c * e) / den) : 0,
    t = (b * s + f) / e;
  if (t < 0) {
    t = 0;
    s = cl(-c / a);
  } else if (t > 1) {
    t = 1;
    s = cl((b - c) / a);
  }
  return p1.clone().addScaledVector(d1, s).distanceTo(p2.clone().addScaledVector(d2, t));
};
function solveThumb(M, side, L) {
  const H = G.handModel(skel(M), side),
    T = H.fingers.thumb.ph,
    q = new THREE.Quaternion();
  const sc = (b) => b.getWorldScale(v3()).x,
    qa = (a, d) => q.setFromAxisAngle(a, d * D2R).clone();
  const cap = (p) => {
    const a = v3().setFromMatrixPosition(p.bone.matrixWorld),
      b = p.dir
        .clone()
        .multiplyScalar(Math.max(0.004, p.len - (p === T[2] ? p.r : 0)))
        .applyMatrix4(p.bone.matrixWorld);
    return [a, b, p.r * sc(p.bone)];
  };
  H.A.hand.updateMatrixWorld(true);
  const u = L.userData,
    h = u.rl / 2 - u.rr,
    R0 = [v3(-h, 0, 0).applyMatrix4(L.matrixWorld), v3(h, 0, 0).applyMatrix4(L.matrixWorld), u.rr * L.scale.x];
  const F = ['index', 'middle'].flatMap((f) => H.fingers[f].ph.map(cap));
  const I = H.fingers.index.ph.map(cap);
  const set = (x) => {
    T[0].bone.quaternion.copy(T[0].open).multiply(qa(T[0].axis, x[1])).premultiply(qa(T[0].opp, x[0]));
    T[1].bone.quaternion.copy(T[1].open).multiply(qa(T[1].axis, x[2]));
    T[2].bone.quaternion.copy(T[2].open).multiply(qa(T[2].axis, x[3]));
    T[0].bone.updateMatrixWorld(true);
  };
  const lim = [
    [-50, 95],
    [-35, 55],
    [-10, 65],
    [-8, 75],
  ];
  let info;
  const cost = (x) => {
    set(x);
    const C = T.map(cap);
    let pen = 0,
      dr = 9;
    C.forEach((c, k) => {
      const g = segseg(c[0], c[1], R0[0], R0[1]) - c[2] - R0[2];
      pen += Math.max(0, 0.0004 - g);
      if (k === 2) dr = g;
      if (k) for (const f of F) pen += Math.max(0, 0.0002 - (segseg(c[0], c[1], f[0], f[1]) - c[2] - f[2]));
    });
    const di = Math.min(...I.slice(1).map((f) => segseg(C[2][0], C[2][1], f[0], f[1]) - C[2][2] - f[2]));
    info = { dr: dr * 1000, di: di * 1000, pen: pen * 1000 };
    return (
      pen * 40000 +
      Math.max(0, dr - 0.001) * 2500 +
      Math.max(0, di - 0.002) * 500 +
      0.0012 * (x[2] * x[2] + x[3] * x[3]) +
      0.0006 * (x[1] * x[1]) +
      0.0004 * x[0] * x[0]
    );
  };
  let best = null;
  for (const o of [-20, 15, 45, 75])
    for (const f of [-15, 20])
      for (const e of [15, 45]) {
        let x = [o, f, e, e],
          c = cost(x);
        for (let st = 16; st >= 0.5; st /= 2)
          for (let it = 0; it < 6; it++) {
            let ch = false;
            for (let k = 0; k < 4; k++)
              for (const d of [-st, st]) {
                const y = x.slice();
                y[k] = Math.min(lim[k][1], Math.max(lim[k][0], y[k] + d));
                const cy = cost(y);
                if (cy < c - 1e-6) {
                  x = y;
                  c = cy;
                  ch = true;
                }
              }
            if (!ch) break;
          }
        if (!best || c < best.c) best = { x, c };
      }
  cost(best.x);
  return { x: best.x.map((v) => +v.toFixed(1)), ...info, q: T.map((p) => p.bone.quaternion.clone()), bones: T.map((p) => p.bone) };
}
const fingerVerts = (M, side) => {
  const g = M.parts.body.geometry,
    SI = g.attributes.skinIndex,
    SW = g.attributes.skinWeight,
    nm = M.parts.body.skeleton.bones.map((b) => M.nm(b)),
    V = {};
  for (let i = 0; i < SI.count; i++) {
    let b = 0,
      w = -1;
    for (let k = 0; k < 4; k++)
      if (SW.getComponent(i, k) > w) {
        w = SW.getComponent(i, k);
        b = SI.getComponent(i, k);
      }
    const m = nm[b].match(new RegExp('^' + side + 'Hand(Thumb|Index|Middle|Ring|Pinky)?'));
    if (m) {
      const f = (m[1] || 'palm').toLowerCase();
      (V[f] = V[f] || []).push(i);
    }
  }
  return V;
};
/** fingers on the wooden roll: the real skin may press in by at most ~1 mm. Returns the extra angles per finger, reused for the whole shot */
function settleRoll(M, side, L, prev) {
  const H = G.handModel(skel(M), side),
    V = fingerVerts(M, side),
    inv = L.matrixWorld.clone().invert(),
    sc = L.scale.x,
    { rr, rl } = L.userData,
    t = v3();
  const dep = (ids) => {
    let d = -9;
    M.skinned(
      'body',
      (i, p) => {
        t.copy(p).applyMatrix4(inv);
        d = Math.max(d, Math.min(rr - Math.hypot(t.y, t.z), rl / 2 - Math.abs(t.x)));
      },
      ids,
    );
    return d * sc * 1000;
  };
  const res = { palm: +dep(V.palm).toFixed(2) },
    turn = {};
  for (const f of G.FINGERS) {
    const T = H.fingers[f].ph,
      q0 = T.map((p) => p.bone.quaternion.clone()),
      q = new THREE.Quaternion();
    const set = (x) => {
      T.forEach((p, i) => p.bone.quaternion.copy(q0[i]).multiply(q.setFromAxisAngle(p.axis, x[i] * D2R)));
      T[0].bone.updateMatrixWorld(true);
    };
    const d0 = dep(V[f]);
    const cost = (x) => {
      set(x);
      const d = dep(V[f]);
      return (
        Math.max(0, d - 0.45) * 40 + Math.max(0, 0.05 - d) * 8 + 0.03 * Math.hypot(...x) + 0.05 * Math.hypot(...x.map((v, i) => v - x0[i]))
      );
    };
    const x0 = prev ? prev[f] : [0, 0, 0];
    let x = x0.slice(),
      c = cost(x);
    for (let st = 8; st >= 0.5; st /= 2)
      for (let it = 0; it < 6; it++) {
        let ch = false;
        for (let k = 0; k < 3; k++)
          for (const d of [-st, st]) {
            const y = x.slice();
            y[k] = Math.max(-30, Math.min(30, y[k] + d));
            const cy = cost(y);
            if (cy < c - 1e-4) {
              x = y;
              c = cy;
              ch = true;
            }
          }
        if (!ch) break;
      }
    set(x);
    res[f] = [x.map((v) => +v.toFixed(1)).join(','), +d0.toFixed(1), +dep(V[f]).toFixed(1)];
    turn[f] = x;
  }
  return { res, turn };
}
const quat = () => new THREE.Quaternion();
function axes(z, y) {
  z = z.clone().normalize();
  y = y.clone().addScaledVector(z, -z.dot(y)).normalize();
  return quat().setFromRotationMatrix(new THREE.Matrix4().makeBasis(y.clone().cross(z), y, z));
}
function minimize(x, bounds, cost) {
  let c = cost(x);
  for (let h = 16; h >= 0.25; h /= 2)
    for (let j = 0; j < 5; j++) {
      let change = false;
      for (let k = 0; k < x.length; k++)
        for (const d of [-h, h]) {
          const y = x.slice();
          y[k] = Math.max(bounds[k][0], Math.min(bounds[k][1], y[k] + d));
          const v = cost(y);
          if (v < c - 1e-8) {
            x = y;
            c = v;
            change = true;
          }
        }
      if (!change) break;
    }
  return { x, c: cost(x) };
}
function curl(H, f, x) {
  const ph = H.fingers[f].ph;
  ph.forEach((p, i) => p.bone.quaternion.copy(p.open).multiply(quat().setFromAxisAngle(p.axis, x[i] * D2R)));
  if (f === 'thumb') ph[0].bone.quaternion.premultiply(quat().setFromAxisAngle(ph[0].opp, x[3] * D2R));
  else ph[0].bone.quaternion.premultiply(quat().setFromAxisAngle(H.n, x[3] * D2R));
  ph[0].bone.updateMatrixWorld(true);
}
function fitHand(M, side) {
  const H = G.handModel(skel(M), side),
    hand = H.A.hand,
    verts = fingerVerts(M, side),
    v = v3();
  const loc = (a, l, n) => v3().addScaledVector(H.a, a).addScaledVector(H.l, l).addScaledVector(H.n, n);
  const rot = axes(H.a, H.n.clone().negate()).invert();
  const offset = v3();
  const A = new THREE.Matrix4().compose(offset, rot, v3(1, 1, 1)).multiply(hand.matrixWorld.clone().invert());
  const near = (ids) => {
    let d = 1e4;
    M.skinned(
      'body',
      (i, p) => {
        v.copy(p).applyMatrix4(A);
        d = Math.min(d, 1000 * v.y);
      },
      ids,
    );
    return d;
  };
  const palm = near(verts.palm),
    fingerQ = [],
    info = { palm };
  const starts = [
    [22, 13, 10, 19],
    [-14, -6, 2, 1],
    [-15, -7, 1, 0],
    [-14, -6, 1, 0],
    [-16, -9, 0, 0],
  ];
  for (const [i, f] of G.FINGERS.entries()) {
    const ids = verts[f],
      ph = H.fingers[f].ph,
      start = starts[i],
      thumb = i === 0;
    const joint = ph[2].bone,
      SI = M.parts.body.geometry.attributes.skinIndex;
    const tip = ids.filter((j) => M.parts.body.skeleton.bones[SI.getX(j)] === joint);
    const cost = (x) => {
      curl(H, f, x);
      const d = near(ids) - palm,
        end = near(tip.length ? tip : ids) - palm;
      const err = x.reduce((c, a, k) => c + (a - start[k]) ** 2, 0);
      return Math.max(0, -d - 0.08) ** 2 * 50 + (d - 0.06) ** 2 + 0.33 * (end - 0.18) ** 2 + err * 0.0014;
    };
    const bounds = thumb
      ? [
          [-32, 62],
          [-18, 60],
          [-8, 65],
          [-52, 96],
        ]
      : [
          [-29, 72],
          [-18, 85],
          [-14, 53],
          [-19, 19],
        ];
    let best = minimize(start, bounds, cost);
    if (thumb)
      for (const a of [-35, 0, 38, 80]) {
        const e = minimize([20, 15, 13, a], bounds, cost);
        if (e.c < best.c) best = e;
      }
    curl(H, f, best.x);
    info[f] = [near(ids) - palm, best.x];
    for (const p of ph) fingerQ.push(p.bone.quaternion.clone());
  }
  offset.y = -palm * 0.001 + 0.0005;
  return { rot, offset, fingerQ, info, verts };
}

// Solve once in the bind wrist frame. The same fit then follows any rigid target.
const cache = new WeakMap();
function fit(actor, side, radius, length) {
  let fits = cache.get(actor);
  if (!fits) cache.set(actor, (fits = new Map()));
  const key = [side, radius, length].join('/');
  if (fits.has(key)) return fits.get(key);
  const bones = chain(actor, side),
    saved = [];
  for (let bone = bones[2]; bone?.isBone; bone = bone.parent) {
    saved.push([bone, bone.quaternion.clone()]);
    const rest = actor.rest[actor.nm(bone)];
    bone.quaternion
      .copy(rest.par ? actor.rest[rest.par].q : actor.parentQ)
      .invert()
      .multiply(rest.q);
  }
  const hand = solver.handModel(skel(actor), side);
  for (const finger of Object.values(hand.fingers))
    for (const joint of finger.ph) {
      saved.push([joint.bone, joint.bone.quaternion.clone()]);
      joint.bone.quaternion.copy(joint.open);
    }
  actor.fig.updateMatrixWorld(true);
  const result = radius ? rollFit(actor, side, hand, radius, length) : fitHand(actor, side);
  for (const [bone, rotation] of saved) bone.quaternion.copy(rotation);
  actor.fig.updateMatrixWorld(true);
  fits.set(key, result);
  return result;
}
function rollFit(actor, side, hand, radius, length) {
  const rot = axes(hand.a, hand.n.clone().negate()).invert();
  const offset = hand.palm.clone().negate().applyQuaternion(rot);
  offset.z -= (0.021 * hand.hl) / 0.1;
  offset.y += radius + 0.0028;
  const roll = new THREE.Mesh(new THREE.CylinderGeometry(radius + 0.0014, radius + 0.0014, length, 20).rotateZ(Math.PI / 2));
  roll.userData = { rr: radius, rl: length };
  const wrist = hand.A.hand;
  roll.quaternion.copy(wrist.getWorldQuaternion(quat())).multiply(rot.clone().invert());
  const place = () => {
    roll.position.copy(wrist.getWorldPosition(v3())).sub(offset.clone().applyQuaternion(roll.quaternion));
    roll.updateMatrixWorld(true);
  };
  const verts = fingerVerts(actor, side),
    p = v3();
  for (let pass = 0; pass < 3; pass++) {
    place();
    const inverse = roll.matrixWorld.clone().invert();
    let gap = Infinity;
    actor.skinned(
      'body',
      (i, point) => {
        p.copy(point).applyMatrix4(inverse);
        gap = Math.min(gap, Math.max(Math.hypot(p.y, p.z) - radius, Math.abs(p.x) - length / 2));
      },
      verts.palm,
    );
    offset.y += 0.0003 - gap;
  }
  place();
  solver.closeFingers(skel(actor), side, roll, 'power');
  solveThumb(actor, side, roll);
  settleRoll(actor, side, roll);
  const fingerQ = chain(actor, side)
    .slice(3)
    .map((bone) => bone.quaternion.clone());
  roll.geometry.dispose();
  roll.material.dispose();
  return { verts, rot, offset, fingerQ };
}

function applyFit(actor, side, fit, point, rotation, pole) {
  const bones = chain(actor, side),
    wrist = side + 'Hand',
    forearm = side + 'ForeArm',
    pose = actor.W;
  const target = fit.offset.clone().applyQuaternion(rotation).add(point);
  const turn = rotation.clone().multiply(fit.rot);
  actor.ik(side, { to: target.toArray(), pole });
  const axis = pose[wrist].p.clone().sub(pose[forearm].p).normalize();
  const delta = turn
    .clone()
    .multiply(actor.rest[wrist].q.clone().invert())
    .multiply(actor.rest[forearm].q)
    .multiply(pose[forearm].q.clone().invert());
  const twist = axis.x * delta.x + axis.y * delta.y + axis.z * delta.z;
  const angle = 2 * Math.atan2(twist * Math.sign(delta.w), Math.abs(delta.w));
  pose[forearm].q.premultiply(quat().setFromAxisAngle(axis, angle * 0.82));
  pose[wrist].q.copy(turn);
  actor.commit();
  bones.slice(3).forEach((bone, i) => bone.quaternion.copy(fit.fingerQ[i]));
  bones[2].updateMatrixWorld(true);
  for (const bone of bones.slice(2)) {
    const world = pose[actor.nm(bone)];
    bone.getWorldQuaternion(world.q);
    bone.getWorldPosition(world.p);
  }
}

// Grip a +X roll at world Vector3 and Quaternion, in metres. Options are radius, length, pitch in radians and an elbow pole array.
export function handle(actor, side, point, rotation, { radius = 0.0112, length = 0.104, pitch = 0, pole } = {}) {
  const frame = rotation.clone().multiply(quat().setFromAxisAngle(v3(1, 0, 0), -pitch));
  applyFit(actor, side, fit(actor, side, radius, length), point, frame, pole);
  return contact(actor, side, point, rotation, radius, length);
}
// Solve the roll of a places.lantern. Optional pitch in radians and elbow pole array. Returns a contact in mm.
export function lanternBail(actor, side, lantern, { pitch = 0, pole } = {}) {
  const { rl, rr } = lantern.userData;
  const scale = lantern.getWorldScale(v3()).x;
  return handle(actor, side, lantern.getWorldPosition(v3()), lantern.getWorldQuaternion(quat()), {
    pitch,
    pole,
    length: rl * scale,
    radius: rr * scale,
  });
}
// Plant a hand at world Vector3 in metres. Quaternion maps +Y to the outward normal and +Z along the fingers. Optional pole is an array.
export function flatHand(actor, side, point, rotation, { pole } = {}) {
  applyFit(actor, side, fit(actor, side), point, rotation, pole);
  return contact(actor, side, point, rotation);
}

function contact(actor, side, point, rotation, radius, length) {
  const model = solver.handModel(skel(actor), side);
  const inverse = rotation.clone().invert(),
    p = v3(),
    gaps = [];
  for (const ids of Object.values(fit(actor, side, radius, length).verts)) {
    let nearest = Infinity;
    actor.skinned(
      'body',
      (index, vertex) => {
        p.copy(vertex).sub(point).applyQuaternion(inverse);
        const distance = radius ? Math.max(Math.hypot(p.y, p.z) - radius, Math.abs(p.x) - length / 2) : p.y;
        nearest = Math.min(nearest, 1000 * distance);
      },
      ids,
    );
    gaps.push(nearest);
  }
  const wrist = actor.bones[side + 'Hand'];
  return {
    name: side,
    gaps,
    gap_mm: Math.max(0, ...gaps),
    pen_mm: Math.max(0, ...gaps.map((value) => -value)),
    wrist_deg: wrist.quaternion.angleTo(model.arm.neutral) / D2R,
  };
}
