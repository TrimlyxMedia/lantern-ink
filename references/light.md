# Light

## Two rules that belong together
1. **The lamp decides what we may see.** At night one lantern lights a circle. The story moves because the circle moves.
2. **The face stays readable.** Darkness is around the person, not on the person. In every shot with a face, the face is the brightest or second brightest area after the flame. It has a clear lit side, a shadow side that is never black, eyes with a highlight, and a thin rim that separates hair and shoulders from the dark.

A first version of our light forgot the second rule. The picture became darker, the face with it, and it was refused.

## Targets for a face
| What | Target | Measured in our film |
|---|---|---|
| Lit side, brightness from 0 to 1 | at least 0.45 | 0.590 to 0.634 |
| Shadow side | at least 0.20 and at least 38 percent of the lit side | 0.294 to 0.402 |
| Difference between face and what is behind it | at least 0.12 | 0.166 to 0.313 |
| Brightest skin | at most 0.96 | 0.955 |

The measured values come from our own software projection of the film, one mean per shot, not from the finished file.

How to get there:
- The main light on the face (`portrait`) follows the head. It comes from the direction of the visible source but may be turned a little, as on a film set. In our film it turned at most 3.482 degrees per frame.
- The rim is cool when the lamp is warm, and warm when the light is cool.
- A hand that holds the lantern from above goes black, because it is above its own light. Let the skin glow slightly by itself in that shot only: 0.12 rising to 0.29 in our film. Set it back afterwards.
- A lantern throws the shadow of its cage and of the hand on walls and floor only. When the figure also received that shadow from its own body, rings appeared on face and coat.

## Light rigs
A rig is a set of data for one kind of shot, with a second set for the moment of a lightning flash. You find them in `engine/light.js` under `presets`. `rig(name, options)` turns one of them into the light and the look of a frame:
```js
const L = rig('lantern_face', { actor: keeper, camera, lantern, hand: 'Right', flash: flash(t, 40 / 24) });
engine.frame(bg, fg, fx, camera, L);
```
With `actor` it adds the light on the face, with `lantern` the shadow of the cage and the hand. Other options: `lamp` (a place in metres instead of a lantern), `lampR` (reach), `power` (brightness of the lamp, 1 is normal), `bars` (strength of the cage shadow), `side` (1 or -1, from which side the face is lit), `fill` (colour of the shadow side of the face), `focus`, `dof`, `wind`.

| Rig | Use | Lamp reach | Focus | `bgBlur` | Room light | Main light | Lamp | Rim in the set | Rim on the figure |
|---|---|---:|---:|---:|---:|---:|---:|---:|---:|
| `lamp_room` | warm room, oil lamp, hearth | 1.94 m | 2.65 m | 4 | 0.29 | 0.24 | 0.69 | 0.37 | 0.41 |
| `window_light` | face turned to a blue window | 2.15 m | 1.85 m | 6 | 0.29 | 0.34 | 0.47 | 0.46 | 0.64 |
| `moon_walk` | yard at night, rain | 2.2 m | 13 m | 3 | 0.235 | 0.16 | 0.91 | 0.18 | 0.84 |
| `door_wedge` | door opens, light falls into the dark | 2.2 m | 3.5 m | 4 | 0.108 | 0.135 | 0.78 | 0.58 | 0.58 |
| `lantern_face` | close face above a lantern | 2.2 m | 0.95 m | 8 | 0.095 | 0.038 | 0.84 | 0.27 | 0.55 |
| `dark_reveal` | the light reaches something in the dark | 2.2 m | 3.15 m | 4 | 0.14 | 0.035 | 0.87 | 0.085 | 0.18 |

Read the table like this: the room light falls to a half or a third while the lamp stays strong. That is what makes a night scene. The rim on the figure stays high as long as we should see a person, and is low when a figure must come out of the dark slowly.

There is a seventh set, `flash`, for a shot that begins inside the lightning. For `dark_reveal` our film used less room light, 0.057. In the package it is 0.14, so that the dark keeps its form.

Light colours as red, green, blue: amber 1, 0.72, 0.43; fire 1, 0.56, 0.27; oil lamp 1, 0.81, 0.61; night blue 0.43, 0.63, 1; lightning 0.79, 0.90, 1.

## Lightning
The curve of our film, in frames after the strike:

| Frame | 0 to 2 | 3 | 4 and 5 | 6 to 12 | 13 |
|---|---|---|---|---|---|
| Light | full | dark | 0.9 | falls softly | nothing |

The dark frame in the middle makes it lightning. Without it the flash looks like a lamp that is switched on.

- Let the flash show the whole place once: roof line, door, distance. Then the dark means something.
- The thunder comes later, and the delay tells the distance: 12 frames for near, 16 for further away, 6 for very close.
- Write the flash into `shots.json`, so that `check` does not report it as a fault: `"flashes": [40]` stands for frame 40 and the 12 frames after it, `[100, 104]` for a stretch.

## The pool of light on the ground
A lantern that lights the coat but leaves the path dark looks wrong. Give the ground its own warm circle around the lantern: full inside 0.45 m, soft until 1.62 m, moving with the lantern, brighter in puddles when the lantern passes. In interiors our light faded between 1.60 and 2.20 m from the flame.

Keep the reach of the lamp the same within a shot. For walking 1.8 to 2.4 m worked. A reach that changes looks like a mistake, not like a mood.

## Darkness that keeps its form
- Dark is deep blue with a hint of shape, not pure black. At least the nearest third of the picture keeps edges.
- The line of a roof must stand out against the sky before the lightning shows the rest.
- Things in the figure layer keep a little light of their own. In our film two pale bodies could be seen long before the lantern reached them. Multiply the finished colour of such things with the same fade as the lamp reach, then they are as black as the set around them.
- Total black is allowed when it is meant: at a cut to black, or for the first frames before a door opens.

## Every change needs a visible cause
- Show the flame, the window or the lightning before the change or together with it.
- Within one shot the mean brightness may not jump by more than 10 of 255 between two frames, except in lightning. `check` measures this.
- A flame flickers slowly over several frames. Single bright frames look like an error.
- Helper objects, for example a panel that wipes over the picture, may not throw shadows.

## Order of work
1. Set only the lamp. Look at a still. The story must already be clear.
2. Add blue room light until the nearest shapes can be read.
3. Add the light on the face, then the rim.
4. Look at the shot at three moments: beginning, middle, end.
5. Turn the picture into greys in your mind: is the face still the second brightest thing?
