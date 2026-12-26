#!/usr/bin/env node
// film.mjs - the one command of this skill: node film.mjs COMMAND PROJECT [options]. MIT licence.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { Stop, stop, run, closeAll, sleep, rel, SKILL, WIN, MAC, SETTINGS, saveSettings, findChrome, findFfmpeg, findPython, need, program, must,
  takeLock, openProject, readShots, filmHash, freeSpace, needSpace, putInPlace } from './common.mjs';
import { openPage, serveFiles, projectMounts, starterMounts } from './browser.mjs';

// browser and ffmpeg inherit the low priority: the computer stays usable
try { os.setPriority(0, os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* not allowed here */ }

const SELF = `node "${rel(path.join(SKILL, 'scripts', 'film.mjs'))}"`;
const QUICK = 's=.5&ss=1', PART = 120; // the quick look; frames in one part of the video

// ---------- commands and their options: true = a value follows, false = a switch ----------
const SIZE = { s: true, ss: true, full: false, q: true };
const LOOK = { ...SIZE, cols: true, width: true };
const WAIT = { timeout: true, 'lock-wait': true };
const COMMANDS = {
  doctor: [doctor, { ffmpeg: true, ffprobe: true, chrome: true, python: true, angle: true, ...WAIT },
    '[PROJECT] [--ffmpeg PATH] [--chrome PATH] [--python PATH] [--angle NAME]',
    'checks all programs, the graphics card and the disk; a given path is remembered. Installs nothing.'],
  new: [make, {}, 'PROJECT', 'copies the starter film into a new, empty folder.'],
  still: [still, { ...SIZE, ...WAIT }, 'PROJECT 1,2.5,f190 [--full] [--s 1] [--ss 1] [--q "v=side"]',
    'PNG of single moments in full size -> out/stills/. --full draws them as fine as in the finished film (--s 1 --ss 2).'],
  sheet: [sheet, { every: true, from: true, to: true, at: true, ...LOOK, ...WAIT },
    'PROJECT [--every 0.5] [--from a --to b] [--at 1,2,f60] [--cols 5] [--width 384] [--s 0.5] [--ss 1]',
    'many moments on one page, with frame and second -> out/sheet.jpg'],
  strip: [strip, { n: true, step: true, ...LOOK, ...WAIT }, 'PROJECT 4.6 [--n 12] [--step 1] [--cols 4] [--width 480] [--s 0.5] [--ss 1]',
    'neighbouring frames from this moment on, to judge one movement -> out/strip_f0110.jpg'],
  check: [check, { from: true, to: true, q: true, feet: true, hand: true, inside: true, joint: true, light: true, ...WAIT }, 'PROJECT [--from a --to b]',
    'measures feet, hands, joints and light in every frame -> out/check.json; exit code 2 when something is outside its limit.'],
  video: [video, { s: true, ss: true, from: true, to: true, q: true, crf: true, fresh: false, ...WAIT }, 'PROJECT [--s 1] [--ss 2] [--from a --to b] [--fresh]',
    'draws the film in parts of 120 frames and joins them -> out/picture.mp4. Called again, it goes on where it stopped.'],
  mix: [mix, { lufs: true, peak: true, music: true }, 'PROJECT [--music FILE] [--lufs -16]',
    'sound/cues.json and sfx/ -> out/mix.wav, with a table of all levels.'],
  finish: [finish, { name: true }, 'PROJECT [--name NAME]', 'picture and sound -> out/NAME.mp4, then measures that file and makes a contact sheet of it.'],
  serve: [serve, { port: true }, 'PROJECT [--port N]', 'gives a local address with a player for your own browser.'],
};
const HELP = `node film.mjs COMMAND PROJECT [options]

${Object.entries(COMMANDS).map(([name, [, , usage, text]]) => `  ${name} ${usage}\n      ${text}`).join('\n')}

--s is the size of the picture (1 = full, 0.5 = half), --ss how finely it is drawn inside. Without a graphics card take --s 0.25 --ss 1 to look.
Moments are seconds (2.5) or frames (f60). --from and --to are both included. --q adds words to the page address, for example "v=side" or "c=Head&az=40".
Wherever a browser draws: --timeout SECONDS (default 300), --lock-wait MINUTES (default 60).`;

function readLine(argv) {
  const [name, ...rest] = argv;
  if (!name || name === 'help' || name === '--help' || name === '-h') { console.log(HELP); return null; }
  if (!Object.hasOwn(COMMANDS, name)) stop(`"${name}" is no command: use one of ${Object.keys(COMMANDS).join(', ')}.`);
  const [action, known, usage] = COMMANDS[name], words = [], opt = {};
  for (let i = 0; i < rest.length; i++) {
    if (!rest[i].startsWith('--')) { words.push(rest[i]); continue; }
    const [, key, , inline] = rest[i].match(/^--([^=]*)(=(.*))?$/s);
    if (key === 'help') { console.log(`node film.mjs ${name} ${usage}\n${COMMANDS[name][3]}`); return null; }
    if (!Object.hasOwn(known, key)) stop(`"--${key}" is no option of ${name}: use ${Object.keys(known).map(k => '--' + k).join(', ') || 'none'}.`);
    if (!known[key]) opt[key] = true;
    else { opt[key] = inline ?? rest[++i]; if (opt[key] === undefined) stop(`--${key} needs a value: film.mjs ${name} ${usage}.`); }
  }
  return { name, action, words, opt };
}
const number = (opt, key, standard, low = -Infinity, high = Infinity) => {
  if (opt[key] === undefined) return standard;
  const v = Number(opt[key]);
  if (Number.isFinite(v) && v >= low && v <= high) return v;
  stop(`--${key} ${opt[key]} is not possible: give a number${low > -Infinity ? ` from ${low}` : ''}${high < Infinity ? ` to ${high}` : ''}.`);
};
const whole = (...a) => Math.round(number(...a));

// ---------- moments ----------
// "2.5" (seconds) or "f60" -> frame number inside the film
function moment(text, film) {
  const m = String(text).trim().match(/^(f)?(\d*\.?\d+)$/i);
  if (!m || (m[1] && m[2].includes('.'))) stop(`"${text}" is no moment: write seconds like 2.5 or a frame like f60.`);
  const frame = m[1] ? +m[2] : Math.round(+m[2] * film.fps);
  if (frame > film.frames) stop(`${text} is after the end of the film: the last frame is f${film.frames - 1} (${((film.frames - 1) / film.fps).toFixed(2)} s).`);
  return Math.min(frame, film.frames - 1);
}
function range(opt, film) {
  const from = opt.from === undefined ? 0 : moment(opt.from, film), to = opt.to === undefined ? film.frames - 1 : moment(opt.to, film);
  return to >= from ? [from, to] : stop(`--from ${opt.from} lies after --to ${opt.to}: exchange them.`);
}
const pad = f => 'f' + String(f).padStart(4, '0');
const seconds = (f, film) => (f / film.fps).toFixed(2);
const slug = text => text.replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '');
const tagOf = opt => (opt.q ? '_' + slug(opt.q) : ''); // another view gets another file name
const FF = ['-hide_banner', '-nostdin', '-y', '-v', 'error'];
const query = (base, more) => { const q = new URLSearchParams(base); for (const [k, v] of new URLSearchParams(more || '')) q.set(k, v); return q.toString(); };
const shotOf = (film, frame) => film.shots.findIndex(s => frame >= s.from && frame <= s.to);

