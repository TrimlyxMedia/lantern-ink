// Oilskin. Distances in the cutting pattern are millimetres at adult size.
import * as THREE from 'three';

// The drawing of the coat: strengths (1 = as in the film), line widths in millimetres on the cloth, joint angles in degrees where folds appear.
export const COAT = {
  seams: 1,
  folds: 1,
  paint: 1,
  wind: 1,
  tips: 1,
  seamWidth: 1.94,
  foldWidth: 2.35,
  fineWidth: 1.26,
  maxPixels: 4.6,
  ink: 0.96,
  wash: 0.145,
  glint: 0.083,
  patchSize: 1,
  lip: 3.4,
  pressure: 0.2,
  breaks: 1,
  doubleInk: 0.67,
  wideInk: 0.73,
  rest: 0.16,
  bendStart: 18,
  bendFull: 92,
  extraStart: 0.27,
  extraFull: 0.85,
  raiseFull: 92,
  crossFull: 0.33,
  twistFull: 26,
  leanFull: 29,
  collarWidth: 1.66,
  cuffWidth: 1.68,
  hemWidth: 1.3,
  parallel: 5.4,
  frontX: 16,
  frontBreaks: [0.58, 0.837],
  pocketX: [50, 134],
  sleeveArc: 94,
  sleeveSeam: 0.9,
  frontWidth: 1.08,
  shoulderWidth: 1.07,
  flapWidth: 1.09,
  gapSize: 1,
  shoulderRest: 0.48,
  waistRest: 0.25,
  pullRest: 0.14,
  backInk: 0.8,
  // Start, end, bow, width multiplier, wash depth. Negative depth omits the highlight.
  elbow: [
    [-9, -50, 93, -77, 5, 0.97, 18],
    [-6, -21, 89, -38, -3, 1.1, -15],
    [-8, 10, 78, 36, 4, 0.9, 15],
    [0, 42, 89, 84, 6, 0.78, -12],
  ],
  armpit: [
    [155, 0.748, 95, 0.871, -2, 1.04, 23],
    [157, 0.738, 114, 0.688, -4, 0.78, -16],
  ],
  waist: [
    [143, 0.488, 43, 0.44, -8, 1, 26],
    [137, 0.435, 81, 0.393, -5, 0.74, -15],
  ],
  shoulder: [187, 0.899, 109, 0.939, 1, 0.87, 17],
  shoulderLine: [202, 0.946, 158, 0.744, 10],
  sleevePull: [18, -141, 74, -99, -7, 0.89, -19],
  cuffPull: [12, 144, 80, 121, -6, 0.86, 14],
  hemBase: 0.022,
  swell: 0.014,
  ripple: 0.0043,
  gustHz: 1.02,
  flutterHz: 3.85,
  waves: 4,
  lag: 0.092,
  follow: 0.005,
  free: 0.205,
  tipLift: 0.0032,
  tipDelay: 0.042,
  windScale: 0.16,
  shelter: 0.2,
  guard: 0.02,
  lift: 0.095,
  liftWave: 0.08,
  lagGain: [6, 9],
  tipDrift: 0.35,
  tipWave: [0.52, 0.3, 0.12],
  lampMargin: 0.01,
  cuffMargin: 0.012,
  pinRadius: 0.028,
  release: 0.049,
};

const V = THREE.Vector3,
  TAU = Math.PI * 2,
  DEG = Math.PI / 180;
const clamp = (x) => Math.min(1, Math.max(0, x));
const ramp = (a, b, x) => {
  const k = clamp((x - a) / (b - a));
  return k * k * (3 - 2 * k);
};
const point = (mesh, i) => new V().fromBufferAttribute(mesh.geometry.attributes.position, i).applyMatrix4(mesh.bindMatrix);

// Map elbow bend in radians to a fold strength from rest to 1.
export function elbowStrength(angle) {
  const c = COAT;
  return c.rest + (1 - c.rest) * ramp(c.bendStart, c.bendFull, angle / DEG);
}

