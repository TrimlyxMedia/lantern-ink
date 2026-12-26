// common.mjs - messages, settings, programs, the render lock and the project folder. MIT licence.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SKILL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const WIN = process.platform === 'win32';
export const MAC = process.platform === 'darwin';
export const sleep = ms => new Promise(done => setTimeout(done, ms));
export const rel = file => { const r = path.relative(process.cwd(), file); return r && !r.startsWith('..') && !path.isAbsolute(r) ? r : file; };

// ---------- messages ----------
// A Stop is a mistake the user can correct: it is printed as one line that says what to do, without a stack trace.
export class Stop extends Error {}
export const stop = text => { throw new Stop(text); };

// ---------- end of the run ----------
// Everything that must be undone (browser, ffmpeg, temporary folder, lock) is registered here.
// closeAll() runs it in the normal case, after an error and after Ctrl+C; the 'exit' handler is the last safety net and may only work synchronously.
const undo = new Set();
export const run = { ending: false, interrupted: null };
export function atEnd(later, now = later) { const item = { later, now }; undo.add(item); return () => undo.delete(item); }
export async function closeAll() {
  run.ending = true;
  for (const item of [...undo].reverse()) { undo.delete(item); try { await item.later(); } catch { /* the next item must still run */ } }
}
process.on('exit', () => { for (const item of [...undo].reverse()) { undo.delete(item); try { item.now(); } catch { /* same */ } } });

// ---------- settings of this computer, written by "doctor --ffmpeg PATH ..." ----------
// LANTERN_INK_SETTINGS names another file, for places where the home folder cannot be written.
export const SETTINGS = path.resolve(process.env.LANTERN_INK_SETTINGS || path.join(os.homedir(), '.lantern-ink.json'));
export function readSettings() { try { return JSON.parse(fs.readFileSync(SETTINGS, 'utf8')); } catch { return {}; } }
export function saveSettings(more) {
  try { fs.writeFileSync(SETTINGS, JSON.stringify({ ...readSettings(), ...more }, null, 2) + '\n'); }
  catch (e) { stop(`${SETTINGS} cannot be written (${e.code}): set LANTERN_INK_SETTINGS to a file in a folder that can be written.`); }
}

// ---------- programs ----------
const isFile = file => { try { return fs.statSync(file).isFile(); } catch { return false; } };
function onPath(name) {
  const ends = WIN ? ['.exe', '.cmd', ''] : [''];
  for (const dir of (process.env.PATH || process.env.Path || '').split(path.delimiter)) {
    if (dir) for (const end of ends) { const file = path.join(dir, name + end); if (isFile(file)) return file; }
  }
  return null;
}
function answer(command, args) {
  const r = spawnSync(command, args, { encoding: 'utf8', windowsHide: true, timeout: 60000 });
  return r.error || r.status !== 0 ? null : (r.stdout || '') + (r.stderr || '');
}
const firstFile = list => list.find(file => file && isFile(file)) || null;

export function findChrome() {
  const saved = readSettings().chrome;
  if (saved && isFile(saved)) return saved;
  const env = process.env;
  if (WIN) {
    const roots = [env.PROGRAMFILES, env['PROGRAMFILES(X86)'], env.LOCALAPPDATA].filter(Boolean);
    const names = ['Google/Chrome/Application/chrome.exe', 'Microsoft/Edge/Application/msedge.exe', 'Chromium/Application/chrome.exe'];
    return firstFile(names.flatMap(name => roots.map(root => path.join(root, name))));
  }
  if (MAC) {
    const names = ['Google Chrome', 'Microsoft Edge', 'Chromium'];
    return firstFile(names.flatMap(name => ['', os.homedir()].map(root => `${root}/Applications/${name}.app/Contents/MacOS/${name}`)));
  }
  for (const name of ['google-chrome', 'google-chrome-stable', 'chromium', 'chromium-browser', 'microsoft-edge', 'microsoft-edge-stable']) {
    const file = onPath(name); if (file) return file;
  }
  return null;
}

