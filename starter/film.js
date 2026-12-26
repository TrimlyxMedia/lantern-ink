// The start template: a keeper walks a plank path in the rain, stops and lifts the lantern. Two shots, 96 frames.
// How to read it: the place, the walk, the lantern, then one function per shot, and at the end the page that the scripts talk to.
// Metres, seconds, radians, Y up. The keeper looks towards +Z. All times are in shots.json, in frames.
// A picture depends only on its time: nothing is remembered from the frame before, nothing is random.
import * as THREE from 'three';
import { Engine, U } from './engine/engine.js';
import { Actor } from './engine/actor.js';
import { lanternBail } from './engine/hands.js';
import { rig, flash } from './engine/light.js';
import { cl, lerp, ss, blink, act, eyes, hand, lens, look } from './engine/look.js';
import * as places from './engine/places.js';

const PI = Math.PI, vector = (...a) => new THREE.Vector3(...a);
const read = async file => (await fetch(file)).json();
const { title, fps, frames, width, height, shots, marks } = await read('./shots.json');
const seconds = frame => frame / fps;
const [PATH, FACE] = shots.map(shot => shot.from);        // first frame of each shot
const WIND = [-.036, .012, -.165];                         // against the keeper, moves rain, coat and hair
const BOLT = [20.6, 13.5, -19];                            // the lightning strikes behind the first trees, at the left edge of the walk
const PATH_HALF = .72;                                     // half width of the planks

let engine, keeper, lantern, set;                          // made once in build()

// ---------- the place ----------
function buildPlace() {
  const background = new THREE.Scene(), figures = new THREE.Scene(), air = new THREE.Scene();
  const random = places.rng(7), around = amount => (random() - .5) * amount;

  const sky = places.sky(), bolt = places.bolt({ position: BOLT, height: 13, width: 5, yaw: -.82, seed: 51, frames: [marks.strike] });
  background.add(sky, bolt);
  places.treeline(background, [0, 0]);
  places.ground(background, { track: 2.1 }).position.y = -.13;
  places.grass(background, [1.9, 6.4, -9, 9]).position.y = -.13;

  // The path: planks across two beams. The tops lie exactly at y = 0, there the boots stand.
  const boards = ['#7d5b43', '#8f6a4c', '#745038', '#84604a'].map((colour, i) => places.puddles(places.wood(colour, '#3a2928', 131 + i * .25, true)));
  const dark = places.wood('#4b3d3b', '#24212a', 135, true);
  for (let z = -10; z < 9; z += .206) {
    places.plank(background, boards[Math.floor(random() * 4)], [around(.05), -.027, z], 2 * PATH_HALF + around(.09), .054, .192, 0, around(.022));
  }
  for (const x of [-.5, .5]) places.post(background, dark, [x, -.1, -10], [x, -.1, 9], .1, .09);

  // The middle distance: mooring posts beside the path and a fence behind them.
  for (const [z, tall] of [[-5.1, .9], [-2.2, .78], [.9, .96], [3.7, .7]]) {
    places.post(background, dark, [1.12, -.2, z], [1.12 + around(.09), tall, z + around(.08)], .13, .12);
  }
  for (let z = -13; z < 11; z += 2) {
    const tall = 1.1 + random() * .16;
    places.post(background, dark, [4.7, -.2, z], [4.7 + around(.08), tall, z], .15, .15);
    for (const y of [.42, .88]) places.post(background, dark, [4.6, y + around(.07), z], [4.6, y + around(.07), z + 2], .11, .06);
  }

  // The air: rain, the glow around the flame, breath. These belong into the third scene.
  const rain = places.rain(engine, { count: 1300, box: [11, 7, 12], velocity: [-3.4, -12.7, 1.2], opacity: .3, seed: 46, splash: true });
  const glow = places.halo(engine, { size: .5, opacity: .23, ray: .17, occlusion: .37 });
  const breath = places.breath(engine);
  air.add(rain, glow, breath);
  figures.add(keeper.fig, lantern);
  return { background, figures, air, sky, bolt, rain, glow, breath };
}

// ---------- the walk ----------
// A step is [first frame, last frame, foot, z of the print]. The foot in the air travels, the other one stays on its print.
// The body passes the middle between two prints at each landing, so it never stands still while the feet change.
function walk(frame) {
  const feet = {}, landings = [];
  marks.steps.forEach(([from, to, side, z], i, all) => {
    if (i) landings.push([to, (z + all[i - 1][3]) / 2]);
    if (frame < from && feet[side]) return;
    const k = cl((frame - from) / (to - from)), start = feet[side]?.z ?? z;
    feet[side] = { z: lerp(start, z, ss(0, 1, k)), lift: k < 1 ? .075 * Math.sin(PI * k) ** 1.4 : 0, down: k === 1 };
  });
  let n = 1;
  while (n < landings.length - 1 && frame > landings[n][0]) n++;
  const [[t0, z0], [t1, z1]] = [landings[n - 1], landings[n]], k = cl((frame - t0) / (t1 - t0)), last = n === landings.length - 1;
  const stride = n - 1 + k;                                // counts the steps, whole numbers are landings
  return { feet, stride, z: lerp(z0, z1, last ? 1 - (1 - k) ** 1.6 : k), moving: 1 - ss(landings.at(-2)[0], landings.at(-1)[0], frame) };
}