// Measure the final bones. A baked grip changes their transforms after pose().
function tension(m, gains) {
  const c = COAT,
    bone = (k) => m.bones[k].getWorldPosition(new V());
  const turn = (k) => m.W[k].q.clone().multiply(m.rest[k].q.clone().invert());
  const chest = turn('Spine2'),
    inv = chest.clone().invert();
  const relative = turn('Hips').invert().multiply(chest);
  const up = new V(0, 1, 0).applyQuaternion(relative);
  const lean = ramp(0, c.leanFull * DEG, Math.acos(Math.min(1, up.y)));
  const twist = 2 * Math.atan2(relative.y, relative.w);
  gains[0] = 1;
  for (const side of ['Left', 'Right']) {
    const sign = side === 'Left' ? 1 : -1,
      j = sign === 1 ? 1 : 6;
    const a = bone(side + 'Arm'),
      b = bone(side + 'ForeArm'),
      h = bone(side + 'Hand');
    const arm = b.clone().sub(a).normalize(),
      lower = h.sub(b).normalize();
    const bend = elbowStrength(arm.angleTo(lower));
    arm.applyQuaternion(inv);
    const high = ramp(0, c.raiseFull * DEG, Math.acos(Math.max(-1, Math.min(1, -arm.y))));
    const across = ramp(0, c.crossFull, -sign * arm.x);
    const pull = Math.max(high, across);
    const wring = ramp(0, c.twistFull * DEG, Math.abs(twist));
    const load = clamp(lean + wring * (0.7 + 0.3 * Math.tanh(sign * twist * 5)) + 0.16 * pull);
    gains[j] = bend;
    gains[j + 1] = bend * ramp(c.extraStart, c.extraFull, bend);
    gains[j + 2] = c.shoulderRest + (1 - c.shoulderRest) * pull;
    gains[j + 3] = c.waistRest + (1 - c.waistRest) * load;
    gains[j + 4] = c.pullRest + (1 - c.pullRest) * clamp(0.72 * pull + 0.5 * across + 0.33 * wring);
  }
}

// Fixed rest coordinates, shared by the skirt and its edge binding.
function cut(m, scale) {
  const j = m.parts.jacket,
    tr = m.parts.trim,
    a = tr.geometry.attributes;
  const rows = [],
    tips = [],
    free = [],
    { U } = m.C;
  const centre = new V();
  let count = 0;
  for (const i of U) {
    const p = point(j, i);
    if (p.y <= m.hemY0 + 0.0001) {
      centre.add(p);
      count++;
    }
  }
  centre.divideScalar(count);
  for (let k = 0; k < U.length; k++) {
    const p = point(j, U[k]),
      y = (p.y - m.hemY0) / (COAT.free * scale);
    if (y >= 1) continue;
    const x = p.x - centre.x,
      z = p.z - centre.z,
      r = Math.hypot(x, z);
    const phase = Math.atan2(z, x);
    free.push({ k, x: x / r, z: z / r, y, phase, weight: (1 - y) * (1 - y) });
  }
  // Each sweep has a fixed number of rows and a common u at each cross section.
  for (let i = 0; i < a.position.count;) {
    const p = point(tr, i),
      collar = a.uv.getY(i) < 0,
      n = collar ? 8 : 5;
    const hem = !collar && p.y < m.hemY0 + 0.04;
    const q = Array.from({ length: n }, (_, k) => point(tr, i + k));
    const edge = collar ? 6 : 3,
      first = collar ? 4 : 2;
    const d = new Float32Array(n);
    for (let k = edge - 1; k >= first; k--) d[k] = d[k + 1] + (q[k].distanceTo(q[k + 1]) * 1000) / scale;
    rows.push({ i, q, collar, hem, d, edge, first });
    if (collar) {
      const end = q[edge],
        x = Math.abs(end.x) / scale;
      const weight = ramp(0.048, 0.088, end.z / scale) * ramp(0.018, 0.057, d[first] * 0.001) * ramp(0.105, 0.045, x);
      if (weight > 0) {
        const out = end.clone().sub(q[7]).normalize();
        for (let k = 5; k < 8; k++) tips.push({ i: i + k, x: end.x / scale, out, w: weight * (k === 5 ? 0.34 : 1) });
      }
    }
    i += n;
  }
  return { rows, tips, free };
}

