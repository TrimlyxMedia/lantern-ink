# Characters

## This version has one body
The keeper is a grey-haired woman in an oilskin coat. `assets/character/` holds the body, two face textures, the movements and `character.json` (files, height, palette, expressions, grips). In a project they are in `assets/`.
The body comes from MakeHuman, the coat and the hair are grown from it by a script, face lines are painted by code. There is no tool for new bodies in this package. Tell the user this before you plan a story with two different people.

| Can be changed | Where |
|---|---|
| Colours of skin, hair, brows, eyes, neckband, trousers, boots and buttons | palette, see below |
| Colour of the coat | palette, `coat` |
| Expression | `expr` in `pose`, see `acting.md` |
| Posture and way of moving | clips by weight, `spine`, head, arms, speed |
| Movements | the clips below, or your own |

Not possible without new modelling: another age, another build, a man or a child, other clothes. The coat cannot be taken off either: there is no body under it, only head, neck and hands.

## New colours
All colours are in one palette object, which `Actor.load` takes. Its names: `skin`, `eye`, `iris`, `hair`, `hair2`, `brow`, `neck`, `coat`, `buttons`, `trousers`, `boots`, `ink`. Change them and then look at the face at night and in the flash.
- Coat and background must differ in tone, not only in colour. Test it with a still without colour in your mind.
- Hair needs its light tone `hair2` clearly lighter than the dark one, otherwise the streaks vanish.
- One strong colour per person. Nothing in the set has the same.

New colours do not make a new person. If two figures are needed, let the second one be far away, seen from behind, in the dark, or only a hand or a shadow.

## Another posture
- Old and tired: `spine` bent forward, resting lids at 0.22 instead of 0.14, slower starts, smaller steps, pauses.
- Awake and afraid: lids open, head up, short quick beats, the lantern held higher.
- After every change of the posture solve the grips and look at the feet again.

## Another body
The engine reads another body only if it is a `.glb` built like this one. Metres, Y up, face towards +Z, feet on the ground, one skeleton with skin weights. The names must be exactly these. A number at the end of a mesh name is ignored.

**Bones**, 52 of them. In the file each may have the prefix `mixamorig:`, which is only a widespread naming convention for skeletons. No movement and no body in this package comes from the service of that name. Names: `Hips`, `Spine`, `Spine1`, `Spine2`, `Neck`, `Head`, and for `Left` and `Right` each `Shoulder`, `Arm`, `ForeArm`, `Hand`, `UpLeg`, `Leg`, `Foot`, `ToeBase`, and `HandThumb`, `HandIndex`, `HandMiddle`, `HandRing`, `HandPinky` with 1, 2 and 3 at the end, for example `LeftHandIndex2`. `Hips` is the root and has a parent.

**Meshes**

| Name | What | Needed |
|---|---|---|
| `body` | skin: head and hands | yes |
| `trousers`, `boots` | the engine measures thighs and soles on them | yes |
| `jacket`, `trim`, `buttons`, `ink` | coat, its edges, its buttons, the drawn folds | yes, all four |
| `eyes` | two balls, each with an own shell in front. The engine removes the shells | for eyes that look |
| `inkface` | lids, brows and mouth as strokes | for a drawn face |
| `hair`, `scalp`, `neck`, `neckband` | hair in locks, skin below it, collar | no |

Leave out meshes with other names: they get no paint, and the console of the browser says `NO MAT` with the name.

**Shape keys** on `body` and with the same names on `inkface`: `browUp`, `browDown`, `wide`, `press`, `mouthOpen`, `smile`, `sad`, `blinkL`, `blinkR`. A missing one is skipped without a message, and the face stays still at that point.

**Second UV set**, only for `hair` and `inkface`. `hair`: first value the number of the lock, second a random value for the lock, both 0 to 1. `inkface`: first value 0 for ink, 1 for the colour of the brow.

**Two textures**: `face`, green for painted lines and soft shade, blue for blush, and `lips`, a mask in red. Both follow the UVs of `body`.