// Gives { ffmpeg, ffprobe, version }; ffprobe is null when it is missing.
export function findFfmpeg() {
  const saved = readSettings(), end = WIN ? '.exe' : '', env = process.env;
  const places = WIN
    ? [env.LOCALAPPDATA && env.LOCALAPPDATA + '/Microsoft/WinGet/Links', os.homedir() + '/scoop/shims', env.ProgramData && env.ProgramData + '/chocolatey/bin',
      env.SystemDrive && env.SystemDrive + '/ffmpeg/bin']
    : ['/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/snap/bin'];
  for (const file of [saved.ffmpeg, onPath('ffmpeg'), ...places.filter(Boolean).map(dir => path.join(dir, 'ffmpeg' + end))]) {
    if (!file || !isFile(file)) continue;
    const text = answer(file, ['-hide_banner', '-version']); if (!text) continue;
    const ffprobe = [saved.ffprobe, path.join(path.dirname(file), 'ffprobe' + end), onPath('ffprobe')].find(p => p && isFile(p)) || null;
    return { ffmpeg: path.resolve(file), ffprobe, version: text.match(/version (\S+)/)?.[1] || 'unknown version' };
  }
  return null;
}

// Gives { command, args, version } for a Python 3 that has numpy, or { bare } when only numpy is missing.
export function findPython() {
  const saved = readSettings().python, test = 'import sys,numpy;print(sys.version.split()[0],numpy.__version__)';
  const list = [saved && isFile(saved) ? [saved] : null, [onPath('python3')], [onPath('python')], WIN ? [onPath('py'), '-3'] : null].filter(c => c && c[0]);
  let bare = null;
  for (const [command, ...first] of list) {
    for (const isolated of [['-I'], []]) { // -I keeps foreign modules out; without it a numpy installed for one user is found too
      const text = answer(command, [...first, ...isolated, '-c', test]);
      if (text && /^3\./.test(text.trim())) {
        const [python, numpy] = text.trim().split(/\s+/);
        return { command, args: [...first, ...isolated, '-X', 'utf8'], version: `Python ${python}, numpy ${numpy}` };
      }
    }
    if (!bare && /^Python 3/.test(answer(command, [...first, '--version']) || '')) bare = [command, ...first].join(' ');
  }
  return { bare };
}

const DOCTOR = 'run "film.mjs doctor", it says how to install or name it';
export const need = {
  chrome: () => findChrome() || stop(`No Chrome, Edge or Chromium was found: ${DOCTOR}.`),
  ffmpeg: () => {
    const f = findFfmpeg();
    if (!f) stop(`ffmpeg was not found: ${DOCTOR}.`);
    if (!f.ffprobe) stop(`ffprobe was not found beside ffmpeg: ${DOCTOR}.`);
    return f;
  },
  python: () => { const p = findPython(); return p.command ? p : stop(`Python 3 with numpy was not found: ${DOCTOR}.`); },
};

// Runs a program to its end. With { pipe: true } it gives the running process back, together with a promise for its end.
export function program(command, args, { pipe = false, quiet = true } = {}) {
  const child = spawn(command, args, { stdio: [pipe ? 'pipe' : 'ignore', quiet ? 'pipe' : 'inherit', 'pipe'], windowsHide: true });
  let out = '', err = '';
  child.stdout?.on('data', d => { out += d; });
  child.stderr.on('data', d => { err = (err + d).slice(-200000); });
  child.stdin?.on('error', () => { /* the end of the program is reported below */ });
  const kill = () => { if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL'); };
  const forget = atEnd(async () => { kill(); await Promise.race([end.catch(() => { }), sleep(3000)]); }, kill);
  const end = new Promise((done, fail) => {
    child.on('error', e => { forget(); fail(new Stop(`${path.basename(command)} did not start (${e.message}): ${DOCTOR}.`)); });
    child.on('close', code => { forget(); done({ code, out, err }); });
  });
  return pipe ? { child, end } : end;
}
export async function must(command, args, what) {
  const r = await program(command, args);
  if (r.code !== 0) stop(`${what} failed. Read this message of ${path.basename(command)} and correct its cause:\n${(r.err || r.out).trim().slice(-900)}`);
  return r;
}

// Gives a finished file its name. On Windows a file that is open in a player or a virus scanner cannot be replaced: try for 20 s, then say so.
export async function putInPlace(from, to) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(from, to); }
    catch (e) {
      if (!['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e;
      if (i >= 40) stop(`${to} is open in another program: close it there and run the command again.`);
      await sleep(500);
    }
  }
}