// Sample the driving clip in its own time. No preceding frame is required.
function trail(m, delay) {
  const src = m.coatClip;
  if (!src) return new V();
  const rate = src.rate ?? 1;
  const past = m.sample(src.clip, src.time - delay * rate, src.loop);
  const w = m.W.Hips,
    q = past.D.Hips.clone();
  const delta = new V(0, -1, 0).applyQuaternion(q).sub(new V(0, -1, 0).applyQuaternion(w.d));
  const now = m.sample(src.clip, src.time, src.loop);
  delta.y = (past.h.y - now.h.y) * m.hipH;
  return delta.applyQuaternion(w.yaw);
}

// Short capsules protect the hand, cuff and lantern before the wind lifts the hem.
function obstacles(m, lamp, scale) {
  const at = (k) => new V().setFromMatrixPosition(m.bones[k].matrixWorld);
  const volumes = [];
  const guard = (a, b, radius) => {
    const axis = b.clone().sub(a),
      len = axis.length();
    volumes.push({ a, axis: axis.normalize(), len, radius });
  };
  if (lamp) {
    const swing = lamp.userData.swing.matrixWorld;
    guard(new V().setFromMatrixPosition(swing), new V(0, -0.39, 0).applyMatrix4(swing), 0.077 * lamp.scale.x + COAT.lampMargin);
  }
  for (const side of ['Left', 'Right']) {
    const wrist = at(side + 'Hand');
    guard(at(side + 'ForeArm'), wrist, 0.057 * scale + COAT.cuffMargin);
    guard(wrist, at(side + 'HandMiddle3'), 0.071 * scale + COAT.cuffMargin);
  }
  return volumes;
}

function blow(m, t, wind, kit, lamp) {
  const c = COAT,
    w = wind.clone().normalize();
  const air = clamp(wind.length() / c.windScale),
    power = 0.84 + 0.16 * air;
  const { p, d } = m.C,
    turn = m.W.Hips.yaw;
  const local = w.clone().applyQuaternion(turn.clone().invert());
  const lag = trail(m, c.lag).applyQuaternion(turn.clone().invert());
  const gust = TAU * c.gustHz * (t - c.lag),
    ripple = TAU * c.flutterHz * t;
  const caps = ['Left', 'Right'].map((side) => {
    const a = m.W[side + 'UpLeg'].p,
      axis = m.W[side + 'Leg'].p.clone().sub(a);
    const len = axis.length();
    return { a, axis: axis.divideScalar(len), len };
  });
  const volumes = obstacles(m, lamp, kit.scale);
  const dir = new V(),
    base = new V(),
    r = new V();
  for (const f of kit.free) {
    const { x, z, k, y, phase } = f,
      j = 3 * k;
    const facing = local.x * x + local.z * z;
    const exposed = c.shelter + (1 - c.shelter) * ramp(-0.52, 0.85, facing);
    const kick = Math.tanh(c.lagGain[0] * (lag.x * x + lag.z * z) + c.lagGain[1] * lag.y);
    const wave = Math.sin(ripple - c.waves * phase + 2 * y);
    const push = c.hemBase + c.swell * Math.sin(gust + 1.1 * x - 0.8 * z + 1.6 * y) + c.ripple * wave + c.follow * kick;
    let amount = c.wind * power * f.weight * exposed * Math.max(0, push);
    dir
      .set(x, c.lift + c.liftWave * wave, z)
      .normalize()
      .applyQuaternion(turn);
    base.set(p[j] + d[j], p[j + 1] + d[j + 1], p[j + 2] + d[j + 2]);
    for (const ob of volumes) {
      r.copy(base).sub(ob.a);
      r.addScaledVector(ob.axis, -Math.min(ob.len, Math.max(0, r.dot(ob.axis))));
      const fade = ob.radius + c.release;
      if (r.lengthSq() < fade * fade) {
        const space = Math.max(0, r.length() - ob.radius);
        amount = Math.min(amount * ramp(0, c.release, space), space * 0.82);
      }
    }
    // Bend the displacement outwards near contact instead of clipping its amplitude.
    for (const cap of caps) {
      r.copy(base).sub(cap.a);
      const h = r.dot(cap.axis),
        a = Math.min(cap.len, Math.max(0, h));
      r.addScaledVector(cap.axis, -a);
      const len = r.length(),
        slope = (m.thR[1] - m.thR[0]) / cap.len;
      const gap = len - m.thR[0] - a * slope;
      if (gap > c.guard * 4) continue;
      r.multiplyScalar(1 / Math.max(len, 1e-6));
      const outward = r.dot(dir) - Math.abs(slope * dir.dot(cap.axis));
      if (outward < 0.18) {
        const correct = (0.18 - outward) * (1 - ramp(c.guard, c.guard * 4, gap));
        dir.addScaledVector(r, correct).normalize();
      }
    }
    d[j] += dir.x * amount;
    d[j + 1] += dir.y * amount;
    d[j + 2] += dir.z * amount;
  }
}

