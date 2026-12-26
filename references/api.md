# Names in the engine

Each exported function has one comment line in its file that says what it does, its units and its options. That line is always right, this page is the overview. Metres, seconds, radians, Y up. Figures look towards +Z.

## Files
| File | Exports | For |
|---|---|---|
| `engine/engine.js` | `Engine`, `mat`, `U`, `NOISE` | the renderer, the paint for surfaces, shared light values |
| `engine/actor.js` | `Actor` | the character: load, pose, expression, gaze, reach |
| `engine/hands.js` | `handle`, `lanternBail`, `flatHand`, `skel`, `chain` | contacts, see `hands.md` |
| `engine/cloth.js` | `COAT`, `elbowStrength`, `poseOilskin`, `fitOilskin` | the oilskin coat |
| `engine/light.js` | `rig`, `presets`, `names`, `flash`, `face`, `lanternShadow` | light rigs, see `light.md` |
| `engine/places.js` | `rng`, `plank`, `post`, `logWall`, `ground`, `treeline`, `grass`, `rope`, `crate`, `straw`, `puddles`, `wood`, `paint`, `lantern`, `sky`, `bolt`, `rain`, `dust`, `halo`, `smoke`, `breath` | parts for places, see `places.md` |
| `engine/look.js` | `cl`, `lerp`, `ss`, `out`, `blink`, `act`, `eyes`, `hand`, `lens`, `look` | timing and camera |
| `engine/grip.js` | `makeGrip` | the solver below `hands.js`. You do not call it directly |

## The page
`index.html?s=1&ss=2` draws at full size. `s` is the scale, `ss` how many times finer it is computed. `v=film`, `v=top` and `v=side` choose the view, `c=LeftHand&az=20&d=.55` looks at a bone from close by.

| Name | Meaning |
|---|---|
| `window.READY` | true when everything is loaded |
| `window.FILM` | title, fps, frames, width, height and the shots with first and last frame, both included. Comes from `shots.json` |
| `window.renderAt(t)` | draws the moment `t` in seconds. Any order, always the same picture |
| `window.frameData()` | the picture as a data address |
| `window.checkAt(t)` | feet, hands and joints at the moment `t`, in millimetres |
| `window.GPU` | name of the graphics card |

The file `shots.json` belongs to the page as well. The scripts read `title`, `fps`, `shots` and `flashes` from it, see the end of this page.
The scripts use only these names. If you write your own page and keep them, all commands still work.

## `Engine`
```js
const engine = new Engine(renderer, width, height, supersampling);   // supersampling: 2 for the film, 1 for a quick look
engine.frame(bgScene, figScene, fxScene, camera, look);              // fxScene may be null: rain, breath, dust
```
`look` is a plain object. All fields may be left out.

| Field | Standard | Meaning |
|---|---:|---|
| `kuw` | 6 | brush size in the background, pixels |
| `bgBlur` | 3 | blur of the background, pixels |
| `dof`, `focus` | 1, 3 | strength of the blur by depth, distance of the sharp plane in metres |
| `inkW` | 1.5 | ink width |
| `vig` | 0.42 | darker corners |
| `sat`, `con` | 1.05, 0.25 | colour strength, contrast |
| `bloom`, `figB` | 0.8, 0.35 | glow of bright areas, and how much of it falls over figures |
| `expo`, `fade` | 1, 1 | brightness, fade to black at 0 |
| `grain` | 1 | paper grain |
| `lift`, `gain` | | tint of the shadows, tint of the whole picture |
| `separation` | 0 | brightness behind the outline of a figure, limited to 0.25 |
| `shadow` | none | `{ at: [x,y,z], size }`, the area that receives shadows |
| `light`, `portrait`, `caster` | none | come from a light rig: scene light, light on the face, shadow of the lantern cage |

## `mat(options)`
Paint for one surface.

| Option | Meaning |
|---|---|
| `col`, `col2` | the two colours as hex text |
| `layer` | 0 for the painted set, 1 for inked things |
| `id` | number for the outline between two surfaces; given automatically if left out |
| `ink` | how strongly this surface is drawn with lines |
| `glow` | light of its own, for flames and windows |
| `self` | keeps this share of the own colour in the dark |
| `sway` | movement in the wind, metres |
| `frag`, `vert`, `uniforms` | your own shader lines. Read the warning about names in `style.md` |

