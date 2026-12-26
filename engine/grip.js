// The version of the grip solver, for a look at old projects.
export const VERSION = 'grip.js 1.1';

// Strip the optional rig prefix used as a bone naming convention. Return the case-sensitive joint name.
export const boneName = (name) => name.replace(/^mixamorig\d*[:_]?/i, '');

// Build the low-level arm, finger and surface solver for a Three namespace. Distances use metres, reports use mm.
export function makeGrip(THREE) {
  const V3 = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z),
    Q = () => new THREE.Quaternion(),
    M4 = () => new THREE.Matrix4();
  const D2R = Math.PI / 180,
    R2D = 180 / Math.PI,
    cl = (x, a, b) => Math.min(b, Math.max(a, x));
  const smooth = (t) => {
    t = cl(t, 0, 1);
    return t * t * (3 - 2 * t);
  };
  const FINGERS = ['thumb', 'index', 'middle', 'ring', 'pinky'];
  const THRESHOLDS = {
    palm_err_mm: 10,
    palm_err_flat_mm: 15,
    normal_err_deg: 25,
    axis_err_deg: 30,
    finger_pen_mm: 1.5,
    finger_gap_mm: 5,
    body_pen_mm: 0,
    prop_body_pen_mm: 0,
    pole_step_deg: 6,
  };

  // ---------------------------------------------------------------- rigs
  const ge = (s) => ({
    clavicle: `clavicle_${s}`,
    upper: `upperarm_${s}`,
    lower: `lowerarm_${s}`,
    hand: `hand_${s}`,
    fingers: Object.fromEntries(FINGERS.map((f) => [f, [1, 2, 3].map((i) => `${f}_0${i}_${s}`)])),
  });
  const mx = (W) => ({
    clavicle: `${W}Shoulder`,
    upper: `${W}Arm`,
    lower: `${W}ForeArm`,
    hand: `${W}Hand`,
    fingers: {
      thumb: [1, 2, 3].map((i) => `${W}HandThumb${i}`),
      index: [1, 2, 3].map((i) => `${W}HandIndex${i}`),
      middle: [1, 2, 3].map((i) => `${W}HandMiddle${i}`),
      ring: [1, 2, 3].map((i) => `${W}HandRing${i}`),
      pinky: [1, 2, 3].map((i) => `${W}HandPinky${i}`),
    },
  });
  const mp = (S) => ({
    clavicle: `shoulder01.${S}`,
    upper: `upperarm01.${S}`,
    lower: `lowerarm01.${S}`,
    hand: `wrist.${S}`,
    fingers: Object.fromEntries(FINGERS.map((f, k) => [f, [1, 2, 3].map((i) => `finger${k + 1}-${i}.${S}`)])),
  });
  const RIGS = {
    game_engine: {
      verified: true,
      arm: { R: ge('r'), L: ge('l') },
      body: {
        pelvis: 'pelvis',
        spine: ['spine_01', 'spine_02', 'spine_03'],
        neck: 'neck_01',
        head: 'Head',
        legs: { L: ['thigh_l', 'calf_l'], R: ['thigh_r', 'calf_r'] },
      },
    },
    humanoid: {
      verified: true,
      arm: { R: mx('Right'), L: mx('Left') },
      body: {
        pelvis: 'Hips',
        spine: ['Spine', 'Spine1', 'Spine2'],
        neck: 'Neck',
        head: 'Head',
        legs: { L: ['LeftUpLeg', 'LeftLeg'], R: ['RightUpLeg', 'RightLeg'] },
      },
    },
    mpfb_default: {
      verified: false,
      arm: { R: mp('R'), L: mp('L') },
      body: {
        pelvis: 'spine05',
        spine: ['spine04', 'spine03', 'spine02', 'spine01'],
        neck: 'neck01',
        head: 'head',
        legs: { L: ['upperleg01.L', 'lowerleg01.L'], R: ['upperleg01.R', 'lowerleg01.R'] },
      },
    },
  };
  const norm = (n) =>
    boneName(String(n))
      .toLowerCase()
      .replace(/[^a-z0-9]/g, '');
  const bonesOf = (sk) =>
    Array.isArray(sk.bones)
      ? sk.bones
      : (() => {
          const b = [];
          sk.traverse((o) => {
            if (o.isBone) b.push(o);
          });
          return b;
        })();
  const _rigCache = new WeakMap();
  /** detectRig(skeleton | root) -> { name, verified, bone(name), arm(side), body } */
  function detectRig(sk) {
    if (_rigCache.has(sk)) return _rigCache.get(sk);
    const bones = bonesOf(sk),
      byN = new Map(bones.map((b) => [norm(b.name), b]));
    let best = null;
    for (const [name, R] of Object.entries(RIGS)) {
      const want = [];
      for (const s of ['R', 'L']) {
        const a = R.arm[s];
        want.push(a.upper, a.lower, a.hand, ...Object.values(a.fingers).flat());
      }
      want.push(R.body.pelvis, R.body.neck, R.body.head);
      const hit = want.filter((n) => byN.has(norm(n))).length / want.length;
      if (!best || hit > best.hit) best = { name, R, hit };
    }
    if (!best || best.hit < 0.8)
      throw new Error(
        'grip.js: unknown rig (best ' + (best && best.name) + ' ' + (best ? (best.hit * 100).toFixed(0) : 0) + '% of bone names)',
      );
    const get = (n) => byN.get(norm(n)) || null,
      R = best.R;
    const arm = (s) => {
      const a = R.arm[sideKey(s)];
      return {
        clavicle: get(a.clavicle),
        upper: get(a.upper),
        lower: get(a.lower),
        hand: get(a.hand),
        fingers: Object.fromEntries(FINGERS.map((f) => [f, a.fingers[f].map(get)])),
      };
    };
    const body = {
      pelvis: get(R.body.pelvis),
      spine: R.body.spine.map(get).filter(Boolean),
      neck: get(R.body.neck),
      head: get(R.body.head),
      legs: { L: R.body.legs.L.map(get), R: R.body.legs.R.map(get) },
    };
    const out = { name: best.name, verified: R.verified, match: best.hit, bone: get, arm, body, bones };
    _rigCache.set(sk, out);
    return out;
  }
  const sideKey = (s) => (/^r/i.test(String(s)) ? 'R' : 'L');

  // ---------------------------------------------------------------- small maths
  const wpos = (o, v = V3()) => v.setFromMatrixPosition(o.matrixWorld);
  const wquat = (o, q = Q()) => {
    const p = V3(),
      s = V3();
    o.matrixWorld.decompose(p, q, s);
    return q;
  };
  const wscale = (o) => {
    const p = V3(),
      q = Q(),
      s = V3();
    o.matrixWorld.decompose(p, q, s);
    return (s.x + s.y + s.z) / 3;
  };
  /** rotation taking local basis (x, y) onto world basis (X, Y) */
  function basisQuat(x, y) {
    const a = x.clone().normalize(),
      b = y
        .clone()
        .sub(a.clone().multiplyScalar(y.dot(a)))
        .normalize(),
      c = a.clone().cross(b);
    return Q().setFromRotationMatrix(M4().makeBasis(a, b, c));
  }
  const mapQuat = (lx, ly, wx, wy) => basisQuat(wx, wy).multiply(basisQuat(lx, ly).invert());
  function setWorldQuat(b, wq) {
    const pq = wquat(b.parent);
    b.quaternion.copy(pq.invert().multiply(wq));
    b.updateMatrixWorld(true);
  }
  const qAxis = (ax, ang) => Q().setFromAxisAngle(ax.clone().normalize(), ang);
  function swingTwist(q, axis) {
    const r = V3(q.x, q.y, q.z),
      p = axis.clone().multiplyScalar(r.dot(axis));
    const tw = new THREE.Quaternion(p.x, p.y, p.z, q.w);
    if (tw.lengthSq() < 1e-12) tw.set(0, 0, 0, 1);
    tw.normalize();
    const twA = 2 * Math.atan2(V3(tw.x, tw.y, tw.z).dot(axis), tw.w);
    const sw = q.clone().multiply(tw.clone().invert());
    return { swing: sw, twist: tw, twistAngle: wrapA(twA) };
  }
  const wrapA = (a) => Math.atan2(Math.sin(a), Math.cos(a));
  const rotVec = (q) => {
    const qq = q.clone();
    if (qq.w < 0) {
      qq.x = -qq.x;
      qq.y = -qq.y;
      qq.z = -qq.z;
      qq.w = -qq.w;
    }
    const s = Math.sqrt(1 - Math.min(1, qq.w * qq.w));
    const ang = 2 * Math.acos(Math.min(1, qq.w));
    return s < 1e-9 ? V3() : V3(qq.x / s, qq.y / s, qq.z / s).multiplyScalar(ang);
  };
  const fromRotVec = (v) => {
    const a = v.length();
    return a < 1e-12 ? Q() : qAxis(v.clone().divideScalar(a), a);
  };
  const angDeg = (a, b) => Math.acos(cl(a.clone().normalize().dot(b.clone().normalize()), -1, 1)) * R2D;
  const pct = (arr, p) => {
    if (!arr.length) return NaN;
    const s = Float64Array.from(arr).sort();
    return s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
  };
  function segDist(p, a, b) {
    const ab = b.clone().sub(a),
      t = cl(p.clone().sub(a).dot(ab) / Math.max(1e-12, ab.lengthSq()), 0, 1);
    return p.distanceTo(a.clone().addScaledVector(ab, t));
  }

  // ---------------------------------------------------------------- bind data (rest pose, from the skeleton's bind matrices)
  const _bind = new WeakMap();
  function skinnedMeshesOf(skeleton) {
    let top = skeleton.bones[0];
    while (top.parent) top = top.parent;
    const out = [];
    top.traverse((o) => {
      if (o.isSkinnedMesh && o.skeleton === skeleton) out.push(o);
    });
    return out;
  }
  function bindData(skeleton) {
    if (_bind.has(skeleton)) return _bind.get(skeleton);
    const bones = skeleton.bones,
      W = new Map();
    bones.forEach((b, i) => W.set(b, skeleton.boneInverses[i].clone().invert()));
    const bw = (b) => W.get(b) || b.matrixWorld.clone();
    const local = (b) =>
      W.has(b.parent) ? W.get(b.parent).clone().invert().multiply(bw(b)) : M4().compose(b.position, b.quaternion, b.scale);
    // dominant-weight vertices per bone, in bind world space
    const verts = new Map();
    const vv = V3();
    for (const m of skinnedMeshesOf(skeleton)) {
      const g = m.geometry,
        P = g.attributes.position,
        SI = g.attributes.skinIndex,
        SW = g.attributes.skinWeight;
      if (!P || !SI) continue;
      for (let i = 0; i < P.count; i++) {
        let bi = -1,
          bwt = 0;
        for (let k = 0; k < 4; k++) {
          const w = SW.getComponent(i, k);
          if (w > bwt) {
            bwt = w;
            bi = SI.getComponent(i, k);
          }
        }
        if (bwt < 0.5 || bi < 0) continue;
        const b = bones[bi];
        vv.fromBufferAttribute(P, i).applyMatrix4(m.bindMatrix);
        if (!verts.has(b)) verts.set(b, []);
        verts.get(b).push(vv.x, vv.y, vv.z);
      }
    }
    const out = {
      bw,
      local,
      verts: (b) => verts.get(b) || [],
      pos: (b) => V3().setFromMatrixPosition(bw(b)),
      rot: (b) => {
        const p = V3(),
          q = Q(),
          s = V3();
        bw(b).decompose(p, q, s);
        return q;
      },
    };
    _bind.set(skeleton, out);
    return out;
  }
  const toLocal = (bd, b, pw) => pw.clone().applyMatrix4(bd.bw(b).clone().invert());
  const dirToLocal = (bd, b, dw) => dw.clone().applyQuaternion(bd.rot(b).invert());

  // ---------------------------------------------------------------- hand model
  const _hand = new WeakMap();
  /** handModel(skeleton, side): palm frame, palm centre, finger phalanx capsules, curl axes, all in bone-local frames.
   *  Palm centre = the point 0.6 of the way from the hand bone to the middle_01 head, moved along the palm normal onto the
   *  palm skin (the outermost palm-side vertex of the hand mesh within 15 mm of that point; 12 mm x hand scale without a mesh). */
  function handModel(skeleton, side) {
    const S = sideKey(side);
    let c = _hand.get(skeleton);
    if (!c) _hand.set(skeleton, (c = {}));
    if (c[S]) return c[S];
    const rig = detectRig(skeleton),
      A = rig.arm(S),
      bd = bindData(skeleton),
      H = A.hand,
      F = A.fingers;
    const loc = (b) => toLocal(bd, H, bd.pos(b));
    const m1 = loc(F.middle[0]),
      i1 = loc(F.index[0]),
      p1 = loc(F.pinky[0]),
      hl = m1.length();
    const a = m1.clone().normalize();
    let l = i1.clone().sub(p1);
    l.addScaledVector(a, -l.dot(a)).normalize();
    const n = S === 'R' ? l.clone().cross(a).normalize() : a.clone().cross(l).normalize();
    l = S === 'R' ? a.clone().cross(n) : n.clone().cross(a);
    const c0 = m1.clone().multiplyScalar(0.6);
    let thick = (0.012 * hl) / 0.114,
      thickBack = thick;
    const hv = bd.verts(H);
    if (hv.length) {
      const inv = bd.bw(H).clone().invert();
      let best = -1,
        bestB = -1;
      const v = V3();
      for (let i = 0; i < hv.length; i += 3) {
        v.set(hv[i], hv[i + 1], hv[i + 2])
          .applyMatrix4(inv)
          .sub(c0);
        if (Math.abs(v.dot(l)) < 0.015 && Math.abs(v.dot(a)) < 0.015) {
          best = Math.max(best, v.dot(n));
          bestB = Math.max(bestB, -v.dot(n));
        }
      }
      if (best > 0.003) thick = best;
      if (bestB > 0.003) thickBack = bestB;
    }
    const palm = c0.clone().addScaledVector(n, thick);
    // grip frame in hand local: +Y = a, +Z = -n
    const G = Q().setFromRotationMatrix(M4().makeBasis(a.clone().cross(n.clone().negate()), a, n.clone().negate()));
    const nW = n.clone().applyQuaternion(bd.rot(H));
    const oppW = palm
      .clone()
      .addScaledVector(a, (0.06 * hl) / 0.114)
      .addScaledVector(n, 0.012)
      .applyMatrix4(bd.bw(H));
    const fingers = {};
    for (const f of FINGERS) {
      const bs = F[f];
      const ph = [];
      for (let k = 0; k < 3; k++) {
        const b = bs[k];
        let dir, len;
        if (k < 2) {
          const t = toLocal(bd, b, bd.pos(bs[k + 1]));
          len = t.length();
          dir = t.normalize();
        } else {
          const dw = bd.pos(bs[2]).sub(bd.pos(bs[1])).normalize();
          dir = dirToLocal(bd, b, dw).normalize();
          len = 0;
        }
        const vs = bd.verts(b),
          inv = bd.bw(b).clone().invert(),
          v = V3(),
          dists = [];
        let proj = 0;
        const L0 = k < 2 ? len : 0.025;
        for (let i = 0; i < vs.length; i += 3) {
          v.set(vs[i], vs[i + 1], vs[i + 2]).applyMatrix4(inv);
          const s = v.dot(dir);
          proj = Math.max(proj, s);
          if (s > 0.25 * L0 && s < 0.8 * L0) dists.push(v.clone().addScaledVector(dir, -s).length());
        }
        if (k === 2) len = proj > 0.005 ? proj : 0.8 * ph[1].len;
        let r = dists.length ? pct(dists, 0.5) : (0.0085 * hl) / 0.114;
        r = cl(r, 0.004, 0.014);
        const axW = bd.rot(b);
        const dW = dir.clone().applyQuaternion(axW);
        // fingers flex towards the palm normal; the thumb flexes towards the opposition point in front of the palm (index pad region)
        const kW =
          f === 'thumb'
            ? dW
                .clone()
                .cross(oppW.clone().sub(bd.pos(b)))
                .normalize()
            : dW.clone().cross(nW).normalize();
        const axis = dirToLocal(bd, b, kW).normalize();
        const open = Q();
        {
          const p = V3(),
            s = V3();
          bd.local(b).decompose(p, open, s);
        }
        ph.push({ bone: b, dir, len, r, axis, open });
      }
      fingers[f] = { ph, isThumb: f === 'thumb' };
    }
    // thumb opposition: rotation of thumb_01 about the hand axis, sign so + moves the thumb tip towards the palm side
    const th = fingers.thumb.ph[0];
    const oppAxis = a.clone();
    {
      const tip = toLocal(bd, H, bd.pos(F.thumb[2])),
        base = toLocal(bd, H, bd.pos(F.thumb[0]));
      const d = tip.clone().sub(base);
      const moved = d.clone().applyQuaternion(qAxis(oppAxis, 0.2));
      if (moved.sub(d).dot(n) < 0) oppAxis.negate();
    }
    th.opp = oppAxis;
    // arm hinge data from the bind pose
    const Sb = bd.pos(A.upper),
      Eb = bd.pos(A.lower),
      Wb = bd.pos(H);
    let Nb = Eb.clone().sub(Sb).cross(Wb.clone().sub(Eb));
    const arm = { aU: toLocal(bd, A.upper, Eb).normalize(), aL: toLocal(bd, A.lower, Wb).normalize() };
    if (Nb.length() < 1e-4) {
      arm.hU = V3(1, 0, 0);
      arm.hL = V3(1, 0, 0);
    } else {
      Nb.normalize();
      arm.hU = dirToLocal(bd, A.upper, Nb).normalize();
      arm.hL = dirToLocal(bd, A.lower, Nb).normalize();
    }
    {
      const p = V3(),
        s = V3();
      arm.neutral = Q();
      bd.local(H).decompose(p, arm.neutral, s);
    }
    {
      const lv = bd.verts(A.lower),
        inv = bd.bw(A.lower).clone().invert(),
        v = V3(),
        ds = [];
      for (let i = 0; i < lv.length; i += 3) {
        v.set(lv[i], lv[i + 1], lv[i + 2]).applyMatrix4(inv);
        const s = v.dot(arm.aL);
        ds.push(v.clone().addScaledVector(arm.aL, -s).length());
      }
      arm.rFore = ds.length ? cl(pct(ds, 0.5), 0.02, 0.05) : 0.03;
    }
    const out = {
      side: S,
      rig,
      A,
      a,
      n,
      l,
      G,
      palm,
      thick,
      thickBack,
      hl,
      fingers,
      arm,
      flexAxis: a.clone().cross(n).normalize(),
      radAxis: a.clone().cross(l).normalize(),
    };
    c[S] = out;
    return out;
  }

  // ---------------------------------------------------------------- body capsules (torso lozenges, head, thighs)
  const _body = new WeakMap();
  function bodyModel(skeleton) {
    if (_body.has(skeleton)) return _body.get(skeleton);
    const rig = detectRig(skeleton),
      bd = bindData(skeleton),
      B = rig.body,
      parts = [];
    const latW = bd
      .pos(rig.arm('L').upper)
      .sub(bd.pos(rig.arm('R').upper))
      .normalize();
    const chain = [B.pelvis, ...B.spine, B.neck].filter(Boolean);
    for (let i = 0; i + 1 < chain.length; i++) {
      const b = chain[i],
        cpos = bd.pos(chain[i + 1]),
        o = bd.pos(b);
      const ax = cpos.clone().sub(o);
      const L = ax.length();
      ax.normalize();
      const lat = latW.clone().addScaledVector(ax, -latW.dot(ax)).normalize(),
        dep = ax.clone().cross(lat);
      const vs = bd.verts(b),
        xs = [],
        zs = [],
        ss = [];
      const v = V3();
      for (let k = 0; k < vs.length; k += 3) {
        v.set(vs[k], vs[k + 1], vs[k + 2]).sub(o);
        ss.push(v.dot(ax));
        xs.push(v.dot(lat));
        zs.push(v.dot(dep));
      }
      if (xs.length < 20) continue;
      const s0 = Math.max(-0.15, pct(ss, 0.05)),
        s1 = Math.max(s0 + 0.02, pct(ss, 0.95)),
        x0 = pct(xs, 0.08),
        x1 = pct(xs, 0.92),
        z0 = pct(zs, 0.08),
        z1 = pct(zs, 0.92);
      const r = 0.5 * (z1 - z0),
        hw = Math.max(0, 0.5 * (x1 - x0) - r);
      const c = o
        .clone()
        .addScaledVector(ax, s0)
        .addScaledVector(lat, 0.5 * (x0 + x1))
        .addScaledVector(dep, 0.5 * (z0 + z1));
      parts.push({
        kind: 'torso',
        bone: b,
        c: toLocal(bd, b, c),
        ax: dirToLocal(bd, b, ax),
        lat: dirToLocal(bd, b, lat),
        len: s1 - s0,
        hw,
        r,
      });
    }
    if (B.head) {
      const vs = [...bd.verts(B.head), ...(B.neck ? [] : [])];
      const o = bd.pos(B.head);
      const v = V3(),
        cen = V3();
      let n = 0;
      for (let k = 0; k < vs.length; k += 3) {
        cen.add(v.set(vs[k], vs[k + 1], vs[k + 2]));
        n++;
      }
      if (n) cen.divideScalar(n);
      else cen.copy(o).add(V3(0, 0.1, 0));
      const ds = [];
      for (let k = 0; k < vs.length; k += 3) ds.push(v.set(vs[k], vs[k + 1], vs[k + 2]).distanceTo(cen));
      const r = n ? pct(ds, 0.85) : 0.1;
      parts.push({ kind: 'head', bone: B.head, a: toLocal(bd, B.head, o), b: toLocal(bd, B.head, cen), r });
    }
    for (const s of ['L', 'R']) {
      const [t, c] = B.legs[s];
      if (!t || !c) continue;
      const o = bd.pos(t),
        e = bd.pos(c),
        vs = bd.verts(t),
        v = V3(),
        ds = [];
      for (let k = 0; k < vs.length; k += 3) ds.push(segDist(v.set(vs[k], vs[k + 1], vs[k + 2]), o, e));
      parts.push({ kind: 'thigh_' + s, bone: t, a: V3(), b: toLocal(bd, t, e), r: ds.length ? pct(ds, 0.85) : 0.08 });
    }
    _body.set(skeleton, parts);
    return parts;
  }
  /** bodyWorld(parts): the body parts in world space for the current pose (compute once per pose, then test many points).
   *  bc/br = a bounding sphere per part (quick reject). */
  function bodyWorld(parts) {
    return parts.map((P) => {
      const M = P.bone.matrixWorld,
        sc = wscale(P.bone);
      if (P.kind === 'torso') {
        const c = P.c.clone().applyMatrix4(M),
          ax = P.ax.clone().transformDirection(M),
          lat = P.lat.clone().transformDirection(M),
          len = P.len * sc,
          hw = P.hw * sc,
          r = P.r * sc;
        return { kind: P.kind, torso: true, c, ax, lat, len, hw, r, bc: c.clone().addScaledVector(ax, 0.5 * len), br: 0.5 * len + hw + r };
      }
      const a = P.a.clone().applyMatrix4(M),
        b = P.b.clone().applyMatrix4(M),
        r = P.r * sc;
      return { kind: P.kind, a, b, ab: b.clone().sub(a), r, bc: a.clone().add(b).multiplyScalar(0.5), br: 0.5 * a.distanceTo(b) + r };
    });
  }
  /** signed distance (negative inside) from the world point (x, y, z) to one world part; no allocation */
  function partSD(W, x, y, z) {
    if (W.torso) {
      const vx = x - W.c.x,
        vy = y - W.c.y,
        vz = z - W.c.z,
        A = W.ax,
        L = W.lat;
      const s = cl(vx * A.x + vy * A.y + vz * A.z, 0, W.len),
        t = cl(vx * L.x + vy * L.y + vz * L.z, -W.hw, W.hw);
      const dx = vx - A.x * s - L.x * t,
        dy = vy - A.y * s - L.y * t,
        dz = vz - A.z * s - L.z * t;
      return Math.sqrt(dx * dx + dy * dy + dz * dz) - W.r;
    }
    const B = W.ab,
      vx = x - W.a.x,
      vy = y - W.a.y,
      vz = z - W.a.z,
      t = cl((vx * B.x + vy * B.y + vz * B.z) / Math.max(1e-12, B.x * B.x + B.y * B.y + B.z * B.z), 0, 1);
    const dx = vx - B.x * t,
      dy = vy - B.y * t,
      dz = vz - B.z * t;
    return Math.sqrt(dx * dx + dy * dy + dz * dz) - W.r;
  }
  /** signed distance from p (world) to the body surface (negative inside) and the part name. parts = bodyModel() or bodyWorld() */
  function bodySD(parts, p) {
    const wp = parts.length && parts[0].bone ? bodyWorld(parts) : parts;
    let best = Infinity,
      which = null;
    for (const W of wp) {
      const d = partSD(W, p.x, p.y, p.z);
      if (d < best) {
        best = d;
        which = W.kind;
      }
    }
    return { d: best, part: which };
  }
  // ---------------------------------------------------------------- held prop versus body
  const _pts = new WeakMap();
  /** surface samples of a mesh in its local space: every vertex + a barycentric grid per triangle, spacing <= `spacing` (world) */
  function meshPoints(mesh, spacing = 0.02) {
    const g = mesh.geometry,
      ls = spacing / Math.max(1e-9, wscale(mesh));
    let c = _pts.get(g);
    if (c && Math.abs(c.ls - ls) < 1e-9) return c.pts;
    const P = g.attributes.position,
      I = g.index,
      nt = (I ? I.count : P.count) / 3,
      out = [],
      a = V3(),
      b = V3(),
      d = V3();
    for (let t = 0; t < nt; t++) {
      a.fromBufferAttribute(P, I ? I.getX(3 * t) : 3 * t);
      b.fromBufferAttribute(P, I ? I.getX(3 * t + 1) : 3 * t + 1);
      d.fromBufferAttribute(P, I ? I.getX(3 * t + 2) : 3 * t + 2);
      const n = Math.max(1, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(d), d.distanceTo(a)) / ls));
      for (let i = 0; i <= n; i++)
        for (let j = 0; j <= n - i; j++) {
          const u = i / n,
            v = j / n,
            w = 1 - u - v;
          out.push(a.x * w + b.x * u + d.x * v, a.y * w + b.y * u + d.y * v, a.z * w + b.z * u + d.z * v);
        }
    }
    const pts = Float32Array.from(out);
    _pts.set(g, { ls, pts });
    return pts;
  }
  const propMeshesOf = (prop) => {
    const out = [];
    (Array.isArray(prop) ? prop : [prop]).forEach(
      (p) =>
        p &&
        p.traverse((o) => {
          if (o.isMesh && !o.isSkinnedMesh) out.push(o);
        }),
    );
    return out;
  };
  /** propBodyPen(skeleton, prop, {wp, spacing, maxDist}) -> { pen (m, >= 0), clear (m, smallest signed distance), part, p }.
   *  Deepest surface point of the prop's meshes (prop = Object3D or array, traversed) inside the torso, head and thigh parts;
   *  points farther than maxDist (1 m) from spine_02 are skipped. */
  function propBodyPen(skeleton, prop, opts = {}) {
    const rig = detectRig(skeleton),
      W = opts.wp || bodyWorld(bodyModel(skeleton)),
      sp = rig.body.spine[1] || rig.body.spine[0] || rig.body.pelvis;
    const C = wpos(sp),
      R = opts.maxDist ?? 1.0,
      R2 = R * R;
    let minD = Infinity,
      part = null;
    const bp = V3();
    for (const m of propMeshesOf(prop)) {
      m.updateWorldMatrix(true, false);
      const g = m.geometry;
      if (!g.boundingSphere) g.computeBoundingSphere();
      const bs = g.boundingSphere.clone().applyMatrix4(m.matrixWorld);
      if (bs.center.distanceTo(C) - bs.radius > R) continue;
      const pts = meshPoints(m, opts.spacing || 0.02),
        e = m.matrixWorld.elements;
      for (let i = 0; i < pts.length; i += 3) {
        const lx = pts[i],
          ly = pts[i + 1],
          lz = pts[i + 2];
        const x = e[0] * lx + e[4] * ly + e[8] * lz + e[12],
          y = e[1] * lx + e[5] * ly + e[9] * lz + e[13],
          z = e[2] * lx + e[6] * ly + e[10] * lz + e[14];
        const cx = x - C.x,
          cy = y - C.y,
          cz = z - C.z;
        if (cx * cx + cy * cy + cz * cz > R2) continue;
        for (const P of W) {
          const qx = x - P.bc.x,
            qy = y - P.bc.y,
            qz = z - P.bc.z;
          if (Math.sqrt(qx * qx + qy * qy + qz * qz) - P.br >= minD) continue;
          const d = partSD(P, x, y, z);
          if (d < minD) {
            minD = d;
            part = P.kind;
            bp.set(x, y, z);
          }
        }
      }
    }
    return { pen: Math.max(0, -minD), clear: minD, part, p: part ? bp : null };
  }
  /** deepest forearm/hand point inside the body (m, >= 0); wp = bodyWorld() of the current pose (optional) */
  function bodyPen(skeleton, side, withUpper = false, wp = null) {
    const H = handModel(skeleton, side),
      A = H.A,
      parts = wp || bodyWorld(bodyModel(skeleton)),
      E = wpos(A.lower),
      Wr = wpos(A.hand),
      Mk = wpos(H.fingers.middle.ph[0].bone);
    let pen = 0,
      part = null;
    const test = (p, r) => {
      const s = bodySD(parts, p);
      if (r - s.d > pen) {
        pen = r - s.d;
        part = s.part;
      }
    };
    for (let i = 1; i <= 6; i++) test(E.clone().lerp(Wr, i / 6), H.arm.rFore * (1 - (0.25 * i) / 6));
    for (let i = 1; i <= 3; i++) test(Wr.clone().lerp(Mk, i / 3), H.thickBack * 0.9);
    if (withUpper) {
      const S = wpos(A.upper);
      for (let i = 4; i <= 9; i++) test(S.clone().lerp(E, i / 10), H.arm.rFore * 1.15);
    }
    return { pen, part };
  }

  // ---------------------------------------------------------------- markers
  /** addMarker(prop, id, position, palmNormal, fingerAxis): child Object3D 'grip_<id>' in the prop's frame; local +Z = palm
   *  normal (from the prop surface towards the palm), local +Y = finger axis. Vectors in the prop's local frame. */
  function addMarker(prop, id, position, palmNormal, fingerAxis) {
    const o = new THREE.Object3D();
    o.name = 'grip_' + id;
    const z = palmNormal.clone().normalize();
    const y = fingerAxis.clone().addScaledVector(z, -fingerAxis.dot(z)).normalize();
    const x = y.clone().cross(z);
    o.quaternion.setFromRotationMatrix(M4().makeBasis(x, y, z));
    o.position.copy(position);
    o.userData.grip = { id };
    prop.add(o);
    o.updateMatrixWorld(true);
    return o;
  }

  // ---------------------------------------------------------------- prop surface (brute-force closest point; fine for small props)
  function closestOnTri(p, a, b, c, out) {
    // Returns barycentric in out.bc
    const ab = V3().subVectors(b, a),
      ac = V3().subVectors(c, a),
      ap = V3().subVectors(p, a);
    const d1 = ab.dot(ap),
      d2 = ac.dot(ap);
    if (d1 <= 0 && d2 <= 0) return out.set(1, 0, 0);
    const bp = V3().subVectors(p, b),
      d3 = ab.dot(bp),
      d4 = ac.dot(bp);
    if (d3 >= 0 && d4 <= d3) return out.set(0, 1, 0);
    const vc = d1 * d4 - d3 * d2;
    if (vc <= 0 && d1 >= 0 && d3 <= 0) {
      const v = d1 / (d1 - d3);
      return out.set(1 - v, v, 0);
    }
    const cp = V3().subVectors(p, c),
      d5 = ab.dot(cp),
      d6 = ac.dot(cp);
    if (d6 >= 0 && d5 <= d6) return out.set(0, 0, 1);
    const vb = d5 * d2 - d1 * d6;
    if (vb <= 0 && d2 >= 0 && d6 <= 0) {
      const w = d2 / (d2 - d6);
      return out.set(1 - w, 0, w);
    }
    const va = d3 * d6 - d5 * d4;
    if (va <= 0 && d4 - d3 >= 0 && d5 - d6 >= 0) {
      const w = (d4 - d3) / (d4 - d3 + (d5 - d6));
      return out.set(0, 1 - w, w);
    }
    const den = 1 / (va + vb + vc),
      v = vb * den,
      w = vc * den;
    return out.set(1 - v - w, v, w);
  }
  /** surface(meshes, centre, radius): world-space triangle soup near centre; sd(p) -> signed distance (negative inside) */
  function surface(meshes, centre, radius) {
    const tris = [];
    const list = (Array.isArray(meshes) ? meshes : [meshes]).filter(Boolean);
    for (const m of list) {
      m.updateWorldMatrix(true, false);
      const g = m.geometry,
        P = g.attributes.position,
        N = g.attributes.normal,
        I = g.index,
        M = m.matrixWorld,
        NM = new THREE.Matrix3().getNormalMatrix(M);
      const nt = I ? I.count / 3 : P.count / 3;
      const idx = (k) => (I ? I.getX(k) : k);
      // orientation: the signed volume says whether the winding points out (closed meshes); vertex normals are made to agree with it
      let vol = 0;
      {
        const a = V3(),
          b = V3(),
          c = V3();
        for (let t = 0; t < nt; t++) {
          a.fromBufferAttribute(P, idx(3 * t));
          b.fromBufferAttribute(P, idx(3 * t + 1));
          c.fromBufferAttribute(P, idx(3 * t + 2));
          vol += a.dot(b.clone().cross(c));
        }
      }
      const flip = vol * M.determinant() < 0 ? -1 : 1;
      for (let t = 0; t < nt; t++) {
        const ia = idx(3 * t),
          ib = idx(3 * t + 1),
          ic = idx(3 * t + 2);
        const A = V3().fromBufferAttribute(P, ia).applyMatrix4(M),
          B = V3().fromBufferAttribute(P, ib).applyMatrix4(M),
          C = V3().fromBufferAttribute(P, ic).applyMatrix4(M);
        const cen = A.clone().add(B).add(C).divideScalar(3),
          rad = Math.max(cen.distanceTo(A), cen.distanceTo(B), cen.distanceTo(C));
        if (cen.distanceTo(centre) - rad > radius) continue;
        const fn = V3().subVectors(B, A).cross(V3().subVectors(C, A));
        if (fn.lengthSq() < 1e-20) continue;
        fn.normalize().multiplyScalar(flip);
        let ns = N ? [ia, ib, ic].map((i) => V3().fromBufferAttribute(N, i).applyMatrix3(NM).normalize()) : null;
        if (ns) ns = ns.map((n) => (n.dot(fn) < 0 ? n.negate() : n));
        tris.push({ A, B, C, cen, rad, fn, ns });
      }
    }
    const bc = V3();
    function sd(p) {
      let best = Infinity,
        bt = null,
        bcp = null,
        bcos = 0;
      for (const t of tris) {
        if (p.distanceTo(t.cen) - t.rad > best + 1e-9) continue;
        closestOnTri(p, t.A, t.B, t.C, bc);
        const cp = t.A.clone().multiplyScalar(bc.x).addScaledVector(t.B, bc.y).addScaledVector(t.C, bc.z);
        const d = p.distanceTo(cp);
        const cos = d > 1e-12 ? Math.abs(p.clone().sub(cp).dot(t.fn)) / d : 1;
        if (d < best - 1e-7 || (Math.abs(d - best) <= 1e-7 && cos > bcos)) {
          best = d;
          bt = t;
          bcp = cp;
          bcos = cos;
          bt._bc = bc.clone();
        }
      }
      if (!bt) return { d: Infinity, p: null };
      let nrm = bt.fn;
      if (bt.ns && bcos < 0.999) {
        const b = bt._bc;
        const ni = bt.ns[0].clone().multiplyScalar(b.x).addScaledVector(bt.ns[1], b.y).addScaledVector(bt.ns[2], b.z);
        if (ni.lengthSq() > 1e-12) nrm = ni.normalize();
      }
      const s = p.clone().sub(bcp).dot(nrm) >= 0 ? 1 : -1;
      return { d: s * best, p: bcp, n: nrm };
    }
    return { sd, count: tris.length };
  }

  /** contact surface = the first mesh of propMesh (the prop itself); every listed mesh blocks penetration */
  function surfaces(meshes, centre, radius) {
    const list = (Array.isArray(meshes) ? meshes : [meshes]).filter(Boolean);
    const all = surface(list, centre, radius);
    return { all, contact: list.length > 1 ? surface(list[0], centre, radius) : all };
  }

  // ---------------------------------------------------------------- arm solve
  // per mm / per deg (clip 0.3: keeps the elbow near the clip pose)
  const WEIGHTS = { palm: 1.0, normal: 0.5, axis: 0.3, excess: 2.0, body: 10.0, propBody: 10.0, elbowUp: 0.3, clip: 0.3 };
  const LIMITS = { flex: [-85, 80], dev: [-25, 30], handTwist: [-35, 35], foreTwist: [-95, 95], elbowMax: 150, foreShare: 0.6 };
  function markerFrame(marker) {
    const mw = marker.isMatrix4 ? marker : (marker.updateWorldMatrix(true, false), marker.matrixWorld);
    const p = V3(),
      q = Q(),
      s = V3();
    mw.decompose(p, q, s);
    return { p, q, Y: V3(0, 1, 0).applyQuaternion(q), Z: V3(0, 0, 1).applyQuaternion(q) };
  }
  function characterUp(rig) {
    const b = rig.body;
    const p = wpos(b.pelvis),
      n = wpos(b.neck || b.spine[b.spine.length - 1]);
    return n.sub(p).normalize();
  }
  /** solveArm(skeleton, side, marker, opts) -> result. Analytic two-bone IK puts the palm centre on the marker; the elbow pole is
   *  searched on a ring every opts.poleStep (15) deg and refined; the hand rotation matches the marker frame, clamped to limits.
   *  opts.psi: use this pole angle (rad) only, no search. opts.handOffset: quaternion, hand target = ideal x offset (keyed holds).
   *  opts.psiRef + opts.cont: add cont x |psi - psiRef| (deg) to the score (pole continuity between keys).
   *  opts.prop: a prop already parented under the hand; its depth inside the body is scored (weights.propBody per mm). */
  function solveArm(skeleton, side, marker, opts = {}) {
    const H = handModel(skeleton, side),
      A = H.A,
      rig = H.rig,
      wrap = opts.wrap || 'power';
    let top = A.upper;
    while (top.parent && top.parent.isBone) top = top.parent;
    (top.parent || top).updateMatrixWorld(true);
    const mk = markerFrame(marker),
      qG = H.G.clone(),
      Qh0 = mk.q.clone().multiply(qG.clone().invert());
    if (opts.handOffset) Qh0.multiply(opts.handOffset);
    const wp = bodyWorld(bodyModel(skeleton)),
      psiRef = opts.psiRef ?? null,
      cont = opts.cont ?? 1.0;
    const saved = [A.upper, A.lower, A.hand].map((b) => b.quaternion.clone());
    const Eclip = wpos(A.lower),
      up = characterUp(rig);
    const sH = wscale(A.hand),
      l1 = A.lower.position.length() * wscale(A.upper),
      l2 = A.hand.position.length() * wscale(A.lower);
    const W = opts.weights ? { ...WEIGHTS, ...opts.weights } : WEIGHTS,
      axisW = wrap === 'power' || wrap === 'hook' ? W.axis : W.axis * 0.5;
    function place(psi) {
      let Qh = Qh0.clone(),
        excess = 0,
        tau = 0,
        reachShort = 0,
        pre = null;
      for (let it = 0; it < 3; it++) {
        const Wt = mk.p.clone().sub(H.palm.clone().multiplyScalar(sH).applyQuaternion(Qh));
        const S = wpos(A.upper),
          Dv = Wt.clone().sub(S);
        let d = Dv.length();
        const u = Dv.clone().divideScalar(d);
        const dmin = Math.sqrt(l1 * l1 + l2 * l2 - 2 * l1 * l2 * Math.cos((180 - LIMITS.elbowMax) * D2R)),
          dmax = (l1 + l2) * 0.9995;
        reachShort = Math.max(0, d - dmax);
        d = cl(d, dmin, dmax);
        let e1 = up.clone().negate();
        e1.addScaledVector(u, -e1.dot(u));
        if (e1.lengthSq() < 1e-6) {
          e1 = V3(0, 0, 1).addScaledVector(u, -u.z);
        }
        e1.normalize();
        const e2 = u.clone().cross(e1);
        const v = e1.clone().multiplyScalar(Math.cos(psi)).addScaledVector(e2, Math.sin(psi));
        const ca = cl((l1 * l1 + d * d - l2 * l2) / (2 * l1 * d), -1, 1),
          al = Math.acos(ca);
        const E = S.clone()
            .addScaledVector(u, l1 * ca)
            .addScaledVector(v, l1 * Math.sin(al)),
          Wp = S.clone().addScaledVector(u, d),
          N = v.clone().cross(u).normalize();
        setWorldQuat(A.upper, mapQuat(H.arm.aU, H.arm.hU, E.clone().sub(S), N));
        const fdir = Wp.clone().sub(E).normalize();
        const Ql0 = mapQuat(H.arm.aL, H.arm.hL, fdir, N);
        // twist share: how much the hand would twist about its axis with no forearm twist
        const rel0 = Ql0.clone().multiply(H.arm.neutral).invert().multiply(Qh);
        const tw0 = swingTwist(rel0, H.a).twistAngle;
        const want = LIMITS.foreShare * tw0 * R2D;
        tau = cl(want, LIMITS.foreTwist[0], LIMITS.foreTwist[1]);
        const Ql = qAxis(fdir, tau * D2R).multiply(Ql0);
        setWorldQuat(A.lower, Ql);
        const Dv2 = Ql.clone().multiply(H.arm.neutral).invert().multiply(Qh);
        const st = swingTwist(Dv2, H.a);
        const sv = rotVec(st.swing);
        const flex = sv.dot(H.flexAxis) * R2D,
          dev = sv.dot(H.radAxis) * R2D,
          tw = st.twistAngle * R2D;
        const cf = cl(flex, ...LIMITS.flex),
          cdv = cl(dev, ...LIMITS.dev),
          ct = cl(tw, ...LIMITS.handTwist);
        const ex = Math.abs(flex - cf) + Math.abs(dev - cdv) + Math.abs(tw - ct);
        if (it === 0) {
          excess = ex;
          pre = { tw0: tw0 * R2D, tau, flex, dev, tw };
        }
        const swC = fromRotVec(
          H.flexAxis
            .clone()
            .multiplyScalar(cf * D2R)
            .addScaledVector(H.radAxis, cdv * D2R),
        );
        const Dc = swC.multiply(qAxis(H.a, ct * D2R));
        const QhA = Ql.clone().multiply(H.arm.neutral).multiply(Dc);
        setWorldQuat(A.hand, QhA);
        if (ex < 0.01) break;
        Qh = QhA;
      }
      const palmW = H.palm.clone().applyMatrix4(A.hand.matrixWorld),
        hq = wquat(A.hand);
      const aW = H.a.clone().applyQuaternion(hq),
        nW = H.n.clone().applyQuaternion(hq);
      const res = {
        psi,
        palm_err: palmW.distanceTo(mk.p),
        normal_err: angDeg(nW, mk.Z.clone().negate()),
        axis_err: angDeg(aW, mk.Y),
        excess,
        tau,
        reachShort,
        pre,
      };
      const E = wpos(A.lower),
        S = wpos(A.upper);
      res.elbowUp = Math.max(0, E.clone().sub(S).dot(up));
      res.clipDist = E.distanceTo(Eclip);
      res.body = bodyPen(skeleton, side, true, wp).pen;
      res.propBody = opts.prop ? propBodyPen(skeleton, opts.prop, { wp }).pen : 0;
      res.cont = psiRef === null ? 0 : Math.abs(wrapA(psi - psiRef)) * R2D;
      res.score =
        W.palm * res.palm_err * 1000 +
        W.normal * res.normal_err +
        axisW * res.axis_err +
        W.excess * excess +
        W.body * res.body * 1000 +
        W.propBody * res.propBody * 1000 +
        W.elbowUp * res.elbowUp * 1000 +
        W.clip * res.clipDist * 1000 +
        cont * res.cont;
      res.q = [A.upper, A.lower, A.hand].map((b) => b.quaternion.clone());
      return res;
    }
    const step = (opts.poleStep || 15) * D2R;
    let best = null;
    const ring = opts.poleRange ? opts.poleRange : [0, 2 * Math.PI];
    if (opts.psi !== undefined && opts.psi !== null) best = place(opts.psi);
    else {
      for (let psi = ring[0]; psi < ring[1] - 1e-9; psi += step) {
        const r = place(psi);
        if (!best || r.score < best.score - 1e-9) best = r;
      }
      for (let h = step / 2; h >= 0.5 * D2R; h /= 2) {
        for (const s of [-1, 1]) {
          const r = place(best.psi + s * h);
          if (r.score < best.score - 1e-9) best = r;
        }
      }
    }
    [A.upper, A.lower, A.hand].forEach((b, i) => b.quaternion.copy(best.q[i]));
    A.upper.updateMatrixWorld(true);
    best.saved = saved;
    return best;
  }

  // ---------------------------------------------------------------- fingers
  const RATIO = [1, 1.1, 0.9];
  function setFinger(fm, theta, opp = 0, only23 = 0) {
    fm.ph.forEach((p, k) => {
      const ang = (k === 0 ? theta : theta * RATIO[k] + only23 * RATIO[k]) * D2R;
      const q = p.open.clone().multiply(qAxis(p.axis, ang));
      if (k === 0 && opp) q.premultiply(qAxis(p.opp, opp * D2R));
      p.bone.quaternion.copy(q);
    });
    fm.ph[0].bone.updateMatrixWorld(true);
  }
  function phSamples(p, k) {
    const ts = k === 2 ? [0.3, 0.6, Math.max(0.6, (p.len - p.r) / p.len)] : [0.15, 0.5, 0.85];
    return ts.map((t) =>
      p.dir
        .clone()
        .multiplyScalar(t * p.len)
        .applyMatrix4(p.bone.matrixWorld),
    );
  }
  /** per-phalanx signed gaps (m, surface to skin; negative = inside the prop) */
  function fingerGaps(fm, surf) {
    return fm.ph.map((p, k) => {
      const sc = wscale(p.bone);
      let g = Infinity;
      for (const s of phSamples(p, k)) g = Math.min(g, surf.sd(s).d - p.r * sc);
      return g;
    });
  }
  const contactPh = (wrap) => (wrap === 'flat' ? [0, 1, 2] : [1, 2]);
  function tipPoint(fm) {
    const p = fm.ph[2];
    return p.dir.clone().multiplyScalar(p.len).applyMatrix4(p.bone.matrixWorld);
  }
  /** curl one finger until a contact phalanx is within `gap` of the surface or any phalanx would penetrate */
  function curlFinger(fm, surf, wrap, opp = 0, gap = 0.001) {
    const lo = wrap === 'flat' ? -30 : fm.isThumb ? -20 : 0,
      hi = wrap === 'flat' ? 60 : fm.isThumb ? 55 : 100,
      cp = fm.isThumb && wrap !== 'flat' ? [2] : contactPh(wrap);
    const ev = (t, t23 = 0) => {
      setFinger(fm, t, opp, t23);
      const g = fingerGaps(fm, surf.all),
        gc = surf.contact === surf.all ? g : fingerGaps(fm, surf.contact);
      return { t, t23, g, gc, minAll: Math.min(...g), con: Math.min(...cp.map((k) => gc[k])) };
    };
    let prev = ev(lo);
    if (prev.minAll < 0) {
      // the open finger is inside the prop: open further (flat), else curl until it comes out and rest it on the surface it left
      if (wrap === 'flat') {
        for (let t = lo - 2; t >= lo - 30; t -= 2) {
          const e = ev(t);
          if (e.minAll >= 0) {
            prev = e;
            break;
          }
        }
        setFinger(fm, prev.t, opp);
        return prev;
      }
      let inside = prev,
        out = null;
      for (let t = lo + 2; t <= hi + 1e-9; t += 2) {
        const e = ev(t);
        if (e.minAll >= 0) {
          out = e;
          break;
        }
        inside = e;
      }
      if (!out) {
        // never comes out by curling: take the least-penetrating pose over the range (also closing the distal pair alone)
        let best = prev;
        for (let t = lo; t <= hi + 1e-9; t += 4)
          for (let u = 0; u <= 60; u += 10) {
            const e = ev(t, u);
            if (e.minAll > best.minAll) best = e;
          }
        setFinger(fm, best.t, opp, best.t23);
        return best;
      }
      let a = inside.t,
        b = out.t;
      for (let i = 0; i < 7; i++) {
        const m = 0.5 * (a + b),
          e = ev(m);
        if (e.minAll >= 0) {
          b = m;
          out = e;
        } else a = m;
      }
      setFinger(fm, out.t, opp);
      out.exit = true;
      return out;
    }
    if (prev.con <= gap) return prev;
    let stop = null;
    for (let t = lo + 2; t <= hi + 1e-9; t += 2) {
      const e = ev(t);
      if (e.minAll < 0) {
        stop = e;
        break;
      }
      prev = e;
      if (e.con <= gap) return e;
    }
    if (stop) {
      let a = prev.t,
        b = stop.t;
      for (let i = 0; i < 6; i++) {
        const m = 0.5 * (a + b),
          e = ev(m);
        if (e.minAll < 0) b = m;
        else {
          a = m;
          prev = e;
          if (e.con <= gap) break;
        }
      }
    }
    // stage 2: the proximal phalanx is on the prop, the distal pair keeps closing (power/hook/pinch)
    if (prev.con > gap && wrap !== 'flat' && prev.g[0] < Math.min(prev.g[1], prev.g[2]) + 0.002) {
      let p2 = prev,
        st2 = null;
      for (let u = 2; u <= 60; u += 2) {
        const e = ev(prev.t, u);
        if (e.minAll < 0) {
          st2 = e;
          break;
        }
        p2 = e;
        if (e.con <= gap) break;
      }
      if (st2 && p2.con > gap) {
        let a = p2.t23,
          b = st2.t23;
        for (let i = 0; i < 6; i++) {
          const m = 0.5 * (a + b),
            e = ev(prev.t, m);
          if (e.minAll < 0) b = m;
          else {
            a = m;
            p2 = e;
            if (e.con <= gap) break;
          }
        }
      }
      prev = p2;
    }
    setFinger(fm, prev.t, opp, prev.t23);
    return prev;
  }
  /** closeFingers(skeleton, side, propMesh, wrap, opts) -> per finger {theta, opp, gaps}. propMesh: Mesh or array (real render
   *  meshes; every listed mesh blocks penetration). opts.thumbAt / opts.indexAt: world points (pinch hints, optional). */
  function closeFingers(skeleton, side, propMesh, wrap = 'power', opts = {}) {
    const H = handModel(skeleton, side);
    H.A.hand.updateMatrixWorld(true);
    const surf =
      opts.surface || surfaces(propMesh, H.palm.clone().applyMatrix4(H.A.hand.matrixWorld), ((0.3 * H.hl) / 0.114) * wscale(H.A.hand));
    const out = {};
    for (const f of ['index', 'middle', 'ring', 'pinky']) {
      if (wrap === 'hook' || wrap === 'power' || wrap === 'flat' || f === 'index' || wrap === 'pinch')
        out[f] = curlFinger(H.fingers[f], surf, wrap, 0, opts.gap);
    }
    const T = H.fingers.thumb;
    if (wrap === 'hook') {
      setFinger(T, 15, 10);
      out.thumb = { t: 15, opp: 10, g: fingerGaps(T, surf.all) };
      out.thumb.minAll = Math.min(...out.thumb.g);
    } else {
      let best = null;
      const opps = wrap === 'flat' ? [-40, -30, -20, -10, 0, 10, 20] : [-30, -20, -10, 0, 10, 20, 30, 40, 50, 60, 70];
      for (const o of opps) {
        const r = curlFinger(T, surf, wrap === 'flat' ? 'flat' : 'pinch', o, opts.gap);
        const tipGap = Math.max(0, r.con);
        let cost = (wrap === 'flat' ? 0 : tipGap * 1000) + Math.max(0, -r.minAll) * 5000;
        if (wrap === 'pinch' && opts.thumbAt) cost += tipPoint(T).distanceTo(opts.thumbAt) * 300;
        if (!best || cost < best.cost - 1e-9) best = { ...r, opp: o, cost };
      }
      setFinger(T, best.t, best.opp, best.t23 || 0);
      out.thumb = best;
    }
    out.surface = surf;
    return out;
  }

  // ---------------------------------------------------------------- measure
  const CONTACT = { power: [1, 1, 1, 1, 1], pinch: [1, 1, 0, 0, 0], flat: [0, 1, 1, 1, 1], hook: [0, 1, 1, 1, 1] };
  /** measure({skeleton, side, marker (Object3D or desired Matrix4), wrap, propMesh, f, surface?, mm}) -> one grip_export sample */
  function measure(o) {
    const H = handModel(o.skeleton, o.side),
      mk = markerFrame(o.marker),
      mm = o.mm || 1000,
      wrap = o.wrap || 'power';
    H.A.upper.updateMatrixWorld(true);
    const hq = wquat(H.A.hand),
      palmW = H.palm.clone().applyMatrix4(H.A.hand.matrixWorld);
    const surf = o.surface || surfaces(o.propMesh, palmW, (0.3 * wscale(H.A.hand) * H.hl) / 0.114);
    const gaps = [],
      pens = [];
    const cmask = CONTACT[wrap];
    FINGERS.forEach((f, i) => {
      const g = fingerGaps(H.fingers[f], surf.all),
        gc = fingerGaps(H.fingers[f], surf.contact);
      const con = Math.min(...(f === 'thumb' && wrap !== 'flat' ? [2] : contactPh(wrap)).map((k) => gc[k]));
      gaps.push(cmask[i] ? +(Math.max(0, con) * mm).toFixed(2) : null);
      pens.push(+(Math.max(0, -Math.min(...g)) * mm).toFixed(2));
    });
    const wp = bodyWorld(bodyModel(o.skeleton)),
      bp = bodyPen(o.skeleton, o.side, false, wp);
    const s = {
      f: o.f | 0,
      palm_err_mm: +(palmW.distanceTo(mk.p) * mm).toFixed(2),
      normal_err_deg: +angDeg(H.n.clone().applyQuaternion(hq), mk.Z.clone().negate()).toFixed(2),
      axis_err_deg: +angDeg(H.a.clone().applyQuaternion(hq), mk.Y).toFixed(2),
      finger_gap_mm: gaps,
      finger_pen_mm: pens,
      body_pen_mm: +(bp.pen * mm).toFixed(2),
    }; // axis reported for every wrap, gated for power/hook
    if (o.prop) {
      const pb = propBodyPen(o.skeleton, o.prop, { wp });
      s.prop_body_pen_mm = +(pb.pen * mm).toFixed(2);
      if (o.info) Object.assign(o.info, { propClear: pb.clear * mm, propPart: pb.part, propPoint: pb.p });
    }
    return s;
  }
  /** checkSample(sample, wrap) -> list of threshold failures (same rules as gates/checks/grip_contact.py) */
  function checkSample(s, wrap, th = THRESHOLDS) {
    const bad = [];
    if (s.palm_err_mm > (wrap === 'flat' ? th.palm_err_flat_mm : th.palm_err_mm)) bad.push('palm');
    if (s.normal_err_deg > th.normal_err_deg) bad.push('normal');
    if ((wrap === 'power' || wrap === 'hook') && s.axis_err_deg > th.axis_err_deg) bad.push('axis');
    if (Math.max(...s.finger_pen_mm) > th.finger_pen_mm) bad.push('pen');
    s.finger_gap_mm.forEach((g, i) => {
      if (g !== null && g > th.finger_gap_mm) bad.push('gap_' + FINGERS[i]);
    });
    if (s.body_pen_mm > th.body_pen_mm + 0.1) bad.push('body');
    if ((s.prop_body_pen_mm || 0) > th.prop_body_pen_mm + 0.1) bad.push('prop_body');
    if ((s.pole_step_deg || 0) > th.pole_step_deg) bad.push('pole_step');
    return bad;
  }

  // ---------------------------------------------------------------- hold over a window
  /** createHold({skeleton, side, marker, wrap, propMesh, f0, f1, attach, fps, prop, propAt, pose, keyEvery, poleCont, thumbAt,
   *  blendIn, release, weights, id, character})
   *  pose(frame): puts the whole scene in its frame pose BEFORE any hold (clip pose of every bone, pelvis anchor, body key pose,
   *  every prop via hold.placeProp(frame)), writing every bone on every call: not AnimationMixer.setTime, whose PropertyMixer
   *  skips bones whose value did not change since its previous update (same frame twice = stale grip pose, stacked lean; see
   *  README-threejs.md). With pose the hold is keyed: prepare() (once, before the first frame; apply() calls it
   *  lazily) solves the elbow pole at f0, every keyEvery (6) frames and f1, in that order, with poleCont (1.0 per deg) x the pole
   *  change from the previous key added to the score, and stores per key the pole psi and the hand rotation offset left by wrist
   *  clamping (dHand = ideal^-1 x actual). Every frame f0..f1 then gets the pole interpolated between its two keys (shortest arc,
   *  linear) and the slerped offset; the position + wrist + finger solve runs on that. A frame whose sample fails is re-solved
   *  with the pole within +-resolveRange (10) deg of the interpolated value. All of this happens in prepare(), so every frame's
   *  pole is a pure function of the keys and samples carry pole_step_deg = |psi(f) - psi(f-1)| (ramps use the first/last key).
   *  Without pose: every frame searches the full pole ring (1.0 behaviour) and pole_step_deg is not reported.
   *  apply(frame): call inside renderAt(t) after pose(frame). Blends in over >= 6 frames before f0, holds f0..f1, releases over
   *  >= 4 frames after f1. prop_follows_hand: for f0..f1 the prop is put under the hand bone with a fixed offset from the ideal
   *  grip (frame-order independent) and back under its old parent outside; animate such a prop with propAt(frame, prop)
   *  (home-parent space), not in the page; its depth inside the body is scored in the arm solve. Every sample carries
   *  prop_body_pen_mm (the prop's meshes, traversed, versus torso, head and thighs). Returns the sample or null. */
  function createHold(o) {
    const side = sideKey(o.side),
      H = handModel(o.skeleton, side),
      wrap = o.wrap || 'power',
      blendIn = Math.max(6, o.blendIn || 6),
      release = Math.max(4, o.release || 4);
    const prop = o.prop || o.marker.parent,
      home = { parent: prop.parent, p: prop.position.clone(), q: prop.quaternion.clone(), s: prop.scale.clone() };
    const follows = o.attach === 'prop_follows_hand';
    const chain = [H.A.upper, H.A.lower, H.A.hand, ...FINGERS.flatMap((f) => H.fingers[f].ph.map((p) => p.bone))];
    const keyEvery = Math.max(1, o.keyEvery || 6),
      cont = o.poleCont ?? 1.0,
      resolveRange = o.resolveRange ?? 10;
    const samples = new Map();
    let last = null,
      keys = null,
      table = null,
      steps = null;
    const inWin = (f) => f >= o.f0 && f <= o.f1;
    function restoreProp() {
      if (prop.parent !== home.parent) home.parent.add(prop);
      prop.position.copy(home.p);
      prop.quaternion.copy(home.q);
      prop.scale.copy(home.s);
      prop.updateMatrixWorld(true);
    }
    function placeProp(frame) {
      restoreProp();
      if (o.propAt) o.propAt(frame, prop);
      prop.updateMatrixWorld(true);
    }
    function idealHand(desired) {
      const qh = desired.q.clone().multiply(H.G.clone().invert()),
        sH = wscale(H.A.hand);
      const ph = desired.p.clone().sub(H.palm.clone().multiplyScalar(sH).applyQuaternion(qh));
      return { qh, M: M4().compose(ph, qh, V3(sH, sH, sH)) };
    }
    /** one frame: prop pose, (attach), arm, fingers, (measure). The body must already be in its frame pose. sel = {psiRef} (ring
     *  search) or {psi, dHand} (keyed) or {} (ring search, no continuity) */
    function solveFrame(frame, sel, withSample) {
      placeProp(frame);
      const desiredM = o.marker.matrixWorld.clone(),
        desired = markerFrame(desiredM),
        ideal = idealHand(desired),
        held = follows && inWin(frame);
      if (held) {
        const O = ideal.M.clone().invert().multiply(prop.matrixWorld);
        H.A.hand.add(prop);
        O.decompose(prop.position, prop.quaternion, prop.scale);
        prop.updateMatrixWorld(true);
      }
      const r = solveArm(o.skeleton, side, desiredM, {
        wrap,
        poleStep: sel.poleStep || o.poleStep,
        poleRange: sel.poleRange,
        weights: o.weights,
        psi: sel.psi,
        handOffset: sel.dHand,
        psiRef: sel.psiRef,
        cont,
        prop: held ? prop : null,
      });
      H.A.upper.updateMatrixWorld(true);
      const cf = closeFingers(o.skeleton, side, o.propMesh, wrap, { thumbAt: o.thumbAt ? o.thumbAt(frame) : null });
      const info = {};
      const s =
        withSample && inWin(frame)
          ? measure({ skeleton: o.skeleton, side, marker: desiredM, wrap, propMesh: o.propMesh, f: frame, mm: o.mm, prop, info })
          : null;
      return { r, cf, s, ideal, info };
    }
    function interp(f) {
      const K = keys,
        L = K[K.length - 1];
      if (f <= K[0].f) return { psi: K[0].psi, dHand: K[0].dHand.clone() };
      if (f >= L.f) return { psi: L.psi, dHand: L.dHand.clone() };
      let i = 0;
      while (K[i + 1].f <= f) i++;
      const a = K[i],
        b = K[i + 1],
        t = (f - a.f) / (b.f - a.f);
      return { psi: a.psi + wrapA(b.psi - a.psi) * t, dHand: a.dHand.clone().slerp(b.dHand, t) };
    }
    function prepare() {
      if (table !== null) return table ? { keys, table, steps } : null;
      if (!o.pose) {
        table = false;
        return null;
      }
      keys = [];
      const kf = [];
      for (let f = o.f0; f < o.f1; f += keyEvery) kf.push(f);
      kf.push(o.f1);
      for (const k of kf) {
        o.pose(k);
        const prev = keys.length ? keys[keys.length - 1] : null;
        const R = solveFrame(k, { psiRef: prev ? prev.psi : null }, false);
        keys.push({
          f: k,
          psi: prev ? prev.psi + wrapA(R.r.psi - prev.psi) : wrapA(R.r.psi),
          dHand: R.ideal.qh.clone().invert().multiply(wquat(H.A.hand)),
        });
      }
      table = new Map();
      for (let f = o.f0; f <= o.f1; f++) {
        const it = interp(f);
        o.pose(f);
        let best = solveFrame(f, it, true),
          nb = checkSample(best.s, wrap).length,
          psi = it.psi;
        if (nb)
          for (let d = -resolveRange; d <= resolveRange + 1e-9; d += 2) {
            if (!d) continue;
            o.pose(f);
            const R = solveFrame(f, { psi: it.psi + d * D2R, dHand: it.dHand }, true),
              n = checkSample(R.s, wrap).length;
            if (n < nb || (n === nb && R.r.score < best.r.score - 1e-9)) {
              best = R;
              nb = n;
              psi = it.psi + d * D2R;
            }
          }
        table.set(f, { psi, dHand: it.dHand, resolved: psi !== it.psi });
      }
      steps = new Map();
      let p0 = keys[0].psi;
      for (let f = o.f0; f <= o.f1; f++) {
        const p = table.get(f).psi;
        steps.set(f, Math.abs(wrapA(p - p0)) * R2D);
        p0 = p;
      }
      restoreProp();
      return { keys, table, steps };
    }
    function apply(frame) {
      if (table === null && o.pose) {
        prepare();
        o.pose(frame);
      } // lazy: call prepare() on every hold before the first frame instead
      placeProp(frame);
      const fIn = o.f0 - blendIn,
        fOut = o.f1 + release;
      if (frame <= fIn || frame >= fOut) return null;
      const w = frame < o.f0 ? smooth((frame - fIn) / blendIn) : frame > o.f1 ? smooth((fOut - frame) / release) : 1;
      const clipQ = chain.map((b) => b.quaternion.clone()),
        keyed = !!table,
        sel = keyed ? table.get(frame) || interp(frame) : {};
      let R = solveFrame(frame, sel, true),
        s = R.s;
      if (s && !keyed && checkSample(s, wrap).length) {
        // unkeyed: re-solve on a finer pole ring
        const keep = chain.map((b) => b.quaternion.clone());
        chain.forEach((b, i) => b.quaternion.copy(clipQ[i]));
        H.A.upper.updateMatrixWorld(true);
        const R2 = solveFrame(frame, { poleStep: 5 }, true);
        if (checkSample(R2.s, wrap).length < checkSample(s, wrap).length) {
          R = R2;
          s = R2.s;
        } else chain.forEach((b, i) => b.quaternion.copy(keep[i]));
      }
      if (s) {
        if (steps) s.pole_step_deg = +steps.get(frame).toFixed(2);
        samples.set(frame, s);
      }
      if (w < 1) chain.forEach((b, i) => b.quaternion.copy(clipQ[i].clone().slerp(b.quaternion, w)));
      H.A.upper.updateMatrixWorld(true);
      last = { frame, w, solve: R.r, fingers: R.cf, sample: s, info: R.info, keyed, resolved: !!sel.resolved, psi: R.r.psi };
      return s;
    }
    function toExport(extra = {}) {
      return {
        id: o.id || 'grip_' + side,
        ...(extra.shot ? { shot: extra.shot } : {}),
        character: extra.character || o.character || 'character',
        side,
        prop: extra.prop || prop.name || 'prop',
        grip: (o.marker.name || 'grip_x').replace(/^grip_/, ''),
        wrap,
        frames: [o.f0, o.f1],
        attach: o.attach || 'hand_follows_prop',
        samples: [...samples.keys()].sort((a, b) => a - b).map((k) => samples.get(k)),
        stills: extra.stills || [],
      };
    }
    return {
      apply,
      prepare,
      placeProp,
      samples,
      toExport,
      model: H,
      window: [o.f0 - blendIn, o.f1 + release],
      restoreProp,
      last: () => last,
      keys: () => keys,
      table: () => table,
      propMeshes: () => propMeshesOf(prop),
      contactMesh: Array.isArray(o.propMesh) ? o.propMesh[0] : o.propMesh,
    };
  }

  /** exportGrips(unit, grips): grips = holds (with .toExport) or plain grip objects; extras per grip via grip.extra */
  function exportGrips(unit, grips, extra = {}) {
    return {
      schema: 'grip_export/1',
      engine: 'threejs',
      unit: String(unit),
      solver: VERSION,
      ...(extra.fps ? { fps: extra.fps } : {}),
      grips: grips.map((g) => (g.toExport ? g.toExport(g.extra || {}) : g)),
    };
  }

  return {
    VERSION,
    THRESHOLDS,
    RIGS,
    FINGERS,
    detectRig,
    handModel,
    bodyModel,
    bodyWorld,
    bodySD,
    bodyPen,
    propBodyPen,
    meshPoints,
    addMarker,
    surface,
    solveArm,
    closeFingers,
    measure,
    checkSample,
    createHold,
    exportGrips,
    LIMITS,
    WEIGHTS,
  };
}
export default makeGrip;
