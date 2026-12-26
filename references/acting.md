# Acting

One shot has one readable change: worry, listening, understanding, relief. Decide which, and write it into the shot table. If a shot has two, make two shots.

## Order inside a reaction
1. **Eyes.** They jump to the new place within 2 frames.
2. **Blink or widening**, on the change.
3. **Head.** It follows and needs more time: 16 frames in the listening moment of our film.
4. **Shoulders and body.** Only if the thing matters.
5. **Loose things** such as lantern, coat and hair arrive last.

A figure whose head and eyes start together looks like a puppet. In our first film a head turned in 6 frames, in the drawn film that we measured it took about 12. For a quiet turn take the longer time.

## The lists
The helpers are in `engine/look.js`. Times are seconds of film time, so a frame number has to be divided by 24.

```js
// face: [time, expression, seconds to reach it]. The first entry is the state at the beginning.
const face = act(t, [
  [0,        { sad: .38, press: .2 }],
  [537 / 24, { browDown: .58, press: .74 }, 9 / 24],
]);
// gaze: [time, [sideways, up]] in radians. The jump takes 2 frames, small restless movements are added.
const gaze = eyes(t, [
  [0,        [-.19, -.28]],
  [530 / 24, [-.44, .08]],
  [549 / 24, [-.18, .02]],
], .55);
const lids = blink(t, 529 / 24);
```

- Each beat starts from wherever the last one had got to. You never have to repeat the old state.
- Without a third value a beat takes 0.2 seconds. Our beats took 3 to 10 frames: 3 for fright, 6 as the usual value, 10 for a slow understanding.
- After a beat the face rests. Do not write a beat every half second.
- The last number of `eyes` sets the strength of the restless movement. They change place 2.3 times per second. A close face at rest needs little: 0.55.
- In this example the blink begins at 529, the gaze jumps at 530, the head turns from 534 to 560 and the face changes at 537.

Expressions and their names: `browUp`, `browDown`, `wide`, `press` (lips together), `mouthOpen`, `smile`, `sad`, `blinkL`, `blinkR`. Two or three together make a face. Values from 0 to 1; most of ours lie between 0.2 and 0.9.

| Mood | From our film |
|---|---|
| Careful | `browDown` 0.35, `press` 0.43 |
| Surprised, still calm | `wide` 0.32, `browUp` 0.47 |
| Understanding something sad | `sad` 0.86, `wide` 0.48, `browUp` 0.63, `mouthOpen` 0.28 |
| Fright | `wide` 0.93, `press` 0.31, `browUp` 0.8 |

## Blinks
A blink closes in 2 frames, stays shut for 2 and opens in 3. Put it on a change of gaze or on a turn of the head. It must be over before the expression that the viewer should read. Old eyes rest slightly closed: 0.22, against 0.14 for an adult.

## Weight
- Lean into the wind: the spine tilts 0.17 radians forward, 0.10 more in a gust.
- **A slow step in the dark:** the foot goes forward, waits, the light arrives, then the other foot follows. The foot lifts about 76 mm. Keep one step below about 0.55 m.
- **Lifting something:** the shoulder starts, the wrist follows on a shallow curve, the object arrives last. In our first film the hand rose 420 mm in a straight line and the lantern had no weight.
- **Getting up** from a chair: hands press on the table, the trunk goes over the feet, then up. We planned 1.6 seconds for an old woman.
- Do not make a figure cross more ground than it could. Our yard would have needed a run of 3.06 m per second; the cut leaves out part of the way instead.

## Loose things come late
There is no memory from the frame before, because frames are drawn in any order. So take the driving movement at an earlier time: the swing of the lantern at frame `f` is the hand at frame `f - 4`. Between 3 and 5 frames looked right. The swing in our storm was 0.196 radians, indoors 0.103. After a stop the thing swings back smaller, once or twice, then hangs still.

## Breathing and holding still
- A figure at rest is never frozen. The chest turns by `.013 * sin(3.42 * t)` radians, the head rolls a little, the eyes move.
- Fright is shown by stopping: the hand freezes, the breath stops, the shoulders rise by 1 cm, then the eyes, then the head.
- A tremble is small: 0.72 mm at 6.8 times per second for an old hand.
- Holding still before a scare is right. Give it a last sign of life, otherwise the viewer thinks the film has stopped.

## Look at it
- `strip` for one reaction, `sheet` for a whole shot.
- Cover the mouth: can you still read the mood from eyes and brows?
- Does the figure do something with the hands, or are they waiting?
- Is there a frame in which nothing at all moves? Then breath or gaze is missing.