function liftTips(m, t, wind, kit) {
  const c = COAT,
    a = m.parts.trim.geometry.attributes.dlt;
  const w = wind.clone().normalize(),
    q = m.W.Spine2.q.clone().multiply(m.rest.Spine2.q.clone().invert());
  const lag = trail(m, c.tipDelay),
    v = new V();
  const fingers = [];
  for (const [name, b] of Object.entries(m.bones)) {
    if (/Hand.*[123]$/.test(name)) fingers.push(new V().setFromMatrixPosition(b.matrixWorld));
  }
  let index = 0;
  m.skinned(
    'trim',
    (i, position) => {
      const tip = kit.tips[index++];
      let gap = Infinity;
      for (const p of fingers) gap = Math.min(gap, p.distanceToSquared(position));
      const release = ramp(c.pinRadius, c.pinRadius + c.release, Math.sqrt(gap));
      const ph = tip.x * 22,
        u = t - c.tipDelay;
      const pulse =
        c.tipWave[0] + c.tipWave[1] * Math.sin(TAU * c.gustHz * u + ph) + c.tipWave[2] * Math.sin(TAU * c.flutterHz * u - 2 * ph);
      v.copy(tip.out).applyQuaternion(q);
      const h = clamp(pulse + lag.dot(v) * 1.8);
      v.addScaledVector(w, c.tipDrift)
        .normalize()
        .multiplyScalar(c.tips * c.tipLift * tip.w * h * release);
      a.setXYZ(i, v.x, v.y, v.z);
    },
    kit.tipIds,
  );
}

// Update tension and cloth offsets after posing. Pass seconds, a wind vector in metres and an optional lantern.
export function poseOilskin(actor, time, wind, lamp) {
  const m = actor,
    t = time;
  const kit = m.oilskin;
  if (!kit) return false;
  tension(m, kit.gains);
  const active = wind.lengthSq() > 0;
  const a = m.parts.trim.geometry.attributes.dlt;
  for (const i of kit.tipIds) a.setXYZ(i, 0, 0, 0);
  if (active && COAT.tips) liftTips(m, t, wind, kit);

  if (!active || !COAT.wind) return false;
  if (active && COAT.wind) blow(m, t, wind, kit, lamp);

  return true;
}

// Fit the COAT pattern to an actor in bind pose. Return the buffers for poseOilskin.
export function fitOilskin(actor) {
  const m = actor;
  const c = COAT;
  if (!(c.wind || c.tips || c.seams || c.folds || c.paint)) return null;
  const scale = (m.rest.LeftUpLeg.p.y - m.hemY0) / 0.16;
  const kit = { ...cut(m, scale), scale, gains: new Float32Array(11) };
  kit.tipIds = kit.tips.map((tip) => tip.i);
  bindHem(m, kit);
  if (c.seams || c.folds || c.paint) {
    jacketPattern(m, kit);
    trimPattern(m, kit);
    installPaint(m.mats.jacket, kit, 6);
    installPaint(m.mats.trim, kit, 2);
    if (c.folds || c.seams) retireCoatInk(m);
  }
  delete kit.rows;
  return kit;
}

