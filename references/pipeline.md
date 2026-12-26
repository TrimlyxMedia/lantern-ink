# Working order, helpers, checking

## The order
1. **Story and shot table.** Nothing is drawn before the user says yes.
2. **One binding plan.** Places with sizes and axes, names of modules, shots with frame numbers, the light of each shot. In it is everything that two people need to know from each other.
3. **Film with stand-ins.** Simple boxes with the right names, sizes and anchor points. Cameras, cuts and times work before the first real wall exists.
4. **Places and light**, as stills.
5. **Characters and acting.**
6. **Contacts.** Hands and feet are solved last, because every change before it moves them.
7. **Whole film as a sheet.** Repair, again.
8. **Render, sound, finish.**

## How long our film took
Measured once, for one film: 52 seconds, 1248 frames, 16 shots, two places inside and one outside, two bodies.

| What | Time |
|---|---|
| The picture, from the plan to the last frame | about six hours |
| of this, waiting because the computer was busy with other work | 1.5 to 2 hours |
| Drawing the final 1248 frames | 8 to 9 minutes |

The computer had a processor with 8 threads and a graphics card of the middle class, and it did other work at the same time. Several helpers worked side by side. Your film will take a different time. Tell the user what you measure on this computer: `video` shows frames per second and the remaining time.

The long part is not drawing. It is looking and repairing.

## Dividing the work among helpers
Use helpers only if your program offers them and the user agrees to the cost. For a film of a few shots work alone.

A division that worked for us, one file or a small group for each:
| Part | Gives |
|---|---|
| light | the rigs of all shots |
| place outside | `bg`, `fg`, `at(t)`, `P`, `ground(x, z)` |
| place inside | the same |
| clothes, face and hands of a figure | body, grips |
| film | cameras, acting, stand-ins, `checkAt` |
| sound | `sound/cues.json` |

Rules:
- **Fixed names.** The plan lists file, exported name and what comes back. Nobody renames.
- **One folder per helper.** Each writes only there. One of you, the one who talks to the user, joins the parts.
- Only one draws with the graphics card at a time.
- The parts are joined early, with stand-ins for what is missing.
- **Look at real pictures before you accept anything.** A helper usually cannot see the finished renderer.
- **A report is not proof.** Our first light module reported all its targets as met, with numbers. The rendered pictures had rings on every face, and we refused it. The numbers had been calculated beside the renderer, not taken from its pictures.
- Send faults back as a list: frame, what is seen, what it should be. Not "make it better".

## A task sheet for a helper
```
Task: <one sentence>
Read first: <plan>, <list of known faults>, <files with the interfaces>
Write only in: <folder>
Give back: <file>, exports <names>, returns <shape>, units metres and seconds
Rules: everything depends only on film time t. No random function, no clock, no memory of the last frame.
       Nothing passes through anything, floats, pops or flickers.
       At most <n> triangles. No new full-size pass. No text or picture from other people's films.
Must be true at the end:
  1. <can be measured: "each planted foot at most 5 mm from the ground">
  2. <can be seen: "at frame 30 a viewer says at once: a fence">
Check yourself: load every module in Node, call all frames, draw silhouettes with a simple projection.
Leave behind: LOOK.txt (up to 14 lines: address | seconds | what to check) and NOTES.md
Report: each point met, not met, or cannot be judged without a picture. An honest "not met" is fine.
```

## Commands while you work
| Question | Command |
|---|---|
| How does one moment look? | `still PROJECT 2.5 --full` |
| How does the film flow? | `sheet PROJECT --every 0.5` |
| Is this movement right? | `strip PROJECT 2.5 --n 12` |
| Do hands and feet hold? | `check PROJECT` |
| From the side, from above? | `still PROJECT 2.5 --q "v=side"`, `--q "v=top"` |
| One hand from close by? | `still PROJECT f80 --q "c=LeftHand&az=20&d=.55"` |

`still` without `--full` and `sheet` draw faster and rougher. `--s` is the size of the picture (1 is full, 0.5 is half), `--ss` how finely it is drawn inside; without a graphics card take `--s 0.25 --ss 1` for looking. Judge lines only with `--full`.

## Checklist for one picture
1. In one second: what is it, who is it, where do I look first?
2. Is the face the brightest or second brightest area after the flame? Can I see both eyes with a highlight?
3. Two flat areas with a clear border on skin and cloth?
4. Do the lines vary in width? Does any line look like a wire?
5. Does something float, stick in something else or stand on nothing?
6. Is a hand around the thing or beside it?
7. Can I name two things in the middle distance?
8. Is the dark part blue with form, or just missing?
9. Does something look like a thing it is not: a strap like a snake, bread like meat?
10. Is the head cut? Does a beam grow out of it?

## Checklist for movement
1. Eyes before head, head before body, loose things last?
2. Does one frame jump? Compare neighbours in `strip`.
3. Do feet slide?
4. Does a pattern swim over cloth, wall or hair?
5. Does the light change without a reason that can be seen?
6. Is there a moment without any life?

## Checklist for the finished file
`finish` prints `[ok]` or `[FAIL]` for size, frames, length, loudness and peak, and makes a sheet from the finished file. Look at that sheet, not at an earlier one. The file is what the user gets.

## Changing something the user already likes
The delivered version is the base. Compare old and new side by side before you replace a face, a coat or a light. We once reshaped a face to come closer to an example, and it was turned down beside the version that was already liked.
