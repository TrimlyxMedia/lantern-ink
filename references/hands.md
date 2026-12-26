# Hands and feet

**A contact is solved, never posed by eye.** The object is placed first. Then the program finds the joint angles that bring the real skin to its surface. A single still can hide a gap of several millimetres, a close view of the next frame shows it.

## Order
1. **Object.** Put it where the story needs it, with its swing.
2. **Feet and pelvis.** Planted feet first. The pelvis sinks until both ankles can reach their places.
3. **Shoulder and elbow.** The arm reaches for the wrist point. It never stretches further than 0.995 of its length. If the arm is straight, move the body or the object, not the hand.
4. **Wrist.** Turned to the object. 0.68 of the turn goes into the forearm, as in a real arm; otherwise the wrist looks wrung out.
5. **Fingers.** Closed around the object one after the other, the thumb last, on the other side.
6. **Pressure.** With the real skin, not with simple finger rods: each finger is turned until it presses in by at most about 1 mm. The rods alone hid 2 to 4 mm of skin inside the wood.
7. **Sleeve.** If the forearm drags its sleeve into the coat, turn or lift the forearm a little until it is clear, then settle the fingers again.

Every later change of root, spine or object makes the steps after it invalid. Solve again.

## Grips
| Grip | Use | Hint |
|---|---|---|
| `handle` | round wood, rail, tool | the angle of the hand around the handle: 0 degrees is palm on top, 30 rises with the forearm, minus 90 is a carried bag. The function takes radians |
| `lanternBail` | the wooden roll on the wire of a lantern | the hand keeps its angle, the lantern swings under it |
| `flatHand` | door, wall, window | palm first, fingers close to the surface, not pressed through |

These functions are in `engine/hands.js`, their options in `api.md`. For a hand that rests on the chest or on a table edge, search the forearm first, then settle the fingers.

- **Reaching:** the hand opens before it closes. In our film it opened over 6 frames, the thumb by 35 degrees and the fingers by 22 at the first joint, came down onto the handle from 107 mm above, and closed in 3 frames. Only then the object moved.
- **`handle`, `lanternBail` and `flatHand` may be called in every frame.** They fit the fingers once for each size of handle and carry this fit with the handle.
- **A solver of your own for another shape** needs solutions along the whole shot. In our film a wrist turned about 20 degrees, and a gap of 7 mm opened at the thumb when the grip was solved only on the first frame. Solve every 6 frames, or on every frame while the hand turns, begin each solution with the one before, and bake the result before the first frame is drawn. Then a frame is still a pure function of time.
- Use the same surface normals for solving and for measuring. Two different sets disagreed by 2 to 3 mm.

## Feet
- A planted foot stands on the real ground: heel, ball and toe within 0 to 2 mm, with at most 5 mm of drift while it carries weight. In our first film one boot was 105 mm inside a rock and the other floated 64 mm above it. Nobody saw it in the stills.
- Plan the footprints as places in the world. Only the swinging foot moves between two of them.
- With uneven ground, ask the ground for its height at each footprint, not at the middle of the body.

## Check
```
node SKILL_DIR/scripts/film.mjs check PROJECT
node SKILL_DIR/scripts/film.mjs still PROJECT f80 --full --q "c=RightHand&az=20&d=.55"
```
`check` measures every frame. Its limits: gap and slip of the feet 5 mm, gap of the hands 5 mm, skin inside an object 1.5 mm, 60 mm per frame for any joint inside one shot. Each `[CHECK]` line names the frame. A fast movement such as a swinging foot in a run may be right; look at it with `strip`, and say in your report why you leave it.

`c` names the bone, `az` and `el` turn the camera around it in degrees, `d` is the distance in metres. Look at each contact from two sides and at three moments: when it begins, in the middle, when it ends.

For comparison: over 486 sampled frames our finished film had 0.023 to 1.976 mm between sole and floor, at most 1.633 mm of drift and contacts planned 1 mm deep at most.

## Common faults
| What you see | Cause | Cure |
|---|---|---|
| The object floats in an open hand | grip posed by eye | solve it |
| Thumb and fingers go into each other | thumb closed first | fingers, then thumb |
| Elbow points into the body | wrong pole direction | give the arm a pole beside and below the elbow |
| Hand black above the lantern | its own light is below it | a little self-light for that shot, see `light.md` |
| Fingers tremble in a held grip | solved anew in each frame by your own solver | begin with the last solution, blend between solved frames |
| Feet slide in a walk | body moves faster than the clip | move the body by the travel of the clip, or lock the footprints |
| Sleeve inside the coat | forearm too close to the chest | small search of turn and lift |
