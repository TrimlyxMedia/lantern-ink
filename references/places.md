# Places

## A place is made of used things
Build from the parts in `engine/places.js`: `plank`, `post`, `logWall`, `rope`, `crate`, `straw`, `lantern`, `sky`, `bolt`, `rain`, `breath`, `dust`, `smoke`, `halo`, and the paints `wood`, `paint` and `puddles`. `api.md` lists their arguments. Then add what tells who lives there: a coat on a hook, oil cans, a repaired board, a cup.

- A picture needs 8 to 10 used things that can still be recognised behind the blur.
- We asked for at least 25 separate objects in a room and 10 in a yard, because every camera sees only some of them.
- On a way into the dark place at least eight things that the light finds one after the other. Write down for each the frame at which the light reaches it. In our film six of them came at frames 762, 789, 795, 837, 855 and 888.
- Things stand on something. No floating shelf, no table that touches only one leg.
- Parts fit together at the start. A broken pane begins as one pane whose pieces share their edges, then it falls.

## Readable shapes in the middle distance
The background goes through a brush filter of about 6 to 8 pixels and through a blur. So:
- Large simple shapes with a clear outline: a door frame, a wheel, a boat, a barrel.
- One or two of them stay sharp. See `style.md` for the values of `bgBlur` and `dof`.
- Light against dark: a thing is seen when its edge meets another tone. Move the lamp or the thing until it does.
- Keep things off the outline of the head, and out of the colour of the main character.

## Materials in this style
- **Wood:** boards with different widths, a few long grain strokes, darker gaps, one or two knots. Behind a face the grain is about a third weaker. Not every board needs grain.
- **Stone:** two tones, marks at different places. The same dark spot in the middle of every stone reads as a pattern. Leave half of the stones clean.
- **Metal:** dull, two tones, rust only at rim and seam.
- **Straw:** drawn clumps and single stalks as real shapes, not as a picture on the floor. Denser near the walls, trodden flat where people walk.
- **Rope and chain:** thick enough to be read. A thin rope is lost in the brush filter.
- **Wetness:** a darker base and a broken, narrow highlight that follows the lamp. Puddles show the lamp as a warm spot, and rings where drops hit.
- Scale the paint pattern with the object. Blotches of one size on bread, bowl and stone show that one noise was used for everything.

## Rain
Rain with the same stroke at every distance looks like a layer over the picture. Three depths:

| Depth | Share of the strokes | Width | Length | Movement per frame |
|---|---:|---:|---:|---:|
| near | 6 % | 5.7 px | 260 px | 441 px |
| middle | 33 % | 2.6 px | 122 px | 231 px |
| far | 61 % | 1.2 px | 64 px | 124 px |

Measured in one shot of our film. With the names of this package the call is `rain(engine, { count: 1750, box: [10,7,11], velocity: [-2.6,-12,-5.6], seed: 220, opacity: .32, length: .318 })`.
- Useful range: opacity 0.28 to 0.36, length 0.28 to 0.36 m.
- Broad strokes fade out within 15.7 cm of the head, so that no white line crosses the face.
- Wind stays the same within a shot. The direction of the drops differs by at most 2 degrees.
- Rain hits something: splashes on the roof edge, on the step, on the shoulders.
- Behind a window or a door only a small box of rain is needed.

## Breath, dust, smoke, steam
Broad, soft and faint. Steam as thin hard lines looks like strings: make it wider, use half as many wisps, let it fade at the top. Breath comes from the mouth, once per breath, and moves with the wind. 107 dust points in the light of the lantern were enough for a barn.

## Movement in a place
A door moves with at most 25 degrees per second unless somebody pushes it hard, and it never goes through the wall. Leave a free way with a radius of 0.45 m wherever a person walks.

## Budgets
| What | Limit |
|---|---|
| Triangles in one shot | 350,000. Our shots had 57,718 to 290,328 |
| One texture | 1 MB |
| New full-size render pass | none |

Repeat parts with instances. Build once, before the first frame. `at(t)` only moves things.

## Shape of a place module
```js
export function room(options) {
  const bg = new THREE.Group();   // painted background
  const fg = new THREE.Group();   // inked: what people touch
  const P  = { hook: [.55, 1.45, -1.86] };   // named places, metres
  const at = t => { /* moves what moves, only from t */ };
  return { bg, fg, at, P };
}
```
Metres, Y up, floor at y = 0. Everybody who needs the hook asks for `P.hook`. Nobody writes its numbers a second time.