// Cut the binding from the shell itself. Its stitch and turn share every
// interpolated position with the skirt, even where the thigh lifts the front.
function bindHem(m, kit) {
  const g = m.parts.trim.geometry,
    omit = new Uint8Array(g.attributes.position.count);
  for (const row of kit.rows) if (row.hem) omit.fill(1, row.i, row.i + row.q.length);
  g.setIndex(
    new THREE.BufferAttribute(
      g.index.array.filter((i) => !omit[i]),
      1,
    ),
  );
  const mat = m.mats.jacket;
  mat.fragmentShader = mat.fragmentShader.replace(
    ' mat3 iv=',
    `
    float oilTurn=(vO.y-${m.hemY0.toFixed(7)})*1000.;
    float oilThread=oilTurn-20.5+.48*sin(38.*vO.x+24.*vO.z);
    float oilAa=max(.24,.55*fwidth(oilThread));
    float oilNib=.65+.14*sin(96.*vO.x-73.*vO.z);
    base*=mix(.966,1.,smoothstep(-oilAa,oilAa,oilThread));
    line=max(line,.85*(1.-smoothstep(oilNib-oilAa,oilNib+oilAa,abs(oilThread)))*min(1.,oilNib/oilAa));
    mat3 iv=`,
  );
}

// Each pen holds signed distance, half width, paint depth and a pose channel.
// Interpolating these coordinates keeps even a sub-mesh-width stroke on the skin.
function pens(geo, count) {
  const fields = Array.from({ length: count }, (_, n) => {
    const a = new THREE.BufferAttribute(new Float32Array(4 * geo.attributes.position.count), 4);
    for (let i = 0; i < a.count; i++) a.setY(i, -8);
    geo.setAttribute('oilPen' + n, a);
    return a;
  });
  return (i, n, d, width, alpha, depth = 0, channel = 0) => {
    if (alpha <= 0 || width <= 0 || Math.abs(d) > Math.max(15, Math.abs(depth) + 13)) return;
    const a = fields[n];
    if (a.getY(i) > 0 && Math.abs(d) >= Math.abs(a.getX(i))) return;
    a.setXYZW(i, d, width * 0.5, depth, channel + 0.5 * clamp(alpha));
  };
}

