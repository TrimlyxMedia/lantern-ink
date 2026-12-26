// Display RGB. Directions point from the subject to the source.
import { Vector3, Quaternion, Matrix3 } from 'three';

const V = (a) => (a?.isVector3 ? a.clone() : new Vector3(...a));
const sat = (x) => Math.max(0, Math.min(x, 1));
const ease = (x) => sat(x) ** 2 * (3 - 2 * sat(x));
const mix = (a, b, k) => a + (b - a) * k;
const blend = (a, b, k) => a.map((x, i) => mix(x, b[i], k));
const mul = (a, b) => a.map((x) => x * b);
const white = [1, 1, 1],
  zero = [0, 0, 0];
const amber = [1, 0.72, 0.43],
  fire = [1, 0.56, 0.27],
  ice = [0.57, 0.76, 1],
  blue = [0.43, 0.63, 1];
const windowLight = [0.69, 0.84, 1],
  storm = [0.79, 0.9, 1],
  oil = [1, 0.81, 0.61];
// Lightning strength at a time in seconds relative to a strike time in seconds.
export function flash(time, strike) {
  const f = (time - strike) * 24;
  if (f <= -1 || f >= 13) return 0;
  if (f < 0) return ease(f + 1);
  if (f <= 2) return 1;
  if (f < 3) return ease(3 - f);
  if (f < 4) return 0.9 * ease(f - 3);
  return 0.9 * (1 - ease((f - 5) / 8));
}

// No persistent aim or side latch. Work relative to the head in its bind pose.
// Aim a portrait from actor, head/source in metres, camera or view, key, rotation, side, turn in radians, colour, fill, rimCol and strength.
export function face(actor, options = {}) {
  const o = options;
  const bone = actor?.W?.Head,
    rest = actor?.rest?.Head;
  const centre = V(o.head ?? bone?.p ?? [0, 1.45, 0]);
  const q = o.rotation?.clone() ?? bone?.q?.clone() ?? new Quaternion();
  if (!o.rotation && rest && bone?.q) q.multiply(rest.q.clone().invert());
  const front = V([0, 0, 1]).applyQuaternion(q);
  const up = V([0, 1, 0]).applyQuaternion(q);
  const side = V([1, 0, 0]).applyQuaternion(q);
  const view = o.view ? V(o.view) : o.camera ? V(o.camera.position ?? o.camera).sub(centre) : front.clone();
  view.normalize();
  const src = o.source ? V(o.source).sub(centre) : V(o.key ?? [-1, 0.4, 1]);
  src.divideScalar(Math.sqrt(src.lengthSq() + 0.0004));
  const x = src.dot(side),
    y = src.dot(up);
  // Favour the motivated side. A frontal source gets a small bias towards the open cheek.
  const span = Math.tanh(2.65 * x - 0.27 * view.dot(side) + 0.68 * (o.side ?? -1));
  const yaw = (0.94 * span + 0.17 * x) * (1 - 0.97 * ease(Math.abs(view.dot(side)) / 0.94)) + (o.turn ?? 0);
  const pitch = 0.46 * y + 0.075 * view.dot(up) + 0.045;
  const key = front.clone().multiplyScalar(Math.cos(yaw)).addScaledVector(side, Math.sin(yaw)).addScaledVector(up, pitch).normalize();
  // A moving practical can cross centre. Keep the kick behind the visible silhouette.
  const edge = view.clone().multiplyScalar(-0.6).addScaledVector(side, -span).addScaledVector(up, 0.56);
  edge.addScaledVector(view, -Math.max(0, edge.dot(view) + 0.32)).normalize();

  const fill = o.fill ?? [0.726, 0.808, 0.943];
  const colour = o.colour ?? [1.18, 1.08, 0.965];
  const profile = sat(1 - view.dot(front));
  return {
    head: centre.toArray(),
    key: key.toArray(),
    colour,
    fill,
    rim: edge.toArray(),
    rimCol: o.rimCol ?? mul(ice, 0.54),
    catch: [0.14 * span, 0.056 + 0.047 * pitch],
    term: 0.553 - 0.034 * profile + 0.023 * (1 - Math.abs(span)),
    strength: sat(o.strength ?? 1),
    extent: o.extent ?? 0.96,
    shadow: null,
  };
}

// Cast in lamp space. Use the solved finger bones, not the pre-grip arm pose.
// Project a lantern cage and solved Left or Right hand in world metres, optionally scaling opacity from 0 to 1.
export function lanternShadow(lantern, actor, hand, amount = 0.74) {
  const lan = lantern;
  const swing = lan?.userData?.swing;
  if (!swing) return null;
  const axis = new Matrix3().setFromMatrix4(swing.matrixWorld).invert();
  const pos = V(lan.userData.flame).applyMatrix4(swing.matrixWorld);
  const fingers = [];
  const knuckle = (name) => {
    const b = actor?.bones?.[hand + 'Hand' + name];
    return b ? new Vector3().setFromMatrixPosition(b.matrixWorld) : null;
  };
  const wrist = knuckle(''),
    palm = knuckle('Middle1');
  if (wrist && palm) {
    fingers.push([...palm.clone().lerp(wrist, 0.37).toArray(), 0.041]);
    for (const name of ['Index', 'Middle', 'Ring', 'Pinky', 'Thumb']) {
      const p = knuckle(name + '2') ?? palm;
      fingers.push([...p.toArray(), name === 'Thumb' ? 0.014 : 0.011]);
    }
    fingers.push([...wrist.toArray(), 0.028]);
  }
  while (fingers.length < 7) fingers.push([0, 0, 0, 0]);
  return { axis, pos, fingers, amount: sat(amount) };
}