## `Actor`
```js
const keeper = await Actor.load('assets/keeper.glb', 'assets/clips.json', { face, lips }, palette);
keeper.pose(
  [ { clip: 'walkLantern', time: t, weight: .72, loop: [a, b] }, { clip: 'idleLantern', time: t } ],
  { root: [x, y, z], yaw, spine: [.17, 0, 0], headYaw, headPitch, headRoll,
    gaze: [sideways, up], blink, expr: { browDown: .35, press: .43 },
    armR: { to: [x, y, z], pole: [x, y, z], hand: [pitch, yaw, roll] },
    breath: .013 * Math.sin(3.42 * t) });
```
- Clips are mixed by weight. `loop` is a pair of frames of the clip.
- 0.4 of the head turn goes into the neck. The spine turn is spread over three joints with 0.33, 0.66 and 1.
- `blink` closes both lids. `wide` in `expr` opens them.
- Order inside `pose`: clips, spine and head, arms, feet, cloth, face, then the solved hands.

More options of `pose`:

| Name | Meaning |
|---|---|
| `feet: { Right: { point, yaw }, Left: {...} }` | puts the soles on these points. The pelvis goes down when a leg is too short. A planted foot with a fixed point cannot slide |
| `travel` | uses the way that the clip itself travels |
| `gripR`, `gripL` | 0 to 1, curls a free hand |
| `shrugR`, `shrugL`, `abdR`, `abdL` | lifts a shoulder, moves an arm away from the body |
| `mirror: 'Left'` | the left arm copies the right one |
| `solve(actor)` | a function for the solved hands, called before the cloth |

Other calls: `keeper.finishCoat(time, lantern)` draws wind and folds, call it after the hands. `keeper.footContact(side, { point, yaw })` measures a sole. `keeper.W.Head` holds position `p` and rotation `q` of a bone in the world, with any other bone name as well. `keeper.fig` is the group for the scene of the figures.
The order inside a frame matters: pose, hand, coat, light, effects. `starter/film.js` shows it.

Expression names: `browUp`, `browDown`, `wide`, `press`, `mouthOpen`, `smile`, `sad`, `blinkL`, `blinkR`.

## Light
| Name | Meaning |
|---|---|
| `rig(name, options)` | light and look for one frame. Options in `light.md` |
| `presets`, `names` | the values of all rigs, and their names: `lamp_room`, `window_light`, `moon_walk`, `door_wedge`, `lantern_face`, `dark_reveal`, `flash` |
| `flash(time, strike)` | strength of a lightning, 0 to 1. Both in seconds |
| `face(actor, options)` | only the light on a face |
| `lanternShadow(lantern, actor, hand, amount)` | only the shadow of the cage and the hand |

`rig` sets `separation`, `focus`, `dof`, `bgBlur`, `kuw`, `inkW`, `vig` and the colours. Change single fields of its result before you give it to `engine.frame`.

## Parts for places
`parent` is a `THREE.Group`. Points are `[x, y, z]` in metres, angles in radians. The parts `rain`, `dust`, `halo`, `smoke` and `breath` belong into the third scene (`fxScene`).

| Name | Meaning |
|---|---|
| `rng(seed)` | a function that gives the same row of numbers from 0 to 1 each time |
| `plank(parent, material, position, length, height, depth, angle, yaw, roll)` | a board along X |
| `post(parent, material, start, end, height, depth)` | a timber between two points |
| `logWall(parent, position, width, height, diameter, yaw)` | wall of logs |
| `ground(parent, { track, size })` | wet earth with a muddy track along Z, with puddles. `track` is the half width of the mud |
| `treeline(parent, [x, z], seed)` | two dark bands of trees around a centre |
| `grass(parent, [x0, x1, z0, z1], { count, seed })` | tufts of rushes in a field |
| `rope(parent, points, radius, { closed, layer, segments })` | rope through points |
| `crate(parent, position, scale, yaw)` | slatted open box |
| `straw(parent, position, { count, spread, seed })` | a handful of straw |
| `wood(col, col2, id, wet, layer)`, `paint(col, col2, id, ink, frag, layer)` | paint for wood and for other things |
| `puddles(material, scale)` | adds reflections of the lamp and rain rings to the material of a floor |
| `lantern(scale)` | the lantern. Turn `userData.swing` to let it swing |
| `sky(options)` | night sky: `low`, `high`, `cloud`, `edge` as colours, `sun` |
| `bolt(options)` | lightning in the sky: position, height, seed, yaw, frames of the strikes. Call its `at(seconds)` |
| `rain(engine, options)` | `count`, `box`, `velocity`, `length`, `width`, `opacity`, `color`, `seed`, `yaw`, `splash` |
| `dust(engine, options)` | `count`, `center`, `box`, `velocity`, `size`, `seed`, `color`, `opacity` |
| `halo(engine, options)` | glow around a flame: `position`, `size`, `ray`, `color`, `opacity`, `occlusion` |
| `smoke(engine, { width, height, opacity })`, `breath(engine, options)` | soft wisps |