function jacketPattern(m, kit) {
  const c = COAT,
    mesh = m.parts.jacket,
    stamp = pens(mesh.geometry, 6);
  const mm = 1000 / kit.scale,
    hem = m.hemY0 * mm,
    span = m.rest.Neck.p.y * mm - hem;
  const bone = (k) => m.rest['Left' + k].p.clone().multiplyScalar(mm);
  const A = bone('Arm'),
    B = bone('ForeArm'),
    H = bone('Hand');
  const u = B.clone().sub(A).normalize(),
    v = H.clone().sub(B).normalize();
  const along = u.clone().add(v).normalize(),
    inside = v.clone().sub(u).normalize();
  const outer = inside.clone().cross(along);
  const front = m.rest.Spine2.p.z * mm;
  const body = ([x, y, a, b, ...rest]) => [x, y * span, a, b * span, ...rest];
  const armhole = body(c.shoulderLine),
    pull = c.armpit.map(body),
    waist = c.waist.map(body);
  const shoulder = body(c.shoulder);
  for (let i = 0; i < mesh.geometry.attributes.position.count; i++) {
    const p = point(mesh, i).multiplyScalar(mm),
      side = p.x > 0 ? 1 : -1;
    const x = Math.abs(p.x),
      y = p.y - hem,
      h = y / span,
      z = p.z;
    const index = side === 1 ? 1 : 6;
    const pressure = 0.5 * Math.sin(y * 0.065 + side) + 0.33 * Math.sin(z * 0.109 + x * 0.077) + 0.17 * Math.sin(x * 0.26 + y * 0.21);
    const weight = 1 + c.pressure * pressure;
    const seam = (n, d, alpha, k = 1) => stamp(i, n, d, c.seamWidth * weight * k, alpha);
    // A curved stroke measured along its chord. The root is loaded, the far end dry.
    const fold = (slot, a, b, path, gain, strength = 1) => {
      const [x0, y0, x1, y1, bow, w, depth] = path,
        dx = x1 - x0,
        dy = y1 - y0;
      const len = Math.hypot(dx, dy),
        t = ((a - x0) * dx + (b - y0) * dy) / (len * len);
      if (t < -0.1 || t > 1.06) return;
      const k = clamp(t),
        arch = 4 * k * (1 - k);
      const dist = ((b - y0) * dx - (a - x0) * dy) / len - bow * arch * (1.16 - 0.4 * k);
      const taper = ramp(-0.08, 0.06, t) * (1 - ramp(0.1, 1, t));
      const wash = depth * c.patchSize * ramp(-0.09, 0.18, t) * (1 - ramp(0.36, 1.06, t)) * (1 + pressure * 0.14);
      stamp(i, slot, dist, c.foldWidth * w * weight * Math.sqrt(taper), strength * ramp(0, 0.23, taper), wash, gain);
    };

    if (x < 170 && z > front + 28 && h < 0.94) {
      const a = p.x - c.frontX - 0.62 * Math.sin(12 * h) - 0.34 * Math.sin(39 * h);
      const gap =
        ramp(0.001, 0.011, Math.abs(h - c.frontBreaks[0]) / c.gapSize) * ramp(0.002, 0.012, Math.abs(h - c.frontBreaks[1]) / c.gapSize);
      const edge = ramp(0.012, 0.031, h) * (1 - ramp(0.889, 0.91, h));
      seam(0, a, edge * (1 - c.breaks * (1 - gap)), c.frontWidth);
      const echo = ramp(0.68, 0.74, h) * (1 - ramp(0.78, 0.84, h)) + ramp(0.2, 0.22, h) * (1 - ramp(0.28, 0.34, h));
      stamp(i, 1, a - c.parallel - 0.5 * pressure, c.fineWidth * echo, echo * c.doubleInk);
      if (x > 32 && h < 0.34) {
        const [left, right] = c.pocketX,
          t = (x - left) / (right - left);
        const flap = ramp(-0.09, 0.014, t) * (1 - ramp(0.99, 1.07, t));
        const upper = (0.29 + 0.012 * t) * span - 0.8 * Math.sin(t * 3.7);
        const lower = (0.236 - 0.052 * t + 0.063 * t * t) * span;
        seam(0, y - upper, flap * (1 - c.breaks * (1 - ramp(0.016, 0.12, Math.abs(t - 0.68)))), c.flapWidth);
        seam(0, y - lower, flap, 1.04);
        const sides = ramp(0.09, 0.21, h) * (1 - ramp(upper, upper + 5, y));
        seam(1, x - (t < 0.5 ? left + 17 * (0.29 - h) : right - 13 * (0.3 - h)), sides * (0.68 + 0.32 * ramp(0.18, 0.24, h)), 0.91);
      }
    }

    if (x < 219 && h > 0.324) {
      const back = z < front,
        bias = back ? c.backInk : 1;
      if (h > 0.65) {
        const [a, b, d, e, bow] = armhole,
          t = clamp((b - y) / (b - e));
        const dist = x - (a + (d - a) * t + 4 * t * (1 - t) * bow);
        const gate = ramp(0.736, 0.772, h) * (1 - ramp(0.953, 0.986, h));
        const alpha = gate * (1 - c.breaks * (1 - ramp(0.002, 0.013, Math.abs(h - 0.816))));
        seam(0, dist, alpha, c.shoulderWidth);
        const echo = ramp(0.826, 0.855, h) * (1 - ramp(0.884, 0.922, h));
        stamp(i, 1, dist + c.parallel + 0.8 * pressure, c.fineWidth * echo, echo * c.doubleInk);
        fold(2, x, y, pull[0], index + 2, bias);
        fold(3, x, y, pull[1], index + 4, bias);
        if (!back) fold(4, x, y, shoulder, index + 2, 0.86);
      }
      if (h < 0.59) {
        fold(2, x, y, waist[0], index + 3, bias);
        fold(3, x, y, waist[1], index + 3, 0.84 * bias);
      }
    }
    if (x < 166 || (h < 0.3 && x < 260)) continue;

    // Unroll around the natural bend. The angular cut is on the unused back.
    const r = p.setX(x).sub(B),
      l = r.dot(along),
      across = r.dot(outer) + 3;
    const face = r.dot(inside) - 5 - Math.abs(l) * 0.34;
    const arc = Math.atan2(across, face) * 44;
    if (x > 182 && l > -195 && Math.abs(face) < 85 && Math.abs(across) < 79) {
      const line = arc - c.sleeveArc - 6 * Math.sin(l * 0.015) - side * 1.5;
      const opacity = ramp(-196, -163, l) * (1 - ramp(160, 180, l));
      const gaps = ramp(1, 10, Math.abs(l + 113)) * ramp(2, 15, Math.abs(l - 57));
      seam(1, line, opacity * (1 - c.breaks * (1 - gaps)), c.sleeveSeam);
      if (Math.abs(l) < 107) {
        for (let f = 0; f < c.elbow.length; f++) {
          const s = arc < 0 ? -arc * 0.9 : arc;
          fold(2 + f, s, l, c.elbow[f], index + (f === 0 || f === 2 ? 1 : 0));
        }
      }
      if (l < -75) fold(5, arc, l, c.sleevePull, index + 2);
      if (l > 90) fold(5, Math.abs(arc), l, c.cuffPull, index);
    }
  }
}