The seams and folds of the coat are fitted to a long oilskin coat. Another cut of clothing needs changes in `engine/cloth.js`. We have not tested another body with this package. Count on several rounds, and after that:
- Look at the face at full size from the front, from three quarters and from the side, with every expression.
- Solve all grips again. Another hand needs other angles.
- If a script built the body, change the script and never the finished file by hand.

## Movements
`clips.json` holds these movements, 24 frames per second:

| Clip | Seconds | Loop | Use |
|---|---:|---|---|
| `walk`, `walkLantern` | 1.333 | yes | walking on the spot, the second one with raised lantern arm |
| `run` | 0.917 | yes | jogging on the spot |
| `crouchWalk` | 2.000 | yes | bent low, on the spot |
| `idle`, `idleLantern`, `lookAround`, `talk` | 2.500, `talk` 2.917 | yes | standing |
| `idleTorch` | 1.250 | yes | standing, arm raised |
| `sitDown`, then `sitIdle` | 1.292, then 1.667 | `sitIdle` only | sitting |
| `pushDoor` | 2.000 | no | one hand goes forward and comes back |
| `pickUp` | 0.833 | no | takes something from a table |
| `kneel` | 5.208 | no | goes down, works, gets up again |
| `lay` | 1.542 | no | from lying on the back to standing |

The walk stays on the spot. Move the body forward yourself, at first by 1.29 hip heights per cycle, and lock the feet (`hands.md`). `CLIPS.md` beside the file gives the frames of the planted feet for each clip.

A clip is raw material. Mix two clips by weight, turn the spine, let the arms be solved, lock the feet, and add gaze and breath. A clip that runs alone looks like a game figure that waits.

**Adding your own clips.** `tools/clips_from_glb.py` turns skeleton animations of a `.glb` into this format. It needs only Python with numpy.
```
python SKILL_DIR/tools/clips_from_glb.py IN.glb --list
python SKILL_DIR/tools/clips_from_glb.py OUT.json IN.glb "Walk_Loop=walk" "Idle_Loop=idle"
```
- The first call shows the name and the seconds of each animation. The second one takes the named ones, written as `name in the file=name in the film`.
- It samples at 24 frames per second, `--fps 30` at 30.
- `OUT.json` holds only the clips of this call. To keep the old ones, put both lists together: the file is one object, clip name and clip.
- The table of bone names for the Universal Animation Library is built in. For another skeleton write `--map FILE.json` with an object from its bone names to ours, for example `{ "pelvis": "Hips", "spine_01": "Spine" }`. Bones that are missing are left out, `Hips` must be there and the figure must stand above the origin.
- All clips of one file need the same rest pose. The engine measures it once, on `idleLantern`, or on the first clip if that name is missing. A clip from a skeleton that rests with its arms in another position comes out with turned arms. Then load the foreign clips as a file of their own, without ours.
- It does not close a loop. First and last frame should agree within 0.5 degrees. If they nearly do, copy the first frame over the last one. If not, cut the clip at another place.
- Look at the new clip with `strip`, from the front and with `--q "v=side"`: knees bend forward, left is left, the feet reach the ground.

Our own clips were made the same way, with three more steps: `walkLantern` takes the legs from the walk and the arms from the lantern idle, `lookAround` is the idle with a slow turn of the head, and the hips were lowered until the boots touched the ground.

## Licence traps
- **Film and repository are two different things.** Many libraries let you use a movement in a finished film but do not let you pass on the movement itself, also not converted, also not inside a `.json` or `.glb`. If you publish your project, such clips have to stay out.
- The movements here are CC0 (Universal Animation Library by Quaternius). They may be passed on.
- Free does not mean CC0. Look for the words of the licence of that single pack, not of the website. The MakeHuman community has packs under CC0 and others that ask for a credit.
- Keep a list with name, author, licence and address for everything you add. `LICENSES/CREDITS.md` shows the form.
- Do not rebuild a character, costume or scene from somebody else's film or game.
- A real person is not a character. Ask for permission or invent somebody.