// Pose the keeper on the prints. The clip gives the body its rhythm, the prints decide where the boots are.
function poseKeeper(time, frame, acting) {
  const step = walk(frame), x = { Right: -.1, Left: .1 };
  const tracks = [
    { clip: 'walkLantern', time: (step.stride % 2) * 16 / 24, weight: step.moving, loop: [0, 32] },
    { clip: 'idleLantern', time, weight: 1 - step.moving, loop: [0, 60] }];
  const feet = Object.fromEntries(Object.entries(step.feet).map(([side, foot]) => [side, { point: [x[side], foot.lift, foot.z] }]));
  const dip = -.028 * step.moving - .012 * Math.cos(2 * PI * step.stride) * step.moving;
  keeper.pose(tracks, { root: [.02 * Math.sin(PI * step.stride) * step.moving, dip, step.z], feet, breath: .013 * Math.sin(3.4 * time), ...acting });
  return { ...step, prints: feet };
}

// ---------- the lantern ----------
// Put the grip at a place measured from the right shoulder, let the lantern swing, then close the real hand around the bail.
function carry(offset, swing, sideways, pole, pitch = 0) {
  lantern.position.copy(keeper.W.RightArm.p).add(vector(...offset));
  lantern.rotation.set(0, -.085, 0);
  lantern.userData.swing.rotation.set(swing, 0, sideways);
  lantern.updateMatrixWorld(true);
  return lanternBail(keeper, 'Right', lantern, { pole, pitch });
}
const flame = () => lantern.userData.swing.localToWorld(lantern.userData.flame.clone());

// ---------- shot 0: the walk ----------
function path(time, frame) {
  const gust = ss(24, 38, frame) * (1 - ss(44, 58, frame)), start = ss(marks.strike, marks.strike + 4, frame);
  const step = poseKeeper(time, frame, {
    spine: [.15 + .08 * gust, -.03, -.05 * gust], gripL: .55, headYaw: -.12 - .1 * start, headPitch: .02 - .1 * start,
    gaze: eyes(time, [[0, [-.1, -.12]], [seconds(marks.strike + 1), [-.05, .16]]], .5),
    blink: blink(time, ...marks.blinks.map(seconds)),
    expr: act(time, [[0, { browDown: .45, press: .5 }], [seconds(marks.strike + 1), { wide: .45, browUp: .5, press: .3 }, .15]]) });
  const beat = PI * step.stride, late = beat - .95;        // the lantern follows the hand by about four frames
  const contact = carry([-.06, -.17 + .02 * Math.cos(2 * beat), .45], .19 * Math.sin(late), .045 * Math.cos(late), [-.3, -1, -.1]);

  // The camera goes along with the keeper and falls back a little.
  const [dx, dy] = hand(time, .8), run = frame / 60, z = lerp(step.z, walk(PATH).z + 1.0338 * time, .85);
  const camera = look([-3.35 + dx, .86 + .1 * run + dy, z + 2.1 - .5 * run], [.1, .93, z + .32], lens(31));
  const light = rig('moon_walk', { actor: keeper, camera, lantern, side: 1, wind: WIND, flash: flash(time, seconds(marks.strike)),
    focus: camera.position.distanceTo(keeper.W.Head.p) });
  return { camera, light, contact, step };
}

// ---------- shot 1: the face ----------
function face(time, frame) {
  const [up, held] = marks.lift, [left, right, still] = marks.search.map(seconds), k = ss(up, held, frame);
  const step = poseKeeper(time, frame, {
    spine: [.09 - .06 * k, .05 * k, 0], shrugR: .08 * k, abdL: .06, headPitch: .05 - .06 * k,
    headYaw: -.1 - .16 * ss(left, left + .3, time) + .5 * ss(right, right + .35, time) - .16 * ss(still, still + .3, time),
    gaze: eyes(time, [[0, [0, -.05]], [left - .08, [-.34, .02]], [right - .08, [.36, .04]], [still, [.12, .03]]], .6),
    blink: blink(time, ...marks.blinks.map(seconds)),
    expr: act(time, [[0, { browDown: .4, press: .4 }], [left, { browDown: .25, browUp: .3, wide: .3 }],
      [right, { browUp: .55, wide: .55 }]]) });
  const after = seconds(frame - held + 6), settle = Math.sin(7.5 * after) * Math.exp(-2.6 * Math.abs(after)) * ss(up, held, frame);
  const contact = carry([lerp(-.06, -.27, k), lerp(-.17, .11, k), lerp(.45, .39, k) + .04 * Math.sin(PI * k)],
    .2 * settle - .1 * Math.sin(PI * k), .06 * settle, [lerp(-.3, -.8, k), -1, -.1], .35 * k);

  const [dx, dy] = hand(time, .7), near = ss(FACE, frames, frame), stop = marks.steps.at(-1)[3];
  const camera = look([.43 + dx, 1.45 + dy, stop + 1.78 - .1 * near], [-.14, 1.42, stop], lens(46));
  const light = rig('lantern_face', { actor: keeper, camera, lantern, wind: WIND.map(x => x * .5), focus: camera.position.distanceTo(keeper.W.Head.p) });
  return { camera, light, contact, step };
}