// The page address for the size of a picture: --s and --ss go before --full, --full before the standard of the command.
const sizeOf = (opt, s, ss) => `s=${number(opt, 's', opt.full ? 1 : s, .1, 4)}&ss=${number(opt, 'ss', opt.full ? 2 : ss, .5, 4)}`;
const browserFor = (dir, opt) => openPage({ mounts: projectMounts(dir), parent: path.join(dir, 'out', '.tmp'), timeout: number(opt, 'timeout', 300, 1) });

// Lock, browser, page: everything that draws goes through here. The mistakes in the options are found before the lock is taken.
async function withPage(dir, name, opt, base, work) {
  need.chrome(); readShots(dir);
  await takeLock(name, dir, number(opt, 'lock-wait', 60, 0));
  const page = await browserFor(dir, opt), film = await page.load(query(base, opt.q)), result = await work(page, film);
  report(page); await page.close();
  return result;
}
// Shader mistakes do not stop a page: the object is simply not drawn. So whatever the page wrote as an error is shown.
function report(page) {
  const lines = [...new Set(page.missing)].map(f => 'file not found: ' + f).concat(page.notes());
  for (const line of lines.slice(0, 8)) console.log(`[CHECK] the page wrote an error, correct it: ${line.slice(0, 600)}`);
  return lines;
}

