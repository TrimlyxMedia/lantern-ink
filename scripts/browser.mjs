// browser.mjs - a small file server and one headless Chrome with its own temporary profile. MIT licence.
// Chrome is steered through a pipe, not through a network port: nobody else can reach it, and it ends by itself when this script dies.
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { SKILL, WIN, MAC, Stop, stop, sleep, atEnd, alive, need, readSettings, run } from './common.mjs';

const TYPES = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml',
  '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.mp4': 'video/mp4',
  '.ttf': 'font/ttf', '.otf': 'font/otf', '.woff2': 'font/woff2', '.wasm': 'application/wasm',
};

// mounts: [[address prefix, folder or file], ...]; the first one that has the file answers. Files that were asked for and not found are collected in server.missing.
export async function serveFiles(mounts, port = 0) {
  const missing = [];
  const find = address => {
    for (const [prefix, base] of mounts) {
      if (!address.startsWith(prefix)) continue;
      const root = path.resolve(base), file = path.resolve(root, './' + address.slice(prefix.length));
      if (file !== root && !file.startsWith(root + path.sep)) continue;
      try { if (fs.statSync(file).isFile()) return file; } catch { /* next one */ }
    }
    return null;
  };
  const server = http.createServer((request, response) => {
    let address;
    try { address = decodeURIComponent(new URL(request.url, 'http://x').pathname); } catch { response.writeHead(400); return response.end(); }
    if (address.endsWith('/')) address += 'index.html';
    const file = find(address);
    if (!file) { if (address !== '/favicon.ico') missing.push(address.slice(1)); response.writeHead(404); return response.end('not found'); }
    const type = TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream';
    response.writeHead(200, { 'content-type': type, 'cache-control': 'no-store', 'content-length': fs.statSync(file).size });
    if (request.method === 'HEAD') return response.end();
    fs.createReadStream(file).on('error', () => response.destroy()).pipe(response);
  });
  await new Promise((done, fail) => {
    server.on('error', e => fail(e.code === 'EADDRINUSE' ? new Stop(`Port ${port} is in use: give another one with --port.`) : e));
    server.listen(port, '127.0.0.1', done);
  });
  const close = () => { server.closeAllConnections?.(); server.close(); };
  atEnd(close);
  return { missing, address: `http://127.0.0.1:${server.address().port}/` };
}

// PROJECT/out/.tmp/run-<process>: browser profile and caches of this run. Folders of runs that no longer exist are swept away.
function temporaryFolder(parent) {
  fs.mkdirSync(parent, { recursive: true });
  const wipe = dir => { try { fs.rmSync(dir, { recursive: true, force: true }); return true; } catch { return false; } };
  for (const name of fs.readdirSync(parent)) { const pid = +name.match(/^run-(\d+)$/)?.[1]; if (pid && !alive(pid)) wipe(path.join(parent, name)); }
  const dir = path.join(parent, 'run-' + process.pid), own = path.basename(parent) === '.tmp';
  const parentToo = () => { if (own) try { fs.rmdirSync(parent); } catch { /* another run uses it */ } };
  fs.mkdirSync(dir, { recursive: true });
  atEnd(async () => { for (let i = 0; i < 40 && !wipe(dir); i++) await sleep(250); parentToo(); }, () => { wipe(dir); parentToo(); });
  return dir;
}

function flags(profile, angle) {
  const list = ['--headless=new', '--remote-debugging-pipe', '--user-data-dir=' + profile, '--enable-gpu', '--ignore-gpu-blocklist', '--enable-unsafe-swiftshader',
    '--no-first-run', '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-component-update', '--disable-background-networking',
    '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--disk-cache-size=1',
    '--mute-audio', '--hide-scrollbars', '--force-device-scale-factor=1', '--force-color-profile=srgb', '--window-size=1920,1080'];
  const use = angle || (WIN ? 'd3d11' : MAC ? 'metal' : 'vulkan');
  if (use !== 'default') list.push('--use-angle=' + use);
  if (use === 'vulkan') list.push('--enable-features=Vulkan', '--disable-vulkan-surface');
  if (MAC) list.push('--use-mock-keychain');
  if (process.platform === 'linux') {
    list.push('--disable-dev-shm-usage', '--password-store=basic');
    if (process.getuid?.() === 0) list.push('--no-sandbox'); // Chrome refuses to start as root in a container without it; the page is our own local file
  }
  return [...list, 'about:blank'];
}

// The numbers of all processes that carry this folder in their command line. The folder belongs to one run, so they are our own browser and nothing else.
function processesWith(folder) {
  const list = '[Console]::OutputEncoding = [Text.Encoding]::UTF8; Get-CimInstance Win32_Process | Where-Object { $_.CommandLine -and '
    + '$_.CommandLine.Contains($env:LANTERN_INK_FOLDER) } | ForEach-Object { $_.ProcessId }'; // the folder is not in this command line itself
  const [command, args] = WIN ? ['powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', list]] : ['ps', ['-A', '-ww', '-o', 'pid=', '-o', 'args=']];
  const options = { timeout: 15000, windowsHide: true, maxBuffer: 1e8, env: { ...process.env, LANTERN_INK_FOLDER: folder } };
  return new Promise(done => execFile(command, args, options, (error, text) => {
    const lines = String(text || '').split('\n').filter(line => WIN || line.includes(folder));
    done(lines.map(line => parseInt(line, 10)).filter(id => id > 0 && id !== process.pid));
  }));
}