// ---------- one frame ----------
const shotAt = frame => Math.max(0, shots.findLastIndex(shot => shot.from <= frame + 1e-6));
function update(time) {
  const frame = Math.round(time * fps * 1e6) / 1e6, shot = shotAt(frame);
  U.uTime.value = time;                                    // shaders, rain and cloth read the time and the wind from here
  const result = [path, face][shot](time, frame), { camera, light } = result, fire = flame();
  U.uWind.value.set(...light.light.wind);
  keeper.finishCoat(time, lantern);                        // after the hands: the coat hangs from the final arms

  set.bolt.at(time);
  set.sky.userData.glow(BOLT, light.light.flash * 4);
  set.rain.userData.follow(vector(0, 3.5, keeper.W.Hips.p.z));
  set.glow.material.uniforms.pos.value.copy(fire);
  const { breath } = set, out = marks.exhale.map(start => ss(start, start + 5, frame) * (1 - ss(start + 6, start + 17, frame)));
  const mouth = vector(.02, .02, .22).applyQuaternion(keeper.W.Head.d).add(keeper.W.Head.p);
  breath.visible = shot === 1; breath.position.copy(mouth); breath.quaternion.copy(camera.quaternion);
  breath.material.uniforms.amount.value = .34 * Math.max(...out);
  for (const scene of [set.background, set.figures, set.air]) scene.updateMatrixWorld(true);
  return { ...result, shot };
}

// Measure the drawn skin and boots in millimetres. The foot in the air is quick by nature, so its leg is left out of the pose.
function measure(time) {
  const { shot, step, contact } = update(time), pose = {};
  const feet = ['Left', 'Right'].filter(side => step.feet[side].down).map(side => keeper.footContact(side, step.prints[side]));
  const { name, gap_mm, pen_mm, wrist_deg } = contact;
  for (const [bone, { p }] of Object.entries(keeper.W)) {
    const side = bone.match(/^(Left|Right)(UpLeg|Leg|Foot|ToeBase)$/)?.[1];
    if (!side || step.feet[side].down) pose[bone] = p.toArray();
  }
  return { shot, feet, hands: [{ name, gap_mm, pen_mm, wrist_deg }], pose };
}

// ---------- the page ----------
// v=top and v=side look at the whole figure, c=RightHand&az=40&el=15&d=.6 looks at one bone from close by (degrees and metres).
function otherView(query, light) {
  const bone = query.get('c'), view = query.get('v');
  if (!bone && view !== 'top' && view !== 'side') return null;
  const target = bone ? keeper.bones[bone].getWorldPosition(vector()) : keeper.W.Hips.p.clone(), number = (name, standard) => +(query.get(name) ?? standard);
  const az = number('az', bone ? 40 : 90) * PI / 180, el = number('el', view === 'top' ? 89 : 15) * PI / 180, d = number('d', bone ? .6 : 4);
  const from = target.clone().add(vector(Math.sin(az) * Math.cos(el), Math.sin(el), Math.cos(az) * Math.cos(el)).multiplyScalar(d));
  Object.assign(light, { focus: d, dof: .3 });
  return look(from.toArray(), target.toArray(), bone ? 30 : 42);
}

export async function init(parent, query) {
  THREE.ColorManagement.enabled = false;                   // colours are mixed like paint, in display values
  const w = Math.round(width * +(query.get('s') || 1)), h = Math.round(height * +(query.get('s') || 1));
  const renderer = new THREE.WebGLRenderer({ preserveDrawingBuffer: true, antialias: false, powerPreference: 'high-performance' });
  renderer.outputColorSpace = THREE.LinearSRGBColorSpace;
  renderer.setSize(w, h);
  parent.appendChild(renderer.domElement);
  await build(new Engine(renderer, w, h, +(query.get('ss') || 2)));

  const gl = renderer.getContext(), card = gl.getExtension('WEBGL_debug_renderer_info');
  window.GPU = gl.getParameter(card ? card.UNMASKED_RENDERER_WEBGL : gl.RENDERER);
  window.FILM = { title, fps, frames, width: w, height: h, shots };
  window.frameData = () => renderer.domElement.toDataURL('image/png');
  window.checkAt = async time => measure(time);
  window.renderAt = async time => {
    const { shot, camera, light } = update(time);
    engine.frame(set.background, set.figures, set.air, otherView(query, light) || camera, light);
    gl.finish();
    return shot;
  };
}

// Load the keeper, take a lantern and build the place.
async function build(renderEngine) {
  engine = renderEngine;
  const { files, palette } = await read('./assets/character.json'), url = file => './assets/' + file;
  keeper = await Actor.load(url(files.model), url(files.clips), { face: url(files.textures.face), lips: url(files.textures.lips) }, palette);
  lantern = places.lantern();
  set = buildPlace();
}
export { build, update, measure };