// ---------- one render at a time ----------
export const lockPath = () => path.resolve(process.env.LANTERN_INK_LOCK || path.join(os.tmpdir(), 'lantern-ink.lock'));
export function alive(pid) { try { process.kill(pid, 0); return true; } catch (e) { return e.code !== 'ESRCH'; } }
const readLock = file => { try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch (e) { return e.code === 'ENOENT' ? null : {}; } };

// A lock left behind by a lantern-ink run that no longer exists is moved away. Only one of several waiting runs can win the rename.
function clearDead(file, dead) {
  const aside = `${file}.${process.pid}`;
  try { fs.renameSync(file, aside); } catch { return; }
  const moved = readLock(aside);
  if (moved && (moved.pid !== dead.pid || moved.since !== dead.since)) { try { fs.linkSync(aside, file); } catch { /* somebody else holds a new one */ } }
  try { fs.unlinkSync(aside); } catch { /* gone */ }
}

export async function takeLock(command, project, waitMinutes = 60) {
  const file = lockPath(), start = Date.now();
  const mine = { tool: 'lantern-ink', project: path.basename(project), command, pid: process.pid, since: new Date().toISOString() };
  if (!fs.existsSync(path.dirname(file))) stop(`The folder of the lock file does not exist: create ${path.dirname(file)} or correct LANTERN_INK_LOCK.`);
  const release = () => { const l = readLock(file); if (l?.pid === process.pid && l.tool === 'lantern-ink') fs.unlinkSync(file); };
  for (let told = -Infinity; !run.ending;) {
    try { fs.writeFileSync(file, JSON.stringify(mine), { flag: 'wx' }); atEnd(release); return; }
    catch (e) {
      if (!['EEXIST', 'EPERM', 'EBUSY'].includes(e.code)) stop(`The lock file ${file} cannot be written (${e.code}): correct the rights of its folder.`);
    }
    const held = readLock(file);
    if (!held) continue;
    // Another program may share this file (LANTERN_INK_LOCK). Its lock is never removed, whatever state it is in.
    if (held.tool === 'lantern-ink' && held.pid && !alive(held.pid)) {
      console.log(`The lock of process ${held.pid} is left over, it is taken over.`);
      clearDead(file, held); continue;
    }
    if (Date.now() - start > waitMinutes * 60000) {
      stop(`Another render has held the lock for ${waitMinutes} minutes: wait for it, or delete ${file} if nothing renders any more.`);
    }
    if (Date.now() - told > 300000) {
      told = Date.now();
      const who = held.project ? `"${held.project}"${held.pid ? ` (process ${held.pid}${alive(held.pid) ? '' : ', no longer running'})` : ''}` : 'another program';
      console.log(`Waiting: ${who} renders on this computer. Lock file: ${file}`);
    }
    await sleep(100); // short: another program may take the lock again at once
  }
  await new Promise(() => { }); // the run is being ended
}