// Starts Chrome and gives a page: { load(query), evaluate(code), frame(t), film, notes(), missing, close() }.
export async function openPage({ mounts, parent, timeout = 300 }) {
  const chrome = need.chrome(), server = await serveFiles(mounts), dir = temporaryFolder(parent || path.join(os.tmpdir(), 'lantern-ink'));
  if (run.ending) await new Promise(() => { });
  const env = WIN ? { ...process.env, TEMP: dir, TMP: dir } : process.env; // elsewhere a long temporary path would break Chrome's socket name
  const profile = path.join(dir, 'profile');
  const child = spawn(chrome, flags(profile, readSettings().angle), { stdio: ['ignore', 'ignore', 'pipe', 'pipe', 'pipe'], env, windowsHide: true });
  let ended = false, reason = null, said = '';
  const gone = new Promise(done => { child.once('exit', () => done()); child.once('error', () => done()); });
  const waiting = new Map(), notes = [];
  const again = text => Object.assign(new Stop(text), { again: true }); // worth a second try with a new browser
  const fail = why => { reason ||= why; for (const w of waiting.values()) w.fail(again(reason)); waiting.clear(); };
  child.on('error', e => fail(`The browser did not start (${e.message}): name another one with "film.mjs doctor --chrome PATH".`));
  child.on('exit', code => {
    ended = true;
    fail(`The browser closed by itself (code ${code}): run the command again; if it happens again, run "film.mjs doctor".${said ? '\n' + said.trim().slice(-600) : ''}`);
  });
  child.stderr.on('data', d => {
    said = (said + d).slice(-4000);
    if (/DevTools remote debugging/.test(said)) {
      fail(`The browser does not let itself be steered, name another one with "film.mjs doctor --chrome PATH": ${said.trim().slice(-300)}`);
    }
  });
  const [toChrome, fromChrome] = [child.stdio[3], child.stdio[4]];
  toChrome.on('error', () => { }); fromChrome.on('error', () => { });

  const killNow = () => {
    if (ended || !child.pid) return;
    if (WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore', windowsHide: true }); else child.kill('SIGKILL');
  };
  // The main process ends first, its helpers follow by themselves a moment later, on a busy computer some seconds later. All of them are waited for.
  const close = async () => {
    let helpers = [];
    if (!ended) {
      const info = await Promise.race([send('SystemInfo.getProcessInfo', {}, 3).catch(() => null), sleep(3000)]);
      helpers = (info?.processInfo || []).map(p => p.id).filter(id => id !== child.pid);
      reason ||= 'The browser was closed.';
      post('Browser.close'); await Promise.race([gone, sleep(6000)]);
      if (!ended) { killNow(); await Promise.race([gone, sleep(6000)]); }
    }
    for (let i = 0; i < 50 && helpers.some(alive); i++) await sleep(100);
    for (const start = Date.now(); ; await sleep(300)) {
      const left = await processesWith(profile);
      if (!left.length) break;
      if (Date.now() - start < 15000) continue;
      for (const id of left) try { process.kill(id, 'SIGKILL'); } catch { /* just gone */ }
      break;
    }
  };
  const forget = atEnd(close, killNow);

  // messages: JSON texts that end with a zero byte
  let number = 0, session, parts = [];
  const post = (method, params = {}) => {
    const id = ++number, forPage = session && !/^(Browser|Target|SystemInfo)\./.test(method);
    if (!ended) toChrome.write(JSON.stringify({ id, method, params, ...(forPage ? { sessionId: session } : {}) }) + '\0');
    return id;
  };
  const LATE = 'The browser did not answer: close other heavy programs and run the command again.';
  const send = (method, params, seconds = 60, late = LATE) => new Promise((done, bad) => {
    if (reason) return bad(again(reason));
    const id = post(method, params), clock = setTimeout(() => { waiting.delete(id); bad(new Stop(late)); }, seconds * 1000);
    waiting.set(id, { done: r => { clearTimeout(clock); done(r); }, fail: e => { clearTimeout(clock); bad(e); } });
  });
  const note = text => { text = String(text).trim(); if (text && !notes.includes(text) && notes.length < 40) notes.push(text); };
  const receive = m => {
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); if (w) m.error ? w.fail(new Error(m.error.message)) : w.done(m.result); return; }
    const p = m.params;
    if (m.method === 'Runtime.exceptionThrown') { failedAt ||= Date.now(); note(p.exceptionDetails.exception?.description || p.exceptionDetails.text); }
    if (m.method === 'Runtime.consoleAPICalled' && p.type === 'error') note(p.args.map(a => a.value ?? a.description ?? '').join(' '));
    if (m.method === 'Inspector.targetCrashed') fail('The page crashed, probably because the graphics memory was full: close other heavy programs and run the command again.');
  };
  fromChrome.on('data', data => {
    for (let from = 0; from < data.length;) {
      const zero = data.indexOf(0, from);
      if (zero < 0) { parts.push(data.subarray(from)); break; }
      parts.push(data.subarray(from, zero)); const text = Buffer.concat(parts).toString('utf8'); parts = []; from = zero + 1;
      receive(JSON.parse(text));
    }
  });

  let failedAt = 0;
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' }, 90,
    'The browser did not start within 90 s: close other heavy programs, or name another browser with "film.mjs doctor --chrome PATH".');
  session = (await send('Target.attachToTarget', { targetId, flatten: true })).sessionId;
  await send('Runtime.enable'); await send('Page.enable'); await send('Inspector.enable');
  await send('Page.addScriptToEvaluateOnNewDocument', { source: `addEventListener('webglcontextlost', () => { window.__contextLost = true; }, true);` });

  const page = {
    film: null, missing: server.missing, notes: () => [...notes], address: server.address,
    // Runs code inside the page and gives its (JSON-ready) result; a promise is awaited.
    async evaluate(expression, seconds = timeout) {
      const { result, exceptionDetails: bad } = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true }, seconds,
        `The page did not answer for ${seconds} s: look for an endless loop in film.js, or give more time with --timeout SECONDS.`);
      if (bad) stop(`film.js stopped with an error, correct it: ${String(bad.exception?.description || bad.text).slice(0, 900)}`);
      return result.value;
    },
    // Opens index.html with a query and waits for window.READY; then window.FILM is in page.film.
    async load(query) {
      failedAt = 0; notes.length = 0; server.missing.length = 0;
      const start = Date.now(), expression = 'window.READY ? JSON.stringify({ ready: window.READY, film: window.FILM || null }) : null';
      const tail = () => [...new Set(server.missing)].map(f => 'file not found: ' + f).concat(notes).slice(0, 6).map(t => '\n  ' + t.slice(0, 500)).join('');
      await send('Page.navigate', { url: `${server.address}index.html?${query}` });
      for (let ready = null; !ready;) {
        await sleep(100);
        const r = await send('Runtime.evaluate', { expression, returnByValue: true }, timeout).catch(e => { if (reason) throw e; return null; });
        ready = r?.result?.value ? JSON.parse(r.result.value) : null;
        if (ready) {
          if (ready.ready.ok !== true) stop(`The page reports an error, correct it: ${ready.ready.error || 'READY.ok is false without a text'}${tail()}`);
          page.film = ready.film; break;
        }
        if (!failedAt && server.missing.some(f => /\.(m?js|json|glb)$/.test(f))) failedAt = Date.now();
        if (failedAt && Date.now() - failedAt > 8000) stop(`The page did not get ready, correct this in the project:${tail()}`);
        if (Date.now() - start > timeout * 1000) {
          stop(`The page was not ready after ${timeout} s: give more time with --timeout SECONDS, or look for window.READY in film.js.${tail()}`);
        }
      }
      const f = page.film, whole = Number.isInteger;
      if (!f || !whole(f.frames) || !f.fps || !Array.isArray(f.shots)) {
        stop('window.FILM needs title, fps, frames, width, height and shots: set it in film.js before window.READY.');
      }
      if (await page.evaluate(`typeof window.renderAt !== 'function' || typeof window.frameData !== 'function'`)) {
        stop('window.renderAt(t) and window.frameData() are missing: set them in film.js before window.READY.');
      }
      await page.evaluate(fs.readFileSync(path.join(SKILL, 'scripts', 'page.js'), 'utf8'));
      return page.film;
    },
    // Draws one moment (seconds) and gives the PNG file.
    async frame(t) {
      const text = await page.evaluate(`window.renderAt(${t}).then(() => window.__contextLost ? 'lost' : window.frameData())`);
      if (text === 'lost') throw again('The graphics card dropped the picture (context lost): close other heavy programs and run the command again.');
      if (typeof text !== 'string' || !text.startsWith('data:image/png;base64,')) stop('window.frameData() must give a PNG data URL: correct it in film.js.');
      return Buffer.from(text.slice(22), 'base64');
    },
    async close() { forget(); await close(); },
  };
  return page;
}

export const projectMounts = dir => [['/', dir]];
// The starter as "new" would copy it, without copying: engine, character and sounds come from the folders of the skill.
export const starterMounts = () => [
  ['/', path.join(SKILL, 'starter')], ['/engine/', path.join(SKILL, 'engine')],
  ['/assets/', path.join(SKILL, 'assets', 'character')], ['/sfx/', path.join(SKILL, 'assets', 'sfx')],
];