// ---------- doctor ----------
async function doctor([project], opt) {
  const given = {};
  for (const key of ['ffmpeg', 'ffprobe', 'chrome', 'python']) {
    if (opt[key] === undefined) continue;
    const file = path.resolve(opt[key]);
    if (!fs.existsSync(file) || !fs.statSync(file).isFile()) stop(`--${key}: ${file} is no file, give the full path of the program itself.`);
    given[key] = file;
  }
  if (opt.angle !== undefined) given.angle = opt.angle === 'auto' ? undefined : opt.angle;
  if (Object.keys(given).length) { saveSettings(given); console.log(`remembered in ${SETTINGS}: ${Object.keys(given).join(', ')}`); }

  let bad = 0;
  const line = (good, name, found, cure) => {
    console.log(`${good ? '[ok]     ' : '[MISSING]'} ${name}: ${found}`);
    if (!good) { bad++; console.log(`          ${cure}`); }
  };
  line(+process.versions.node.split('.')[0] >= 20, 'Node.js 20 or newer', process.version, 'Install the current LTS version from https://nodejs.org.');
  const ff = findFfmpeg(), lacks = [];
  if (ff) {
    const abilities = (await program(ff.ffmpeg, ['-hide_banner', '-encoders'])).out + (await program(ff.ffmpeg, ['-hide_banner', '-filters'])).out;
    lacks.push(...['libx264', 'aac', 'ebur128'].filter(w => !new RegExp(`\\s${w}\\s`).test(abilities)));
  }
  const get = WIN ? 'winget install Gyan.FFmpeg, then open a new terminal' : MAC ? 'brew install ffmpeg' : 'sudo apt install ffmpeg';
  line(ff && !lacks.length, 'ffmpeg', ff ? `${ff.version}${lacks.length ? `, without ${lacks.join(', ')}` : ''} (${ff.ffmpeg})` : 'not found',
    `Install a full build (${get}), or name it: doctor --ffmpeg PATH.`);
  line(ff?.ffprobe, 'ffprobe', ff?.ffprobe || 'not found', `It comes with ffmpeg (${get}), or name it: doctor --ffprobe PATH.`);
  const chrome = findChrome();
  line(chrome, 'Chrome or Edge', chrome || 'not found', 'Install Google Chrome, or name another Chromium browser: doctor --chrome PATH.');
  const py = findPython();
  const install = WIN ? 'winget install Python.Python.3.12, then: python -m pip install numpy'
    : MAC ? 'brew install python, then: python3 -m pip install numpy' : 'sudo apt install python3 python3-numpy';
  line(py.command, 'Python 3 with numpy', py.version ? `${py.version} (${py.command})` : py.bare ? `${py.bare} is there, numpy is missing` : 'not found',
    `${py.bare ? `Run: ${py.bare} -m pip install numpy` : `Install it (${install})`}, or name another one: doctor --python PATH.`);

  if (chrome) bad += await graphics(project, opt);
  const place = project && fs.existsSync(project) ? path.resolve(project) : process.cwd(), free = freeSpace(place);
  if (free !== null) console.log(`${free >= 5 ? '[ok]     ' : '[CHECK]  '} free disk space: ${free.toFixed(1)} GB for ${place}`
    + (free >= 5 ? '' : '. Make room, a film with its parts needs up to 5 GB'));
  console.log(bad ? `\n${bad} point(s) to correct. Nothing was installed. Correct them, open a new terminal and run doctor again.`
    : `\nAll programs are there.${run.checks ? ' Read the [CHECK] lines above.' : ''}`);
  return bad ? 1 : 0;
}
async function graphics(project, opt) {
  const own = project ? openProject(project, 'doctor') : null, starter = path.join(SKILL, 'starter', 'index.html');
  try { await takeLock('doctor', own || SKILL, number(opt, 'lock-wait', 5, 0)); }
  catch (e) { console.log(`[CHECK]   graphics card: not tested. ${e.message}`); run.checks = true; return 0; }
  const page = own ? await browserFor(own, opt) : await openPage({ mounts: starterMounts(), timeout: number(opt, 'timeout', 300, 1) });
  let card = null, trouble = own || fs.existsSync(starter) ? null : `${rel(starter)} is not there`, said = '';
  if (!trouble) {
    try {
      const start = Date.now(), film = await page.load(QUICK);
      card = await page.evaluate('window.GPU || null');
      await page.frame(0);
      said = `"${film.title}" opened and drew its first picture in ${((Date.now() - start) / 1000).toFixed(1)} s`;
    } catch (e) { trouble = e.message; }
  }
  card ||= await page.evaluate(`(() => { const g = document.createElement('canvas').getContext('webgl2'); if (!g) return null;
    const x = g.getExtension('WEBGL_debug_renderer_info'); return String(g.getParameter(x ? x.UNMASKED_RENDERER_WEBGL : g.RENDERER)); })()`).catch(() => null);
  const soft = /swiftshader|llvmpipe|softpipe|software|basic render/i.test(card || '');
  const other = 'Update the driver of the graphics card, or name another way to it: doctor --angle NAME (vulkan, gl-egl, gl, metal, d3d11, default).';
  if (!card) console.log(`[MISSING] graphics card: the browser has no WebGL2\n          ${other}`);
  else if (soft) console.log(`[CHECK]   graphics card: ${card}\n          This is a software renderer: every picture takes many seconds. ${other}`);
  else console.log(`[ok]      graphics card: ${card}`);
  if (said) console.log(`[ok]      ${own ? 'project' : 'starter'} page: ${said}`);
  if (trouble) console.log(`[CHECK]   ${own ? 'project' : 'starter'} page: ${trouble}`);
  if (trouble || (card && soft) || (!trouble && report(page).length)) run.checks = true;
  await page.close();
  return card ? 0 : 1;
}

// ---------- new ----------
async function make([arg]) {
  if (!arg) stop('Name the new folder: film.mjs new PROJECT.');
  const dir = path.resolve(arg), from = name => path.join(SKILL, ...name.split('/'));
  const parts = [['starter', '.'], ['engine', 'engine'], ['assets/character', 'assets'], ['assets/sfx', 'sfx']];
  for (const [name] of parts) if (!fs.existsSync(from(name))) stop(`The skill is incomplete, ${from(name)} is missing: install the skill again.`);
  if (fs.existsSync(dir) && (!fs.statSync(dir).isDirectory() || fs.readdirSync(dir).length)) stop(`${dir} is not empty: name a new folder.`);
  if (dir === SKILL || dir.startsWith(SKILL + path.sep)) stop(`${dir} lies inside the skill: make the project in your own folder.`);
  const filter = f => !/^(out|\.tmp|\.DS_Store|Thumbs\.db)$/.test(path.basename(f));
  for (const [name, to] of parts) fs.cpSync(from(name), path.join(dir, to), { recursive: true, filter });
  const film = readShots(dir);
  console.log(`New project "${film.title}" (${film.frames} frames, ${seconds(film.frames, film)} s): ${dir}`);
  console.log(`Look at it first:  ${SELF} sheet "${rel(dir)}"`);
  return 0;
}