// ---------- the project ----------
export function openProject(arg, command) {
  if (!arg) stop(`Name the project folder: film.mjs ${command} PROJECT.`);
  const dir = path.resolve(arg);
  if (!fs.existsSync(dir)) stop(`The folder ${dir} does not exist: check the path, or make a project with "film.mjs new PROJECT".`);
  if (!isFile(path.join(dir, 'index.html'))) stop(`${dir} has no index.html, so it is no film project: name another folder, or make one with "film.mjs new PROJECT".`);
  fs.mkdirSync(path.join(dir, 'out'), { recursive: true });
  return dir;
}

// Reads shots.json: { title, fps, frames, shots: [{ name, from, to }], flashes: Set of frames at which the light may jump }.
export function readShots(dir) {
  const file = path.join(dir, 'shots.json');
  let raw;
  try { raw = JSON.parse(fs.readFileSync(file, 'utf8')); }
  catch (e) { stop(e.code === 'ENOENT' ? `shots.json is missing in ${dir}: copy it from the starter.` : `shots.json is not valid JSON (${e.message}): correct it.`); }
  const shots = (Array.isArray(raw) ? raw : raw.shots) || [], fps = raw.fps || 24;
  if (!shots.length || shots.some(s => !Number.isInteger(s.from) || !Number.isInteger(s.to))) {
    stop('shots.json needs "shots" with whole frame numbers "from" and "to": correct it.');
  }
  const frames = raw.frames || Math.max(...shots.map(s => s.to)) + 1;
  return { title: raw.title || path.basename(dir), fps, frames, shots, flashes: flashFrames(raw) };
}

// The light may jump at a flash. shots.json names it at the top or inside a shot:
//   "flashes": [60, [100, 104], { "from": 200, "to": 206 }]      or      "flash": 60      or      "flash": [100, 104]
// A single number stands for the bolt and the 12 frames in which it dies away, a pair for all frames from..to. "lightning" is understood too.
function flashFrames(raw) {
  const set = new Set(), num = Number.isInteger, add = (a, b) => { for (let f = a; f <= b; f++) set.add(f); };
  const one = v => {
    if (num(v)) add(v, v + 12);
    else if (Array.isArray(v) && num(v[0]) && num(v[1])) add(v[0], v[1]);
    else if (v && typeof v === 'object') { const a = v.from ?? v.frame ?? v.at; if (num(a)) add(a, v.to ?? a + (v.frames ?? 12)); }
  };
  const walk = (o, inside) => {
    for (const [key, v] of Object.entries(o)) {
      if (/^(flash|lightning)$/i.test(key)) one(v);
      else if (/^(flashes|lightnings)$/i.test(key)) (Array.isArray(v) ? v : [v]).forEach(one);
      else if (!inside && Array.isArray(v) && key === 'shots') v.forEach(s => walk(s, true));
    }
  };
  walk(Array.isArray(raw) ? { shots: raw } : raw, false);
  return set;
}

// The state of everything that decides about the picture. Sound, results and notes do not count.
export function filmHash(dir) {
  const hash = crypto.createHash('sha1'), skip = new Set(['out', 'sound', 'sfx', 'node_modules', '.git']);
  const walk = (folder, top) => {
    for (const e of fs.readdirSync(folder, { withFileTypes: true }).sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const file = path.join(folder, e.name);
      if ((top && skip.has(e.name)) || e.name.startsWith('.') || /\.(md|txt)$/i.test(e.name)) continue;
      if (e.isDirectory()) walk(file, false);
      else if (e.isFile()) hash.update(path.relative(dir, file).replaceAll('\\', '/') + '\n').update(fs.readFileSync(file));
    }
  };
  walk(dir, true);
  return hash.digest('hex').slice(0, 16);
}

export function freeSpace(dir) { try { const s = fs.statfsSync(dir); return s.bavail * s.bsize / 1e9; } catch { return null; } }
export function needSpace(dir, gigabytes) {
  const free = freeSpace(dir);
  if (free !== null && free < gigabytes) stop(`Only ${free.toFixed(1)} GB are free on the disk of ${dir}: make room for at least ${gigabytes} GB.`);
}
