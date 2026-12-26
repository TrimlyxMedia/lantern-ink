# Camera and cutting

`look(position, target, fov, roll)` in `engine/look.js` returns a camera. We think in lenses for a picture 36 mm wide. For three.js the vertical angle is `fov = 2 * atan(10.125 / lens)` in degrees. `lens(mm)` from the same file computes it: `look(position, target, lens(41))`.

## Shot sizes and lenses of our film
| Shot | Lens | Movement |
|---|---:|---|
| Wide, room | 27 mm | slow push in, 4.5 percent per second |
| Medium close, a person at a table | 41 mm | almost still |
| Close on hands and things | 36 mm | still; at the thunder it shakes for 2 frames |
| Face behind a window | 46 mm | push in, 5.5 percent per second |
| Yard in the rain | 38 mm | still |
| From the hand up to the face | 31.2 mm | tilts with the light |
| Beside a walking person | 31 mm | goes with the figure, tiny roll |
| Door from inside | 26 mm, 0.56 m above the floor | still |
| Behind the shoulder | 20.5 mm | follows slowly |
| Along the floor | 31 mm, 0.203 to 0.415 m high | creeps with the light |
| Face, listening | 54 mm | push in, 5 percent per second |
| What the person sees | 39 mm | push in, 3.4 percent per second |
| The scare | 58 mm | jumps back 6 cm in 3 frames |

Sixteen shots in 52 seconds, 2 to 6 seconds each. The quiet ones are the long ones.

## Moving the camera
- **A slow push in: 3 to 6 percent per second**, constant, with a soft start and end over the first and last tenth of the shot. Below that it looks like a mistake, above it the viewer notices the camera instead of the person. In a drawn film that we measured the usual value was 4.8.
- One movement per shot. If the figure walks, the camera goes with it or stands still.
- In about one of five long shots that film waited and then slid to a new framing within about a second. It is a good way to let somebody discover something.
- `hand(t, strength)` adds a slight unsteadiness of a few millimetres. Use it for faces, not for wide shots.
- Keep things more than 35 mm away from the lens. The camera does not draw anything nearer.

## Framing
- One clear centre of interest, with foreground, middle and background.
- Leave space in the direction of the gaze.
- Do not cut a head at the forehead, except in a close-up. In a scream the whole head moves: leave room for it.
- Keep dark set pieces such as beams and posts away from the outline of the head.

## Axes
- Neighbouring shots differ by at least 30 degrees or by one size step. Less looks like a jump in the same shot.
- The direction of movement stays the same: who leaves the house to the right arrives at the barn from the left.
- Draw the places from above once, with all cameras in it. `still PROJECT 2.5 --q "v=top"` gives such a view.

## Cutting
- **Cut on a movement.** It begins in the first shot and ends in the second: a hand goes to the hook, and in the next picture it closes around the handle. The viewer follows the hand and does not see the cut.
- Cut on a look: eyes jump, next shot shows what they see.
- When a movement is skipped, let the figure leave the picture or let something pass in front of it.
- Hold a picture as long as something is still to be found in it. Then cut, even if it is beautiful.

## Building a scare
The preparation is much longer than the loud moment itself.

| Step | Length in our film | What it does |
|---|---:|---|
| 1. Slow way into the dark, the light finds one thing after the other | 6.0 s | the viewer starts to look into the dark himself |
| 2. Low and close: a detail that explains too much | 3.0 s | now she knows that something happened here |
| 3. The face, **before** we see the reason. A sound, the eyes jump to the side | 2.5 s | she wants to turn round and cannot |
| 4. What the person sees. The light arrives step by step. Then the thing stops moving | 3.5 s | the stop is worse than the movement |
| 5. The turn towards us, quiet, then the loud moment | 2.0 s | |

In our film the thing stopped at frame 1056 and the loud moment began at frame 1100. These 44 frames of almost nothing carry the scare. From the beginning to the full strength it took 6 frames, because a mouth has to open.

Rules:
- One scare in a short film. The second one is weaker.
- The viewer must know the place and where the danger is. A surprise from nowhere is only loud.
- The picture gets quieter before it, the sound too. See `sound.md`.
- For a mild scare use the same steps and let the answer be harmless: a loose shutter, a coat on a hook, her own reflection.

## Look at it
`sheet PROJECT --every 0.5`: squint. Can you follow the story without knowing it? Do two neighbouring pictures look alike? Then change size or angle.
