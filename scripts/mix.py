"""mix.py PROJECT --ffmpeg PATH [--lufs -16] [--peak -1.5] [--music FILE]      called by "film.mjs mix"; needs numpy and ffmpeg. MIT licence.

Reads PROJECT/shots.json (length) and PROJECT/sound/cues.json, writes PROJECT/out/mix.wav (48 kHz, stereo) and prints the level of every cue.
cues.json is a list of cues, or { "cues": [...], "music": "sound/tension.ogg" } or { ..., "music": { "file": ..., "gain_db": -10 } }. A cue:
  name, file      file name in sfx/ or sound/, the ending may be left out
  frame           the sound is heard from this frame on (silence at the start of the recording is cut off)
  gain_db         0 = as loud as a strong effect, whatever the level of the recording is; steps about -8, rain and wind about -20
  pan             -1 left, 0 middle, 1 right
  fade_in, fade_out   seconds
  to              last frame of the sound; loop: true repeats the recording until then (or until the end of the film)
  start, rate     seconds to skip in the recording; speed, 0.9 = slower and deeper
  again           true allows a recording that was used before
  bed             true or false, if the script takes a steady background for an effect or the other way round (no "above bed" for beds)
"""
import argparse, json, os, re, subprocess, sys, time
import numpy as np

SR = 48000
REF = -16.0          # dB, loudest 50 ms of a cue with gain_db 0, before the whole mix gets its loudness
MUSIC_GAIN = -10.0   # dB, music without its own gain_db
HEARD = 3.0          # dB a cue must stand above the bed in its own band
MAX_LIMIT = 9.0      # dB, more than this the limiter may not press a peak down

ap = argparse.ArgumentParser()
ap.add_argument('project'); ap.add_argument('--ffmpeg', default='ffmpeg'); ap.add_argument('--music')
ap.add_argument('--lufs', type=float, default=-16.0); ap.add_argument('--peak', type=float, default=-1.5)
A = ap.parse_args()
sys.stdout.reconfigure(encoding='utf-8'); sys.stderr.reconfigure(encoding='utf-8')
amp = lambda db: 10 ** (db / 20)
dB = lambda x: 20 * np.log10(max(float(x), 1e-9))
power_dB = lambda x: 10 * np.log10(max(float(x), 1e-18))


def stop(text): sys.exit('ERROR: ' + text)


def read(name):
    path = os.path.join(A.project, *name.split('/'))
    try:
        with open(path, encoding='utf-8-sig') as f: return json.load(f)
    except FileNotFoundError: stop(f'{path} is missing: copy it from the starter or write it.')
    except ValueError as e: stop(f'{path} is not valid JSON ({e}): correct it.')


def ffmpeg(args, data=None):
    try: r = subprocess.run([A.ffmpeg, '-hide_banner'] + ([] if data is not None else ['-nostdin']) + args, input=data, capture_output=True)
    except OSError as e: stop(f'ffmpeg did not start ({e}): run "film.mjs doctor".')
    if r.returncode: stop('ffmpeg failed, read its message and correct the cause: ' + r.stderr.decode('utf-8', 'replace').strip()[-500:])
    return r


def load(path):
    r = ffmpeg(['-v', 'error', '-threads', '2', '-i', path, '-vn', '-ar', str(SR), '-ac', '2', '-f', 'f32le', '-'])
    y = np.frombuffer(r.stdout, '<f4').reshape(-1, 2).astype(float)
    if not len(y) or np.abs(y).max() < 1e-5: stop(f'{path} holds no sound: take another recording.')
    return y


RAW = ['-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-']
def measure(y):
    """integrated loudness (LUFS) and true peak (dBTP) by the EBU R128 meter of ffmpeg"""
    s = ffmpeg(['-nostats'] + RAW + ['-af', 'ebur128=peak=true', '-f', 'null', '-'], y.astype('<f4').tobytes()).stderr.decode('utf-8', 'replace')
    s = s[s.rfind('Summary:'):]; g = lambda k: float(re.search(k + r':\s+(-?[\d.]+|-inf)', s).group(1))
    return max(g('I'), -70.0), g('Peak')