// Each row has a base and a lightning exposure. Intensities multiply display RGB.
const state = (amb, key, practical, edge, kick, exposure, back) => ({ amb, key, practical, edge, kick, exposure, back });
const indoor = [1, 0.81, 0.7],
  evening = [0.68, 0.79, 1],
  night = [0.48, 0.65, 1],
  straw = [0.78, 0.68, 0.72];
const sky = [-0.64, 1, -0.34],
  slit = [0.41, 0.68, 0.88];
function setup(dir, tint, ambient, rim, rimTint, point, pointTint, radius, focus, blur, fog, base, bolt) {
  return { dir, tint, ambient, rim, rimTint, point, pointTint, radius, focus, blur, fog, base, bolt };
}
// The seven places of light. The columns are the parameters of setup() and state() above: directions, colours, distances in metres,
// then the calm picture and the picture inside a flash of lightning.
// prettier-ignore
export const presets = {
  lamp_room: setup([-1,.22,.38],fire,indoor,[1,.48,-.55],blue,null,amber,1.94,2.65,4,.043,
    state(.29,.24,.69,.37,.41,1.02,-.18),state(.42,.65,.38,.74,.64,1.13,-.19)),
  window_light: setup([1,.26,.12],windowLight,evening,[-.74,-.3,-.62],amber,null,fire,2.15,1.85,6,.04,
    state(.29,.34,.47,.46,.64,1,-.19),state(.46,.75,.27,.56,.64,1.12,-.20)),
  moon_walk: setup(sky,ice,night,[-.4,.38,-1],windowLight,null,amber,2.2,13,3,.044,
    state(.235,.16,0,.18,.84,1,-.15),state(.55,.93,0,.63,.84,1.19,-.22)),
  door_wedge: setup([.18,.26,1],windowLight,night,[.35,.42,1],ice,null,amber,2.2,3.5,4,.037,
    state(.108,.135,.78,.58,.58,1.02,.13),state(.22,.43,.48,1,.96,1.14,.23)),
  lantern_face: setup(slit,blue,night,[.62,.35,1],ice,null,amber,2.2,.95,8,.027,
    state(.095,.038,.84,.27,.55,1.01,-.19),state(.18,.19,.69,.58,.76,1.09,-.19)),
  dark_reveal: setup(slit,ice,night,[-.6,.3,-1],ice,null,fire,2.2,3.15,4,.034,
    state(.14,.035,.87,.085,.18,1,-.12),state(.21,.11,.70,.18,.26,1.07,-.16)),
  flash: setup(sky,storm,windowLight,[-.4,.38,-1],ice,null,amber,2.2,9,4,.04,
    state(.25,.19,.42,.18,.51,1,-.15),state(.55,.93,.3,.63,.88,1.19,-.22))
};
// All rig names.
export const names = Object.freeze(Object.keys(presets));
// Skin, cloth and hair response to the same source in display space.
const tone = (key, fill, cloth, shade, hair, dark) => ({ key, fill, cloth: [...cloth, hair], shade: [...shade, dark] });
const lamp_room = tone([0.99, 0.86, 0.78], [0.46, 0.43, 0.416], [1.1, 1.02, 0.97], [0.53, 0.52, 0.55], 0.85, 0.306);
const windowIn = tone([0.862, 0.791, 0.806], [0.433, 0.406, 0.41], [1.048, 0.985, 0.99], [0.52, 0.5, 0.54], 0.82, 0.3);
const walk = tone([0.856, 0.736, 0.664], [0.352, 0.338, 0.325], [1.05, 0.974, 0.856], [0.443, 0.412, 0.396], 0.7, 0.23);
const entry = tone([0.84, 0.743, 0.672], [0.35, 0.326, 0.302], [1.047, 0.979, 0.877], [0.43, 0.408, 0.39], 0.718, 0.24);
const dread = tone([0.975, 0.83, 0.715], [0.327, 0.308, 0.28], [1.126, 1.02, 0.878], [0.368, 0.353, 0.33], 0.78, 0.23);
const reveal = tone([0.976, 0.923, 0.803], [0.274, 0.259, 0.213], [0.93, 0.896, 0.786], [0.311, 0.291, 0.274], 0.66, 0.26);
// For each rig: skin tones, lit side (-1 or 1, seen from the camera), height of the light, size of the shadow side, darkening towards the feet.
const faces = {
  moon_walk: [walk, -1, 0.15, 0.274, 0.54],
  lantern_face: [dread, -1, 0.3, 0.262, 0],
  door_wedge: [entry, -1, 0.15, 0.156, 0.71],
  lamp_room: [lamp_room, -1, 0.15, 0.123, 0],
  window_light: [windowIn, 1, 0.15, 0.222, 0],
  dark_reveal: [reveal, -1, 0.3, 0.231, 0],
  flash: [walk, -1, 0.15, 0.25, 0.54],
};

