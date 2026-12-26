# Style: ink and paint in 3D

The numbers come from our finished film of 52 seconds (1920x1080, 24 frames per second, drawn with `s=1&ss=2`). They are a starting point, not a law. Where `engine/` says something else, the code is right.

## What makes the look
1. **Two layers.** The background scene goes through a brush filter and a depth blur. The figure scene stays sharp and gets the ink. This split alone gives most of the impression of a figure drawn over a painted set. Put people and everything they touch into the figure scene, walls, ground and sky into the background scene.
2. **Two to three tones per surface with one crisp shadow edge.** No smooth gradients, no photographic textures.
3. **Black lines of uneven thickness.** Never one thickness everywhere.
4. **Few inner lines, well placed.** A fold where the elbow bends says more than ten lines spread over the sleeve.

Each layer writes three pictures: colour; normal, depth and ink weight; object number and crease line. The object number (`id`) matters: a line appears where two numbers meet. Give every lock of hair, every garment part and every prop its own number.

## Three kinds of lines
Edge detection alone looks like a technical drawing. The style needs all three kinds:

| Kind | How it is made | Values |
|---|---|---|
| Outline | found from jumps in depth and object number | search from 0.6 to 4 pixels; ink width 1.5 as the standard, 1.55 to 1.73 in our film; slow noise makes the width vary between 0.7 and 1.3 of that |
| Drawn stroke | a thin tapered ribbon glued to skin or cloth, moved by the same bones: lids, brows, nose, mouth, folds | drawn 4.5 mm nearer to the camera than the surface it lies on, so that it never sinks in |
| Lock line | runs between locks of hair that carry their own numbers | tapers towards the tip |

- Lines get thinner with distance. The width is multiplied by 3.2 divided by the distance in metres, held between 0.32 and 1.25.
- Background objects get lines only if they ask for it, at 75 percent.
- The ink is a very dark brown, not black, and takes at least 35 percent of the colour below it. This is why the lines belong to the painting.
- **The mouth needs two strokes**, one on the upper lip and one on the lower. A single stroke tied to both lips looks like black teeth when the mouth opens.
- When a face takes less than 16 percent of the picture height, thin the ink from 1.73 to 1.55 on the way down to 10 percent. Otherwise the lines cover the face.

## The shadow edge
- Aim for 3 to 5 pixels at full size. In our first film the edge on cloth was 7.3 pixels wide and the coat looked soft; a drawn film of this kind that we measured had 2.9.
- Look at the edge in a full-size picture: there must be two flat areas with a clear border, not a slope.
- A third, brighter step exists but is weak: 14 percent of the main light. More makes plastic.
- The main light comes from the side. A light from the front wipes out the drawing.
- Light on a figure is limited to 0.96 of white, on the background to 1.08. Skin without colour looks burnt.

## Brush and background
- Brush size (`kuw`): 6, in dark interiors 7. Anything smaller than about 6 to 8 pixels disappears in it, so think in shapes there, not in details.
- Background blur (`bgBlur`): 4 to 5 in rooms. Strength by depth (`dof`): 0.37 in rooms, 0.56 for a close face, 0.43 elsewhere.
- The light rigs of this package already set these fields: brush 6, in dark interiors 6.5, `dof` 0.47, the blur of the rig, and an ink width of 1.73 that goes down to 1.55 when the face is small. For that `rig` needs `actor` and `camera`. Change them only when a picture asks for it.
- Too much blur was one of our worst faults: the middle distance kept 0.9 percent edge pixels, against 34.4 percent in the picture we compared it with. One or two things there must keep clear edges: a table edge, a post, a door frame.
- Paper grain changes 12 times per second and is weak (0.05). Corners get darker: 0.42, in dark interiors 0.48.
- A soft change of brightness behind the figure (`separation`) may help an outline. The engine limits it to 0.25; stay within 0.1.

## Where the detail belongs
| Place | Detail |
|---|---|
| Face and hands | most lines, clearest light |
| Coat | seams, one or two folds that react to the elbow, a short dark accent under cuff and collar |
| Middle distance | one or two readable objects |
| Wall behind a face | grain about a third weaker than elsewhere |
| Props below 0.5 m | paint pattern scaled to the object, half the contrast |
| Repeated parts such as stones or boards | marks at different places and sizes, half of the parts clean |

Keep the colour of the main character for the main character. A bright red strap on a post read as a snake.

## Hair
Three layers: the shape of the lock; brush streaks along the lock in two sizes with 30 percent difference in tone; ink lines that also begin at the hairline. Without the streaks grey hair looks like a shower cap. One broad light area goes over several neighbouring locks. A separate shine on every lock looks like plastic strips.

## Cloth
The skirt of the coat is lifted off the thighs in every frame by relaxing its points: 34 rounds at strength 0.85, then 14 rounds that iron the crease. It is computed from the pose of that frame only. One hard push in the shader tore the front open.

## Rules for the painting code
- Anchor every painted mark to the object (`vO`, `vUv`), never to the screen. Screen patterns swim over cloth and hair as soon as something moves.
- Never feed `atan(y, x)` into noise: it leaves a straight seam behind the object. Use the direction as a vector.
- Chance comes from the seeded `rng()` only. The same second must give the same picture in any order.
- Your `frag` text is pasted into the main function of the shader. A local name such as `rim`, `light`, `line`, `glow`, `shade`, `lit`, `col`, `id`, `n`, `d`, `w`, `L` or `V` collides with an existing one. The object is then not drawn and nothing stops. Use unusual names and read the messages that `still` and `sheet` print.

## Faults and cures
| What you see | Cause | Cure |
|---|---|---|
| Looks like a technical drawing | only outlines | add drawn strokes, let the width vary |
| Looks like plastic | soft shadow edge, too many tones | narrower edge, two flat areas |
| Animal-hide or camouflage pattern on metal | paint noise too large and too strong | one dull base, two tones, rust only at rim and seam |
| Bread looks like raw meat | marbled noise with glow | matte crust, pale cuts, no glow |
| Steam looks like strings | thin hard lines | wide soft wisps, half as many, faint |
| A pocket line closes to a dot and opens again | the stroke collapses in the fold | shorten and taper the stroke |
| Dotted vertical hairlines on a pale body | mesh seams drawn as ink | join the points of the seam or lower its ink weight |
| Everything behind the figure is mush | blur and brush too strong | `bgBlur` 4, smaller `dof`, one clear object |
