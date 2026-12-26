import { PerspectiveCamera } from 'three';
// Clamp a value between bounds in the same units, default 0 to 1.
export const cl = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
// Interpolate numbers in matching units by a fraction, allowing extrapolation.
export const lerp = (start, end, fraction) => start + (end - start) * fraction;
// Ease between two times or distances in matching units with a smooth cubic.
export const ss = (start, end, value) => {
  const k = cl((value - start) / (end - start));
  return k * k * (3 - 2 * k);
};
// Ease out over two times or distances in matching units.
export const out = (start, end, value) => 1 - (1 - cl((value - start) / (end - start))) ** 3;
// Return eyelid closure at time in seconds, followed by any blink starts in seconds.
export const blink = (time, ...starts) => {
  let r = 0;
  for (const a of starts) {
    const f = (time - a) * 24;
    r = Math.max(r, f < 0 ? 0 : f < 2 ? (f + 1) / 2 : f < 4 ? 1 : f < 7 ? 1 - (f - 3) / 4 : 0);
  }
  return cl(r);
};
// Blend expression weights at seconds from [start, expression, duration=0.2] beats.
export const act = (time, beats) => {
  let f = { ...beats[0][1] };
  for (let i = 1; i < beats.length; i++) {
    const [t0, e, d = 0.2] = beats[i];
    if (time < t0) break;
    const k = out(t0, t0 + d, time),
      g = {};
    for (const n of new Set([...Object.keys(f), ...Object.keys(e)])) g[n] = lerp(f[n] || 0, e[n] || 0, k);
    f = g;
  }
  return f;
};
// Jump gaze over two frames from [seconds,[yaw,pitch]] beats in radians, with optional dart strength.
export const eyes = (time, beats, strength = 1) => {
  let g = beats[0][1];
  for (let i = 1; i < beats.length; i++) {
    const u = cl(((time - beats[i][0]) * 24) / 2);
    g = g.map((x, j) => lerp(x, beats[i][1][j], u));
  }
  const n = Math.floor(time * 2.3);
  const h = (q) => {
    const v = Math.sin(q * 127.1) * 43758.5453;
    return v - Math.floor(v) - 0.5;
  };
  return [g[0] + 0.035 * strength * h(n + 1), g[1] + 0.02 * strength * h(n + 57)];
};
// Return handheld camera drift [x,y] in metres from seconds, amplitude multiplier and phase in radians.
export const hand = (time, strength = 1, phase = 0) => [
  (Math.sin(time * 1.7 + phase) + 0.5 * Math.sin(time * 3.9 + phase * 2)) * 0.004 * strength,
  (Math.sin(time * 2.1 + 1 + phase) + 0.5 * Math.sin(time * 4.7 + phase)) * 0.003 * strength,
];
// Vertical field of view in degrees of a lens in millimetres on a 36 mm wide picture: 27 is wide, 35 to 45 normal, 55 and more close.
export const lens = (mm) => (2 * Math.atan(10.125 / mm) * 180) / Math.PI;
// Aim a 16:9 camera between metre positions using vertical FOV in degrees and optional roll in radians.
export function look(position, target, fov, roll = 0) {
  const camera = new PerspectiveCamera(fov, 16 / 9, 0.035, 420);
  camera.position.set(...position);
  camera.up.set(Math.sin(roll), Math.cos(roll), 0);
  camera.lookAt(...target);
  camera.updateMatrixWorld(true);
  return camera;
}