def levels(y, seconds=.05):
    """RMS of neighbouring windows, both channels together"""
    n = int(seconds * SR); p = (y ** 2).mean(1)
    if len(p) <= n: return np.array([np.sqrt(p.sum() / n)])
    c = np.cumsum(np.pad(p, (1, 0))); return np.sqrt(np.maximum((c[n:] - c[:-n]) / n, 0))[::n // 4]


def speed(y, rate):
    x = np.arange(0, len(y) - 1, rate); i = np.arange(len(y)); return np.stack([np.interp(x, i, y[:, k]) for k in (0, 1)], 1)


def fade(y, start, end):
    y = y.copy(); a, b = (min(len(y), int(s * SR)) for s in (start, end))
    if a: y[:a] *= np.sin(np.linspace(0, np.pi / 2, a))[:, None]
    if b: y[-b:] *= np.cos(np.linspace(0, np.pi / 2, b))[:, None]
    return y


def repeat(y, n):
    """the recording again and again, every joint a soft crossing, until n samples are full"""
    f = min(SR // 2, len(y) // 3); one = fade(y, f / SR, f / SR); out = np.zeros((n + len(y), 2)); k = 0
    out[:len(y)] += np.concatenate([y[:f], one[f:]])
    while (k := k + len(y) - f) < n: out[k:k + len(y)] += one[:len(out) - k]
    return out[:n]


# ---------- the lists ----------
shots = read('shots.json'); film = shots if isinstance(shots, dict) else {'shots': shots}
FPS = film.get('fps', 24); FRAMES = film.get('frames') or max(s['to'] for s in film['shots']) + 1; N = int(round(FRAMES / FPS * SR))
raw = read('sound/cues.json'); cues = raw if isinstance(raw, list) else raw.get('cues', []); music = None if isinstance(raw, list) else raw.get('music')
if A.music: music = {**(music if isinstance(music, dict) else {}), 'file': A.music}
if isinstance(music, str): music = {'file': music}
if not music:
    for end in ('wav', 'flac', 'ogg', 'mp3', 'm4a'):
        if os.path.isfile(os.path.join(A.project, 'sound', 'music.' + end)): music = {'file': 'sound/music.' + end}; break


def find(name):
    for folder in ('sfx', 'sound', ''):
        for end in ('', '.ogg', '.wav', '.flac', '.mp3', '.m4a'):
            p = os.path.join(A.project, folder, str(name) + end)
            if os.path.isfile(p): return os.path.normpath(p)
    return None


label = lambda c: f"{c.get('name') or c['file']} at f{c['frame']}"
lost, bad, twice, first = [], [], [], {}
for i, c in enumerate(cues):
    if not isinstance(c, dict) or not c.get('file') or not isinstance(c.get('frame'), int):
        stop(f'Cue number {i + 1} in sound/cues.json needs "file" and a whole number "frame": correct it.')
for c in sorted(cues, key=lambda c: c['frame']):
    c['path'] = find(c['file'])
    if not c['path']: lost.append(f"{c['file']} ({label(c)})"); continue
    if not 0 <= c['frame'] < FRAMES: bad.append(label(c)); continue
    if c['path'] in first and not c.get('again'): twice.append(f"{label(c)} takes {c['file']}, which is already used at f{first[c['path']]}")
    first.setdefault(c['path'], c['frame'])
if lost: stop(f"These recordings are not in sfx/ or sound/: {', '.join(lost)}. Add the files or correct the names in sound/cues.json.")
if bad: stop(f"These cues lie outside the film (f0 to f{FRAMES - 1}): {', '.join(bad)}. Correct their frames.")
if twice: stop(f"The same recording is used twice: {'; '.join(twice)}. Take other recordings, or write \"again\": true into these cues.")
if not cues and not music: stop('sound/cues.json has no cue: write at least one.')
if music:
    music['path'] = music['file'] if os.path.isabs(music['file']) else find(music['file'])
    if not music['path'] or not os.path.isfile(music['path']): stop(f"The music file {music['file']} was not found: correct its name in sound/cues.json.")

# ---------- every cue on its frame ----------
store, tracks = {}, []
for c in sorted(cues, key=lambda c: c['frame']):
    if c['path'] not in store: store[c['path']] = load(c['path'])
    y = store[c['path']]; at = int(round(c['frame'] / FPS * SR)); room = N - at
    if c.get('to') is not None: room = min(room, int(round((c['to'] + 1) / FPS * SR)) - at)
    if room <= 0: stop(f'{label(c)} ends before it begins: correct "to".')
    if c.get('start'): y = y[int(c['start'] * SR):]
    else:                                                    # the first audible sample falls on the frame, not the first sample of the file
        a = np.abs(y).max(1); y = y[max(0, int(np.argmax(a > a.max() * (.003 if c.get('fade_in') else .06))) - int(.003 * SR)):]
    if not len(y): stop(f'{label(c)}: "start" lies after the end of the recording, correct it.')
    if c.get('rate', 1) != 1: y = speed(y, c['rate'])
    r = levels(y); steady = len(y) >= 3 * SR and dB(r.max()) - dB(np.median(r)) < 12
    c['is_bed'] = c.get('bed', bool(steady or c.get('loop')))
    y = y * amp(REF + c.get('gain_db', 0)) / max(r.max(), 1e-6)
    cut = len(y) > room or bool(c.get('loop')); y = repeat(y, room) if c.get('loop') else y[:room]
    y = fade(y, c.get('fade_in') or .002, c.get('fade_out') or (.03 if cut else .01))
    pan = float(np.clip(c.get('pan') or 0, -1, 1)); y = y * [min(1, 1 - pan), min(1, 1 + pan)]
    tracks.append((c, at, y))

beds, effects = np.zeros((N, 2)), np.zeros((N, 2))
for c, at, y in tracks: (beds if c['is_bed'] else effects)[at:at + len(y)] += y

song, ducked = np.zeros((N, 2)), 0.0
if music:
    y = load(music['path'])[int(music.get('start', 0) * SR):][:N]; short = len(y) < N
    height = REF + music.get('gain_db', MUSIC_GAIN)
    y = fade(y * amp(height) / max(levels(y, .4).max(), 1e-6), music.get('fade_in') or .01, music.get('fade_out') or 1.0); song[:len(y)] = y
    # where an effect is louder than the music minus 6 dB the music goes down, at most 8 dB: at once (it looks 40 ms ahead), and slowly back
    hop = SR // 100; n = N // hop + 1
    e = np.sqrt(np.array([(effects[k * hop:(k + 1) * hop] ** 2).mean() if k * hop < N else 0 for k in range(n)]))
    over = np.clip((20 * np.log10(np.maximum(e, 1e-6)) - (height - 6)) * .6, 0, 8)
    for k in range(n - 2, -1, -1): over[k] = max(over[k], over[k + 1] - 2)
    for k in range(1, n): over[k] = max(over[k], over[k - 1] - .16)
    ducked = float(over.max()); song *= amp(-np.interp(np.arange(N), np.arange(n) * hop, over))[:, None]
    if short: print(f"[CHECK] the music is shorter than the film ({len(y) / SR:.1f} s of {N / SR:.1f} s): it ends early")

# ---------- can every cue be heard? ----------
CENTRES = 1000 * 2 ** (np.arange(-12, 12) / 3)               # third-octave bands, 63 Hz to 12.7 kHz
f2 = CENTRES ** 2                                            # the A curve: how loud the ear takes each band
WEIGHT = 20 * np.log10(12194 ** 2 * f2 ** 2 / ((f2 + 20.6 ** 2) * np.sqrt((f2 + 107.7 ** 2) * (f2 + 737.9 ** 2)) * (f2 + 12194 ** 2))) + 2


def spectrum(y):
    """power in each third-octave band"""
    w = np.hanning(len(y))[:, None]; p = (np.abs(np.fft.rfft(y * w, axis=0)) ** 2).sum(1) / (w ** 2).sum(); f = np.fft.rfftfreq(len(y), 1 / SR)
    return np.array([p[(f >= c / 2 ** (1 / 6)) & (f < c * 2 ** (1 / 6))].sum() for c in CENTRES]) / len(y)


def window(track, middle, width):
    a = max(0, middle - width // 2); y = track[a:a + width]; return np.pad(y, ((0, width - len(y)), (0, 0)))


table, silent = [], []
under = beds + song
for c, at, y in tracks:
    r = levels(y); top = at + int(np.argmax(r)) * (int(.05 * SR) // 4) + int(.025 * SR); own = np.zeros((N, 2)); own[at:at + len(y)] = y
    rest = under - own if c['is_bed'] else under; wide = SR if c['is_bed'] else int(.12 * SR)
    mine, theirs = spectrum(window(own, top, wide)), spectrum(window(rest, top, max(wide, SR // 2)))
    heavy = 10 * np.log10(np.maximum(mine, 1e-18)) + WEIGHT; main = heavy > heavy.max() - 10      # the bands that carry this sound for the ear
    gap = power_dB(mine[main].sum()) - power_dB(theirs[main].sum()) if theirs.sum() > 1e-13 else None
    above = 'bed' if c['is_bed'] else 'no bed' if gap is None else f'{gap:+.1f} dB'; remark = ''
    if not c['is_bed'] and gap is not None and gap < HEARD: silent.append((c, gap)); remark = 'CANNOT BE HEARD'
    name = str(c.get('name') or c['file']); table.append((c['frame'], name, os.path.basename(c['path']), len(y) / SR, dB(r.max()), above, remark))

# ---------- loudness and peak ----------
TAPS = np.arange(-24, 25)
PHASES = [np.sinc(TAPS - s) * np.kaiser(len(TAPS), 6) for s in (.25, .5, .75)]


def envelope(y):
    """height of the wave between the samples too (true peak)"""
    e = np.abs(y).max(1)
    for h in PHASES:
        for k in (0, 1): p = np.abs(np.convolve(y[:, k], h, 'same')); e = np.maximum(e, np.maximum(p, np.roll(p, 1)))
    return e


def lowest(a, w):
    """smallest value in a centred window of odd width w"""
    r = w // 2; b = np.pad(a, (r, r + (-(len(a) + 2 * r)) % w), mode='edge').reshape(-1, w)
    left = np.minimum.accumulate(b, 1).ravel(); right = np.minimum.accumulate(b[:, ::-1], 1)[:, ::-1].ravel()
    return np.minimum(right[:len(a)], left[w - 1:w - 1 + len(a)])


def limited(y, env, gain, ceiling):
    """gain, then a limiter that looks 10 ms ahead"""
    g = np.minimum(1, ceiling / np.maximum(env * gain, 1e-9)); w = int(.010 * SR); h = np.hanning(2 * w + 1); h /= h.sum()
    s = np.convolve(np.pad(lowest(g, 2 * w + 1), (w, w), mode='edge'), h, 'valid'); return y * (gain * s)[:, None], -dB(s.min())


mix = beds + effects + song
if np.abs(mix).max() < 1e-6: stop('The mix is silent: raise gain_db in sound/cues.json.')
env = envelope(mix); goal = A.peak - .1; highest = goal - dB(env.max()) + MAX_LIMIT; gain, target = 0.0, A.lufs
for _ in range(8):
    out, pressed = limited(mix, env, amp(gain), amp(goal)); lufs, peak = measure(out); step = target - lufs
    if abs(step) < .1 or (step > 0 and gain >= highest): break
    gain = min(gain + step, highest)
out, pressed = limited(mix, env, amp(gain), amp(goal)); out = fade(out, 0, .03); lufs, peak = measure(out)
if peak > A.peak: out = out * amp(A.peak - peak - .1); lufs, peak = measure(out)
folder = os.path.join(A.project, 'out'); os.makedirs(folder, exist_ok=True); target_file = os.path.join(folder, 'mix.wav')
draft = target_file.replace('.wav', '.unfinished.wav'); ffmpeg(['-v', 'error', '-y'] + RAW + ['-c:a', 'pcm_s24le', draft], out.astype('<f4').tobytes())
for tries in range(20):
    try: os.replace(draft, target_file); break
    except PermissionError: time.sleep(.5)                   # Windows: the old file is open in a player
else: stop(f'{target_file} is open in another program: close it there and run the command again.')

# ---------- what came out ----------
wide = max([4] + [len(r[1]) for r in table])
lines = [f"{'frame':>6} {'second':>7}  {'name':<{wide}}  {'recording':<18} {'length':>7} {'level':>8} {'above bed':>10}"]
for frame, name, file, length, level, above, remark in table:
    lines.append(f"{f'f{frame}':>6} {frame / FPS:>7.2f}  {name:<{wide}}  {file:<18} {length:>5.2f} s {level + gain:>5.1f} dB {above:>10}  {remark}".rstrip())
if music:
    level = dB(levels(song, .4).max()) + gain
    lines.append(f"music {os.path.basename(music['path'])}: {level:.1f} dB, goes down by up to {ducked:.1f} dB under loud effects")
for c, gap in silent:
    lines.append(f"[CHECK] {label(c)} cannot be heard ({gap:+.1f} dB against the bed in its band): "
                 f"raise its gain_db by {np.ceil(HEARD - gap + 1):.0f}, or lower the bed there")
near = abs(lufs - A.lufs) <= 1; mark = lambda good: '[ok]   ' if good else '[CHECK]'
lines.append(f"{mark(near)} loudness {lufs:.1f} LUFS (wanted {A.lufs:g})"
             + ('' if near else ': a single loud sound stands far above the rest, lower it or raise the bed'))
lines.append(f"{mark(peak <= A.peak)} true peak {peak:.1f} dBTP (at most {A.peak:g}), the limiter takes away {max(pressed, 0):.1f} dB at the loudest place")
lines.append(f"{len(cues)} cues, {len(out) / SR:.3f} s, 48 kHz stereo -> {target_file}")
with open(os.path.join(folder, 'mix.txt'), 'w', encoding='utf-8') as f: f.write('\n'.join(lines) + '\n')
print('\n'.join(lines))