function trimPattern(m, kit) {
  const c = COAT;
  pens(m.parts.trim.geometry, 2);
  for (const { i, collar, hem, first, edge, q, d } of kit.rows) {
    const p = q[edge].clone().multiplyScalar(1000 / kit.scale);
    const along = p.x + 0.47 * p.z + 0.33 * p.y,
      band = d[first];
    const turn = Math.sin(along * 0.073) + 0.44 * Math.sin(p.x * 0.19 + p.z * 0.11);
    const gap = collar
      ? ramp(1.4, 9, Math.abs(p.x - (p.x < 0 ? -76 : 58)))
      : ramp(0.7, 6, Math.abs(p.x * 0.6 + p.z - (hem ? 86 : p.x < 0 ? -70 : 460)));
    const alpha = 1 - c.breaks * (1 - gap);
    const width = (collar ? c.collarWidth : hem ? c.hemWidth : c.cuffWidth) * (1 + c.pressure * turn);
    const echo = ramp(0.16, 0.93, Math.sin(along * 0.058 + 0.9)) * ramp(12, 24, band);
    for (let k = first; k <= edge; k++) {
      // Distances span long single quads on the sweep, so write both ends.
      const g = m.parts.trim.geometry.attributes;
      g.oilPen0.setXYZW(i + k, d[k] - 0.44 * width, width * 0.56, 0, 0.5 * alpha);
      g.oilPen1.setXYZW(i + k, d[k] - c.parallel - 0.6 * turn, c.fineWidth * 0.5 * echo, 0, 0.5 * c.doubleInk * echo);
    }
  }
}