## Timing helpers
| Name | Meaning |
|---|---|
| `cl(value, min, max)` | limits a value, without `min` and `max` to 0 to 1 |
| `lerp(start, end, fraction)` | between two values |
| `ss(start, end, value)` | soft step from 0 to 1 while `value` goes from `start` to `end` |
| `out(start, end, value)` | the same with a fast start and a soft end |
| `blink(time, a, b, ...)` | 0 to 1, a blink at each given second |
| `act(time, beats)`, `eyes(time, beats, strength)` | see `acting.md` |
| `hand(time, strength, phase)` | slight camera unsteadiness, two values in metres |
| `lens(mm)` | turns a lens in millimetres into `fov`, as the table in `camera.md` names them |
| `look(position, target, fov, roll)` | returns the camera. `fov` in degrees, vertical; `roll` in radians |

## Grips
| Name | Meaning |
|---|---|
| `handle(actor, side, point, rotation, { radius, length, pitch, pole })` | closes the hand around a round handle that lies along the X axis of `rotation` |
| `lanternBail(actor, side, lantern, { pitch, pole })` | holds a lantern from `places.js` by its roll. Returns the contact in millimetres |
| `flatHand(actor, side, point, rotation, { pole })` | lays a hand on a surface. The Y axis of `rotation` points away from the surface, the Z axis along the fingers |
| `skel(actor)`, `chain(actor, side)` | the skeleton; the bones from the upper arm to the fingers |

`side` is `'Left'` or `'Right'`, `point` and `rotation` are a `Vector3` and a `Quaternion` in the world, `pole` is the direction in which the elbow points. Call them after `pose`.

## `shots.json`
```json
{ "title": "My film", "fps": 24, "width": 1920, "height": 1080,
  "shots": [ { "name": "path", "from": 0, "to": 59 }, { "name": "face", "from": 60, "to": 95 } ],
  "flashes": [40],
  "marks": { "strike": 40, "stop": 60 } }
```
- `shots`: first and last frame of each shot, both included.
- `flashes`: the lightnings, a list. `check` leaves out a jump of the light there, everywhere else it reports it. A single number stands for this frame and the 12 frames after it, a pair such as `[100, 104]` for all frames from the first to the last. Leave the list empty or out if there is no lightning. The drawing does not read it: `film.js` gives the same frame to `flash(time, strike)`, best from this list, so that the number stands only once.
- `marks`: all other moments of the film, in frames. The names are yours, only `film.js` reads them. If a movement comes too early, change its number here and not in the code.

## Known weaknesses of the engine
- Look at lines only with `--full`. Without it the thin strokes of the face break into dots, and edges have steps.
- In a close shot keep the mouth closed or nearly closed. From `mouthOpen` 0.15 on, the lips are two strokes with small spikes at the corners, and the inside has no good teeth.
- The inner side of a bent elbow is a hard corner, and the armpit of a raised arm has short crossing strokes.
- The coat does not remember its movement. It does not swing on after a sudden stop.
- A wrist that is bent by more than about 25 degrees looks broken. Turn `pitch` or move the thing.
- Rain lies over the picture and is not stopped by a roof. For a dry place use a smaller `box`.
- The figure throws no shadow on the ground in the seven rigs. The field `shadow` can do it, but we have not tested it in this package.
- The start template uses only `walkLantern` and `idleLantern`. Look at the other clips from close by before you build a shot on them.