// ---------- still, sheet, strip ----------
async function still([project, moments], opt) {
  const dir = openProject(project, 'still'), film = readShots(dir);
  if (!moments) stop('Say which moments: film.mjs still PROJECT 1,2.5,f190.');
  const frames = moments.split(',').filter(Boolean).map(m => moment(m, film)), folder = path.join(dir, 'out', 'stills');
  const size = sizeOf(opt, 1, 1), [s, ss] = new URLSearchParams(size).values(), small = s === '1' ? '' : `_s${s}`; // another size gets another name
  fs.mkdirSync(folder, { recursive: true });
  await withPage(dir, 'still', opt, size, async page => {
    for (const f of frames) {
      const file = path.join(folder, `${pad(f)}_${seconds(f, film)}s${tagOf(opt)}${small}.png`);
      fs.writeFileSync(file, await page.frame(f / film.fps)); console.log(rel(file));
    }
  });
  if (ss < 2) console.log(`Drawn with --ss ${ss}: lines are rougher than in the film. Use --full to judge lines and small forms.`);
  return 0;
}
async function pictures(dir, name, frames, opt, file, cols, width) {
  if (!frames.length) stop('No moment is left: widen --from and --to.');
  const shots = readShots(dir), rows = Math.ceil(frames.length / cols);
  if (cols * (width + 4) > 16000 || rows * (width * .5625 + 4) > 16000) {
    stop(`${frames.length} pictures do not fit on one page: take fewer (--every), more columns (--cols) or a smaller --width.`);
  }
  await withPage(dir, name, opt, sizeOf(opt, .5, 1), async (page, film) => {
    await page.evaluate(`__ink.sheet(${JSON.stringify({ count: frames.length, cols, width })})`);
    for (const [i, f] of frames.entries()) {
      const shot = film.shots[shotOf(film, f)]?.name ?? '';
      await page.evaluate(`__ink.add(${i}, ${f / film.fps}, ${JSON.stringify(`f${f}  ${seconds(f, film)} s  ${shot}`)})`);
    }
    fs.writeFileSync(file, Buffer.from((await page.evaluate('__ink.finish()')).split(',')[1], 'base64'));
  });
  console.log(`${rel(file)}: ${frames.length} pictures, f${frames[0]} to f${frames.at(-1)} of ${shots.frames} frames`);
  return 0;
}
async function sheet([project], opt) {
  const dir = openProject(project, 'sheet'), film = readShots(dir), [from, to] = range(opt, film);
  const step = number(opt, 'every', .5, 1 / film.fps) * film.fps;
  let frames = [];
  if (opt.at !== undefined) frames = opt.at.split(',').filter(Boolean).map(m => moment(m, film));
  else for (let x = from; Math.round(x) <= to; x += step) frames.push(Math.round(x));
  return pictures(dir, 'sheet', frames, opt, path.join(dir, 'out', `sheet${tagOf(opt)}.jpg`), whole(opt, 'cols', 5, 1, 40), whole(opt, 'width', 384, 80, 1920));
}
async function strip([project, start], opt) {
  const dir = openProject(project, 'strip'), film = readShots(dir);
  if (!start) stop('Say where the movement begins: film.mjs strip PROJECT 4.6.');
  const first = moment(start, film), n = whole(opt, 'n', 12, 1, 200), step = whole(opt, 'step', 1, 1, 240);
  const frames = Array.from({ length: n }, (_, i) => first + i * step).filter(f => f < film.frames);
  return pictures(dir, 'strip', frames, opt, path.join(dir, 'out', `strip_${pad(first)}${tagOf(opt)}.jpg`), whole(opt, 'cols', 4, 1, 40), whole(opt, 'width', 480, 80, 1920));
}