// Reuse the figure pass's crease channel. The shadow pass only needs depth.
function installPaint(material, kit, count) {
  const c = COAT,
    names = Array.from({ length: count }, (_, i) => 'oilPen' + i);
  const own = material.userData.own;
  function uniform(key, value) {
    material.uniforms[key] = own[key] = { value };
  }
  uniform('oilGain', kit.gains);
  uniform('oilInk', new THREE.Vector4(c.seams, c.folds, c.ink, c.wideInk));
  uniform('oilWash', new THREE.Vector4(Math.min(c.wash, 0.18) * c.paint, c.glint * c.paint, c.lip, kit.scale));
  uniform('oilMax', c.maxPixels);
  const fields = names.map((n) => 'out vec4 v' + n + ';').join('\n');
  const vert =
    names.map((n) => 'in vec4 ' + n + ';').join('\n') +
    '\n' +
    fields +
    `
uniform float oilGain[11];
vec4 oilStroke(vec4 pen){
  return vec4(pen.xyz,2.0*fract(pen.w)*oilGain[int(pen.w)]);
}
void main(){
` +
    names.map((n) => 'v' + n + '=oilStroke(' + n + ');').join('\n');
  material.vertexShader = material.vertexShader.replace('void main(){', vert);
  const decl =
    fields.replaceAll('out vec4', 'in vec4') +
    /* glsl */ `
uniform vec4 oilInk,oilWash;
uniform float oilMax;
void oilMark(vec4 p, float strength, vec3 dx, vec3 dy, vec3 ray, float pixel, inout vec3 art){
  float d=p.x, ad=abs(d);
  vec2 grad=vec2(dFdx(d),dFdy(d));
  float aa=max(.035,.58*length(grad));
  if(p.w<=0. || p.y<=0. || ad>max(abs(p.z),2.6)+aa) return;
  float width=min(p.y*(.66+.34*p.w),pixel*oilMax*.5);
  float stroke=(1.-smoothstep(width-aa,width+aa,ad))*min(1.,width/aa);
  art.x=max(art.x,p.w*strength*stroke);
  if(abs(p.z)>.5){
    // Surface gradient of the signed distance in world space.
    vec3 normal=cross(dx,dy);
    vec3 axis=cross(dy,normal)*grad.x+cross(normal,dx)*grad.y;
    float incidence=dot(axis,ray)*inversesqrt(max(dot(axis,axis),1.e-32));
    float key=smoothstep(-.28,.28,incidence);
    float farSide=mix(smoothstep(-aa,aa,d),1.-smoothstep(-aa,aa,d),key);
    float size=abs(p.z);
    float soft=1.-smoothstep(.55*size,size+aa,ad);
    float tone=mix(1.,.63,smoothstep(.46*size-aa,.46*size+aa,ad));
    float lit=(1.-smoothstep(.43*oilWash.z,oilWash.z+aa,ad))*step(0.,p.z);
    float fade=p.w*smoothstep(0.,.34,p.y);
    art.y=max(art.y,fade*farSide*tone*soft);
    art.z=max(art.z,fade*(1.-farSide)*lit);
  }
}
`;
  const paint =
    /* glsl */ `
 {
   vec3 dx=dFdx(vW), dy=dFdy(vW), art=vec3(0.);
   vec3 source=uKeyIsPoint>.5 ? uKeyPos-vW : uKeyPos;
   vec3 bulb=uLampPos-vW;
   float lamp=max(0.,1.-length(bulb)/max(.001,uLampR));
   vec3 lightDir=normalize(source)*length(uKeyCol)+normalize(bulb)*length(uLampCol)*lamp*lamp*(1.+2.*lamp);
   vec3 ray=lightDir*inversesqrt(max(.001,dot(lightDir,lightDir)));
   float pixel=max(.02,-vV.z*.46/oilWash.w);
   ` +
    names.map((n, i) => 'oilMark(v' + n + ',oilInk.' + (i < 2 ? 'x' : 'y') + ',dx,dy,ray,pixel,art);').join('\n   ') +
    `
   float wide=smoothstep(.63,1.85,pixel);
   line=max(line,art.x*oilInk.z*mix(1.,oilInk.w,wide));
   base*=1.-min(.18,art.y*oilWash.x)+art.z*oilWash.y;
 }
`;
  material.fragmentShader = material.fragmentShader
    .replace('void main(){', decl + 'void main(){')
    .replace(' mat3 iv=', paint + ' mat3 iv=');
}

// The ribbon mesh also holds hands, trousers and boots. Keep those components intact.
function retireCoatInk(m) {
  const geo = m.parts.ink.geometry,
    { list } = m.comps(geo),
    idx = geo.index.array;
  const hide = new Uint8Array(geo.attributes.position.count);
  for (const [j, ids] of list.entries()) {
    // Front, then two banks of 20 coat strokes and seven leg/boot strokes.
    if (j === 0 || (j >= 1 && j <= 54 && (j - 1) % 27 < 20)) {
      for (const i of ids) hide[i] = 1;
    }
  }
  geo.setIndex(
    new THREE.BufferAttribute(
      idx.filter((i) => !hide[i]),
      1,
    ),
  );
}