// Return light and grade by name. Options include actor, camera, lantern or lamp in metres, hand, bars, wind, flash, power, side, fill, focus and dof.
export function rig(name, options = {}) {
  const p = presets[name],
    o = options;
  if (!Object.hasOwn(presets, name)) throw RangeError('Unknown light rig ' + name);
  const k = sat(o.flash ?? (name === 'flash' ? 1 : 0)),
    inside = ['lantern_face', 'door_wedge', 'dark_reveal'].includes(name);
  const caster = lanternShadow(o.lantern, o.actor, o.hand ?? 'Right', o.bars);
  const lamp = o.lamp ? V(o.lamp) : (caster?.pos ?? null);
  const power = o.power ?? 1;
  const step = (key) => mix(p.base[key], p.bolt[key], k);
  const key = V(p.dir)
    .normalize()
    .lerp(V(inside ? slit : sky).normalize(), k)
    .normalize();
  const amb = blend(mul(p.ambient, p.base.amb), mul(windowLight, p.bolt.amb), k);
  const light = {
    key: key.toArray(),
    point: false,
    keyCol: blend(mul(p.tint, p.base.key), mul(storm, p.bolt.key), k),
    amb,
    rim: p.rim,
    rimCol: mul(p.rimTint, step('edge')),
    lamp,
    lampCol: mul(p.pointTint, (name === 'moon_walk' ? mix(0.91, 0.58, k) : step('practical')) * power),
    lampR: o.lampR ?? p.radius,
    fog: inside ? [0.085, 0.09, 0.145] : [0.16, 0.23, 0.31],
    fogD: p.fog,
    fogH: inside ? 0.03 : 0.12,
    figFog: 0.075,
    flash: k * (inside ? 0.045 : 0.16),
    wind: o.wind ?? zero.slice(),
    term: 0.515,
    soft: 0.022,
  };
  let portrait = null,
    wide = 0;
  if (o.actor || o.head) {
    const head = V(o.head ?? o.actor.W.Head.p);
    const view = o.camera ? o.camera.position.clone().sub(head) : V([0, 0, 1]);
    // A small figure gets finer lines.
    if (o.camera?.isPerspectiveCamera)
      wide = ease((0.16 - 0.1 / (Math.tan((o.camera.fov * Math.PI) / 360) * Math.max(0.01, view.length()))) / 0.06);
    view.normalize();
    const across = new Vector3(view.z, 0, -view.x).normalize();
    const up = view.clone().cross(across);
    const [tones, defaultSide, down, cut, fall] = faces[name],
      side = o.side ?? defaultSide;
    const dir = view.clone().multiplyScalar(0.32).addScaledVector(across, side).addScaledVector(up, -down);
    if (lamp) dir.addScaledVector(lamp.clone().sub(head).normalize(), 0.058);
    portrait = face(o.actor, { head, view, side, strength: o.reveal });
    Object.assign(portrait, {
      key: dir.normalize().toArray(),
      term: 0.5 + 0.5 * cut,
      colour: tones.key.map((c) => c * (1 - 0.032 * k) - 0.051 * k),
      fill: o.fill ?? tones.fill.slice(),
      rim: view.clone().multiplyScalar(-0.44).addScaledVector(across, -side).addScaledVector(up, 0.48).normalize().toArray(),
      rimCol: mul(blend(ice, storm, k), step('kick')),
      catch: [side * 0.14, 0.055 - 0.09 * down],
      cloth: mul(tones.cloth, 1 - 0.077 * k),
      shade: mul(tones.shade, 1 - 0.074 * k),
      form: [0, fall, name === 'moon_walk' ? 0.25 : 0, 0],
    });
  }
  return {
    light,
    portrait,
    caster,
    separation: step('back') * 0.4,
    shadow: null,
    focus: o.focus ?? p.focus,
    dof: o.dof ?? 0.47,
    bgBlur: p.blur,
    kuw: inside ? 6.5 : 6,
    inkW: 1.73 - 0.18 * wide,
    vig: inside ? 0.46 : 0.42,
    sat: 0.96,
    con: 0.23,
    bloom: mix(0.71, 0.89, k),
    figB: 0.88,
    lift: inside ? [0.012, 0.022, 0.052] : [0.006, 0.008, 0.015],
    gain: white.slice(),
    expo: step('exposure'),
    fade: 1,
    grain: 0.87,
    vigC: [0.5, 0.5],
  };
}