// ---------- check ----------
async function check([project], opt) {
  const dir = openProject(project, 'check'), plan = readShots(dir), [from, to] = range(opt, plan);
  const limit = {}; // millimetres; light: steps of 255
  for (const [key, standard] of Object.entries({ feet: 5, hand: 5, inside: 1.5, joint: 60, light: 10 })) limit[key] = number(opt, key, standard, 0);
  const rows = [], other = [];
  await withPage(dir, 'check', opt, QUICK, async (page, film) => {
    for (const key of ['frames', 'fps']) {
      if (film[key] !== plan[key]) other.push(`shots.json says ${plan[key]} ${key}, window.FILM says ${film[key]}: read both from shots.json`);
    }
    if (await page.evaluate('typeof window.checkAt !== "function"')) {
      other.push('window.checkAt is missing, so feet, hands and joints were not measured: add it to film.js');
    }
    let told = Date.now();
    for (let f = from; f <= to; f += 8) {
      rows.push(...await page.evaluate(`__ink.measure(${f}, ${Math.min(to, f + 7)}, ${film.fps})`));
      if (Date.now() - told > 10000) { told = Date.now(); console.log(`  measured f${rows.at(-1).frame} of f${to}`); }
    }
    for (const line of report(page)) other.push('the page wrote an error: ' + line.slice(0, 300));
  });

  const found = new Map(), worst = {}; // found: one list of frames per thing that is outside its limit
  const shotAt = f => shotOf(plan, f);
  const look = (kind, name, what, value, unit, max, frame, hint) => {
    const w = worst[kind] ||= { count: 0 }, size = Math.abs(value);
    w.count++; if (!(size <= (w.value ?? -1))) Object.assign(w, { value: size, name, what, frame });
    if (size <= max) return;                                   // NaN is never inside a limit
    const key = [kind, name, what, shotAt(frame)].join('|');
    if (!found.has(key)) found.set(key, { kind, name, what, unit, limit: max, shot: plan.shots[shotAt(frame)]?.name, list: [] });
    found.get(key).list.push({ frame, value: size, hint });
  };
  const distance = (a, b) => 1000 * Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
  rows.forEach((row, i) => {
    const c = row.check || {}, before = rows[i - 1], shot = shotAt(row.frame), same = before && shotAt(before.frame) === shot;
    if (row.drawn !== shot && Number.isInteger(row.drawn) && !other.some(t => t.startsWith('renderAt'))) {
      other.push(`renderAt draws shot ${row.drawn} at f${row.frame}, shots.json has shot ${shot} there: correct the times`);
    }
    for (const foot of c.feet || []) {
      if (foot.gap_mm !== undefined) look('feet', foot.name, 'gap', foot.gap_mm, 'mm', limit.feet, row.frame);
      if (foot.slip_mm !== undefined) look('feet', foot.name, 'slip', foot.slip_mm, 'mm', limit.feet, row.frame);
    }
    for (const hand of c.hands || []) {
      if (hand.gap_mm !== undefined) look('hands', hand.name, 'gap', hand.gap_mm, 'mm', limit.hand, row.frame);
      if (hand.pen_mm !== undefined) look('inside', hand.name, 'inside the object', hand.pen_mm, 'mm', limit.inside, row.frame);
    }
    if (same) {
      for (const [bone, at] of Object.entries(c.pose || {})) {
        const last = before.check?.pose?.[bone]; if (!last) continue;
        // the step before and the step after tell a jump (they are small) from a quick movement (they are large too)
        const inShot = r => (r && shotAt(r.frame) === shot ? r.check?.pose?.[bone] : null), older = inShot(rows[i - 2]), next = inShot(rows[i + 1]);
        const step = distance(at, last), around = [older && distance(last, older), next && distance(next, at)].filter(Number.isFinite);
        const near = Math.max(...around), steps = `the neighbouring steps are ${near.toFixed(0)} mm`;
        const hint = around.length ? (step > 2.5 * near ? 'a jump, ' : 'a quick movement, ') + steps : undefined;
        look('joints', bone, 'moves', step, 'mm in one frame', limit.joint, row.frame, hint);
      }
      const change = row.light - before.light;
      if (!plan.flashes.has(row.frame)) look('light', 'picture', 'brightness changes by', change, 'of 255 in one frame', limit.light, row.frame);
    }
  });

  const findings = [], f1 = v => (Number.isFinite(v) ? v.toFixed(1) : String(v));
  for (const { list, ...f } of found.values()) {
    const top = list.reduce((a, b) => (b.value <= a.value ? a : b)), runs = [];
    for (const { frame } of list) { const r = runs.at(-1); if (r && frame === r[1] + 1) r[1] = frame; else runs.push([frame, frame]); }
    findings.push({ ...f, worst: +f1(top.value), frame: top.frame, second: +seconds(top.frame, plan), count: list.length, frames: runs, note: top.hint });
  }
  const label = { feet: 'feet', hands: 'hands', inside: 'hands inside objects', joints: 'joints', light: 'light' };
  for (const kind of Object.keys(label)) {
    const mine = findings.filter(f => f.kind === kind).sort((a, b) => b.worst - a.worst), w = worst[kind];
    if (!w) { console.log(`[ok]    ${label[kind]}: nothing to measure${kind === 'light' ? '' : ' (checkAt gives no values)'}`); continue; }
    if (!mine.length) console.log(`[ok]    ${label[kind]}: ${w.count} values, the largest is ${f1(w.value)} (${w.name}, ${w.what}, f${w.frame})`);
    for (const f of mine.slice(0, 12)) {
      const more = f.frames.length - 6, where = f.frames.slice(0, 6).map(([a, b]) => (a === b ? `f${a}` : `f${a}-f${b}`)).join(', ');
      console.log(`[CHECK] ${label[kind]}, ${f.name}: ${f.what} ${f1(f.worst)} ${f.unit} at f${f.frame} (${f.second.toFixed(2)} s, shot "${f.shot}"), `
        + `limit ${f.limit}. Outside in ${where}${more > 0 ? ` and ${more} more places` : ''}${f.note ? '. It is ' + f.note : ''}`);
    }
    if (mine.length > 12) console.log(`[CHECK] ${label[kind]}: ${mine.length - 12} more, see out/check.json`);
  }
  for (const text of new Set(other)) if (!text.startsWith('the page wrote')) console.log(`[CHECK] ${text}`);
  const ok = !findings.length && !other.length, file = path.join(dir, 'out', 'check.json');
  const light = rows.map(r => +r.light.toFixed(2));
  fs.writeFileSync(file, JSON.stringify({ ok, from, to, limits: limit, findings, other: [...new Set(other)], worst, light }, null, 1));
  console.log(`${ok ? '[ok]   ' : '[CHECK]'} ${rows.length} frames measured, ${findings.length + new Set(other).size} finding(s) -> ${rel(file)}`);
  return ok ? 0 : 2;
}

// ---------- video ----------
async function packets(ff, file, decode = false) {
  const count = decode ? 'frames' : 'packets', want = `stream=nb_read_${count},width,height`;
  const r = await program(ff.ffprobe, ['-v', 'error', '-threads', '2', '-select_streams', 'v:0', `-count_${count}`, '-show_entries', want, '-of', 'json', file]);
  const s = r.code === 0 ? JSON.parse(r.out).streams?.[0] : null;
  return s ? { n: +s[`nb_read_${count}`], width: s.width, height: s.height } : { n: 0 };
}
const clock = s => `${Math.floor(s / 60)}:${String(Math.round(s) % 60).padStart(2, '0')}`;

async function video([project], opt) {
  const dir = openProject(project, 'video'), plan = readShots(dir), ff = need.ffmpeg(), [from, to] = range(opt, plan), out = path.join(dir, 'out');
  const s = number(opt, 's', 1, .1, 4), ss = number(opt, 'ss', 2, .5, 4), crf = number(opt, 'crf', 16, 0, 40), view = tagOf(opt);
  needSpace(out, 1);
  const parts = path.join(out, 'parts', `s${s}_ss${ss}_crf${crf}${view}`), state = path.join(parts, 'film.json'), hash = filmHash(dir);
  fs.mkdirSync(parts, { recursive: true });
  let old = null; try { old = JSON.parse(fs.readFileSync(state, 'utf8')).hash; } catch { /* first time */ }
  const ready = fs.readdirSync(parts).filter(f => /^f\d+-f\d+\.mp4$/.test(f));
  if (ready.length && (opt.fresh || old !== hash)) {
    console.log(opt.fresh ? 'All parts are drawn again (--fresh).' : 'The film was changed since the last parts were drawn, so all parts are drawn again.');
    for (const f of ready) fs.unlinkSync(path.join(parts, f));
  }
  for (const f of fs.readdirSync(parts)) if (f.endsWith('.unfinished.mp4')) fs.unlinkSync(path.join(parts, f));
  fs.writeFileSync(state, JSON.stringify({ hash }));

  const list = [], open = [];
  for (let a = from, b; a <= to; a = b + 1) {
    b = Math.min(to, (Math.floor(a / PART) + 1) * PART - 1);
    list.push({ a, b, n: b - a + 1, file: path.join(parts, `${pad(a)}-${pad(b)}.mp4`) });
  }
  for (const p of list) if (!fs.existsSync(p.file) || (await packets(ff, p.file)).n !== p.n) open.push(p);
  const total = to - from + 1, todo = open.reduce((n, p) => n + p.n, 0);
  console.log(`${total} frames in ${list.length} part(s)${todo < total ? `, ${total - todo} frames are there already` : ''}${todo ? `, ${todo} to draw` : ''}`);
  if (todo) await draw(dir, open, todo, { s, ss, crf, ff, fps: plan.fps, frames: plan.frames, opt });

  // join, then read the whole file once and count
  const all = from === 0 && to === plan.frames - 1, file = path.join(out, `picture${view}${all ? '' : `_${pad(from)}-${pad(to)}`}.mp4`);
  const text = path.join(parts, 'list.txt'), joined = file.replace(/\.mp4$/, '.unfinished.mp4');
  fs.writeFileSync(text, list.map(p => `file '${path.basename(p.file)}'\n`).join(''));
  await must(ff.ffmpeg, [...FF, '-f', 'concat', '-safe', '0', '-i', text, '-c', 'copy', '-movflags', '+faststart', joined], 'Joining the parts');
  const got = await packets(ff, joined, true);
  if (got.n !== total) {
    fs.unlinkSync(joined);
    console.log(`[FAIL]  the joined file has ${got.n} frames, not ${total}: run "video" again with --fresh.`);
    return 2;
  }
  await putInPlace(joined, file);
  const made = { from, to, frames: total, fps: plan.fps, s, ss, q: opt.q || '', width: got.width, height: got.height, hash };
  fs.writeFileSync(file.replace(/\.mp4$/, '.json'), JSON.stringify(made, null, 1));
  console.log(`[ok]    ${rel(file)}: ${got.n} frames decoded, ${got.width}x${got.height}, ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
  if (!all) console.log('This is only a piece of the film. "finish" needs the whole film: run "video" without --from and --to.');
  return 0;
}

async function draw(dir, open, todo, { s, ss, crf, ff, fps, frames, opt }) {
  await takeLock('video', dir, number(opt, 'lock-wait', 60, 0));
  const start = async () => {
    const page = await browserFor(dir, opt), film = await page.load(query(`s=${s}&ss=${ss}`, opt.q));
    if (film.frames !== frames) stop(`shots.json says ${frames} frames, window.FILM says ${film.frames}: read both from shots.json.`);
    return page;
  };
  let page = await start(), done = 0, told = Date.now(), marks = []; // marks: [time, frames done], for the speed of the last minute
  const say = () => {
    told = Date.now(); marks = [...marks, [told, done]].slice(-7);
    const speed = (done - marks[0][1]) / ((told - marks[0][0]) / 1000);
    console.log(`  ${done} of ${todo} frames, ${speed.toFixed(2)} frames/s, ${clock((todo - done) / speed)} left`);
  };
  for (const part of open) {
    for (let attempt = 1; ; attempt++) {
      const before = done, unfinished = part.file.replace(/\.mp4$/, '.unfinished.mp4');
      const args = ['-hide_banner', '-y', '-v', 'error', '-f', 'image2pipe', '-c:v', 'png', '-framerate', String(fps), '-threads', '2', '-i', '-', '-an',
        '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2:out_color_matrix=bt709:out_range=tv,format=yuv420p,'
          + 'setparams=range=tv:color_primaries=bt709:color_trc=bt709:colorspace=bt709',
        '-c:v', 'libx264', '-preset', 'medium', '-crf', String(crf), '-threads', '2', '-g', '48',
        '-colorspace', 'bt709', '-color_primaries', 'bt709', '-color_trc', 'bt709', '-color_range', 'tv', unfinished];
      const { child, end } = program(ff.ffmpeg, args, { pipe: true });
      let closed = false; end.then(() => { closed = true; }, () => { closed = true; });
      try {
        for (let f = part.a; f <= part.b && !closed; f++) {
          const png = await page.frame(f / fps);
          if (!closed && !child.stdin.write(png)) await Promise.race([new Promise(r => child.stdin.once('drain', r)), end]);
          done++;
          if (!marks.length) marks.push([told = Date.now(), done]); // counted from here: the first picture also builds all shaders
          else if (Date.now() - told > 10000) say();
        }
        child.stdin.end();
        const r = await end, n = r.code === 0 ? (await packets(ff, unfinished)).n : 0;
        if (n !== part.n) {
          stop(`ffmpeg wrote ${n} of ${part.n} frames of ${path.basename(part.file)}: check the free disk space and run the command again, `
            + `it goes on here.${r.err ? '\n' + r.err.trim().slice(-600) : ''}`);
        }
        await putInPlace(unfinished, part.file);
        break;
      } catch (e) {
        child.kill('SIGKILL'); await end.catch(() => { });
        try { fs.unlinkSync(unfinished); } catch { /* not there yet */ }
        if (run.ending || !e.again || attempt > 1) throw e;
        console.log(`${e.message.split('\n')[0]}\nA new browser is started, the part ${path.basename(part.file)} is drawn again.`);
        done = before; marks = []; await page.close(); page = await start();
      }
    }
    if (!run.ending && done > marks[0][1] && (Date.now() - told > 2000 || done === todo)) say();
  }
  report(page); await page.close();
}

// ---------- mix ----------
async function mix([project], opt) {
  const dir = openProject(project, 'mix'), ff = need.ffmpeg(), py = need.python();
  readShots(dir);
  const args = [...py.args, path.join(SKILL, 'scripts', 'mix.py'), dir, '--ffmpeg', ff.ffmpeg,
    '--lufs', String(number(opt, 'lufs', -16, -40, -8)), '--peak', String(number(opt, 'peak', -1.5, -12, -.5))];
  if (opt.music !== undefined) {
    const music = path.resolve(opt.music);
    if (!fs.existsSync(music)) stop(`The music file ${music} does not exist: correct --music.`);
    args.push('--music', music);
  }
  const r = await program(py.command, args, { quiet: false });
  if (r.code !== 0) stop(r.err.trim().replace(/^ERROR: /, '') || 'mix.py stopped without a message: run "film.mjs doctor".');
  if (r.err.trim()) console.log(r.err.trim());
  return 0;
}

// ---------- finish ----------
async function finish([project], opt) {
  const dir = openProject(project, 'finish'), plan = readShots(dir), ff = need.ffmpeg();
  const out = path.join(dir, 'out'), picture = path.join(out, 'picture.mp4'), sound = path.join(out, 'mix.wav');
  if (!fs.existsSync(picture)) stop(`out/picture.mp4 is missing: first run film.mjs video "${project}".`);
  if (!fs.existsSync(sound)) stop(`out/mix.wav is missing: first run film.mjs mix "${project}".`);
  let made = {}; try { made = JSON.parse(fs.readFileSync(path.join(out, 'picture.json'), 'utf8')); } catch { /* made in another way */ }
  const quick = made.s && made.s !== 1 ? '-quick' : '';
  const name = (slug(String(opt.name || plan.title).replace(/\.mp4$/i, '')).toLowerCase() || 'film') + quick, file = path.join(out, name + '.mp4');
  if (['picture', 'mix'].includes(name)) stop(`"${name}" is the name of a working file: choose another --name.`);
  const length = plan.frames / plan.fps, limit = -1, draft = path.join(out, `${name}.unfinished.mp4`);
  let gain = 0, loud;
  for (let turn = 0; turn < 3; turn++) { // AAC can raise single peaks: measure the finished file, lower the sound a little if needed
    const af = `${gain ? `volume=${gain.toFixed(2)}dB,` : ''}apad=whole_dur=${length},atrim=end=${length}`;
    await must(ff.ffmpeg, [...FF, '-i', picture, '-i', sound, '-map', '0:v:0', '-map', '1:a:0', '-c:v', 'copy', '-af', af,
      '-c:a', 'aac', '-aac_tns', '0', '-b:a', '256k', '-ar', '48000', '-ac', '2', '-movflags', '+faststart', draft], 'Joining picture and sound');
    loud = await loudness(ff, draft);
    if (!(loud.peak > limit)) break;
    gain -= loud.peak - limit + .2;
    if (turn < 2) console.log(`The peak rose to ${loud.peak} dBTP in the finished file, the sound is written again ${(-gain).toFixed(1)} dB lower.`);
  }
  await putInPlace(draft, file);
  const want = 'stream=codec_type,codec_name,width,height,pix_fmt,color_space,avg_frame_rate,nb_read_frames,duration';
  const probe = await must(ff.ffprobe, ['-v', 'error', '-threads', '2', '-count_frames', '-show_entries', want, '-of', 'json', file], 'Reading the finished file');
  const kind = name => JSON.parse(probe.out).streams.find(x => x.codec_type === name) || {}, v = kind('video'), a = kind('audio');
  const [up, down] = (v.avg_frame_rate || '0/1').split('/'), rate = up / down, shape = shapeOf(dir, made);
  const rows = [
    ['picture', `${v.width}x${v.height}, ${v.codec_name}, ${v.pix_fmt}, ${v.color_space || 'no colour tag'}`,
      v.codec_name === 'h264' && v.pix_fmt === 'yuv420p' && (!shape || (v.width === shape[0] && v.height === shape[1]))],
    ['frames', `${v.nb_read_frames} decoded, ${plan.frames} planned, ${rate} per second`,
      +v.nb_read_frames === plan.frames && Math.abs(rate - plan.fps) < .001],
    ['length', `picture ${(+v.duration).toFixed(3)} s, sound ${(+a.duration).toFixed(3)} s`,
      Math.abs(v.duration - length) < .002 && Math.abs(a.duration - length) < .03],
    ['loudness', `${loud.lufs} LUFS (wanted: -16, one more or less)`, Math.abs(loud.lufs + 16) <= 1],
    ['true peak', `${loud.peak} dBTP (at most ${limit})`, loud.peak <= limit]];
  console.log(`${rel(file)}  ${(fs.statSync(file).size / 1e6).toFixed(1)} MB`);
  for (const [what, value, ok] of rows) console.log(`${ok ? '[ok]  ' : '[FAIL]'} ${what}: ${value}`);
  if (quick) console.log(`[CHECK] this is a quick look (--s ${made.s}), not the finished film: run "video" without --s for the delivery`);
  if (made.hash && made.hash !== filmHash(dir)) console.log('[CHECK] the film was changed after its picture was drawn: run "video" again if the change is visible');
  const cues = fs.statSync(path.join(dir, 'sound', 'cues.json'), { throwIfNoEntry: false });
  if (cues?.mtimeMs > fs.statSync(sound).mtimeMs) console.log('[CHECK] sound/cues.json is newer than the mix: run "mix" again');

  const page = path.join(out, `${name}-sheet.jpg`), step = Math.max(Math.round(plan.fps / 4), Math.ceil(plan.frames / 40)), count = Math.ceil(plan.frames / step);
  const small = 'scale=384:-2:in_color_matrix=bt709:out_color_matrix=bt601:out_range=pc,format=yuvj420p';
  const tiles = `select='not(mod(n,${step}))',${small},tile=5x${Math.ceil(count / 5)}:padding=4:margin=4:color=0x3a3a3a`;
  await must(ff.ffmpeg, [...FF, '-threads', '2', '-i', file, '-vf', tiles, '-fps_mode', 'vfr', '-frames:v', '1', '-q:v', '3', page], 'The contact sheet');
  console.log(`Look at ${rel(page)}: ${count} pictures of the finished file, one every ${step} frames (${(step / plan.fps).toFixed(2)} s), from left to right.`);
  const wrong = rows.filter(r => !r[2]).map(r => r[0]);
  if (wrong.length) {
    const cure = wrong.some(w => ['picture', 'frames', 'length'].includes(w)) ? 'run "video" again, then "finish"'
      : 'correct the levels in sound/cues.json, run "mix" and "finish" again';
    console.log(`Not finished yet (${wrong.join(', ')}): ${cure}.`);
  }
  return wrong.length ? 2 : 0;
}
// width and height the finished film must have: from the note that "video" left, otherwise from shots.json
function shapeOf(dir, made) {
  let raw = {}; try { raw = JSON.parse(fs.readFileSync(path.join(dir, 'shots.json'), 'utf8')); } catch { /* checked before */ }
  if (raw.width && raw.height) return [raw.width, raw.height].map(x => Math.floor(Math.round(x * (made.s || 1)) / 2) * 2);
  return made.width ? [made.width, made.height] : null;
}
async function loudness(ff, file) {
  const args = ['-hide_banner', '-nostdin', '-nostats', '-threads', '2', '-i', file, '-vn', '-af', 'ebur128=peak=true', '-f', 'null', '-'];
  const { err } = await must(ff.ffmpeg, args, 'Measuring the loudness'), text = err.slice(err.lastIndexOf('Summary:'));
  const read = word => { const found = text.match(new RegExp(word + ':\\s+(-?[\\d.]+|-inf)'))?.[1]; return found === '-inf' ? -Infinity : Number(found); };
  return { lufs: read('I'), peak: read('Peak') };
}

// ---------- serve ----------
async function serve([project], opt) {
  const dir = openProject(project, 'serve');
  readShots(dir);
  const { address } = await serveFiles([['/__look', path.join(SKILL, 'scripts', 'viewer.html')], ...projectMounts(dir)], whole(opt, 'port', 0, 0, 65535));
  console.log(`Open in your browser: ${address}__look\nThe page alone:       ${address}index.html\nCtrl+C ends it.`);
  await new Promise(() => { });
}

// ---------- start ----------
const interrupted = new Promise((_, fail) => {
  for (const [signal, code] of [['SIGINT', 130], ['SIGTERM', 143], ['SIGHUP', 129], ...(WIN ? [['SIGBREAK', 130]] : [])]) {
    process.on(signal, () => { if (run.interrupted) return; run.interrupted = code; fail(new Stop('Stopped by the user.')); });
  }
});
interrupted.catch(() => { });
let code = 1;
try {
  const line = readLine(process.argv.slice(2));
  code = line ? await Promise.race([line.action(line.words, line.opt), interrupted]) ?? 0 : 0;
} catch (e) {
  if (!run.interrupted) await sleep(250); // Ctrl+C also reaches ffmpeg, whose end may be seen first
  if (run.interrupted) {
    code = run.interrupted;
    console.error('Stopped. The browser is closed, the lock is released; finished parts of a video stay and are used next time.');
  }
  else if (e instanceof Stop) console.error('ERROR: ' + e.message);
  else console.error(`ERROR: Something unexpected happened: run "film.mjs doctor", and if it finds nothing, report this text.\n${e?.stack || e}`);
}
await closeAll();
process.exit(code);
