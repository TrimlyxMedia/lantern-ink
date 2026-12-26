# lantern-ink (free agent skill by Argonova)

A skill for coding agents that makes short story films in an inked, painted comic look in 3D. Everything is drawn by code with three.js, without an image model and without a video model.

![Frames of the start template, drawn by the skill](docs/preview.jpg)

## What you get
- **A renderer** for this one look: ink lines of uneven thickness, two to three paint tones with a crisp shadow edge, a painted background, shadows, rain, breath, lightning.
- **A character** that walks, looks, breathes and holds things: an old keeper in an oilskin coat, with 15 movements and nine expressions. Colours, posture and face can be changed. It is the only body in this version.
- **Light rigs** for typical night shots, and parts for places: planks, posts, rope, crates, straw, puddles, rain, sky.
- **A start template** with two short shots: the keeper walks along a plank path in the rain, then lifts the lantern beside her face. Your film begins as a copy of it.
- **Ten sounds**, and commands for stills, contact sheets, checking hands and feet, rendering, mixing and finishing.
- **The working method**: ten short documents with the numbers and mistakes of a finished film of 52 seconds.

## Install
**1. Get the files.** One command, for your program:
```
git clone https://github.com/TrimlyxMedia/lantern-ink ~/.claude/skills/lantern-ink      Claude Code
git clone https://github.com/TrimlyxMedia/lantern-ink ~/.agents/skills/lantern-ink      Codex
```
On Windows the folder is `.claude\skills\lantern-ink` or `.agents\skills\lantern-ink` in your user folder. `SKILL.md` must be directly inside it.

**2. Start your program again.**

**3. Ask for a film.** For example:
> Use the lantern-ink skill. I want 15 seconds: an old woman goes down into a cellar with a lantern because something is knocking. It is only an empty barrel that rolls against the wall.

The agent asks up to four short questions, shows a shot table and waits for your yes. Then it builds, shows you pictures, changes what you want changed, and renders.

Other agents that read the open Agent Skills format can use the same folder.

## Look at it without an agent
```
node scripts/film.mjs doctor
node scripts/film.mjs new my-film
node scripts/film.mjs sheet my-film
node scripts/film.mjs video my-film
node scripts/film.mjs mix my-film
node scripts/film.mjs finish my-film
```

## What the computer needs
- Node.js 20 or newer. No npm packages.
- Chrome or Edge.
- ffmpeg and ffprobe.
- Python with numpy, for the sound.
- A graphics card. Without one single pictures work, but a whole film takes very long.
- 5 GB of free disk space.

`doctor` checks all of this and installs nothing.

Which systems and how fast: see [TEST.md](TEST.md).

## What it cannot do
- No speech with moving lips.
- One body only: a grey-haired woman in a long coat. No man, no child, no other clothes, and no tool to build them.
- No crowds, no animals as ready parts, no fights.
- No realistic people. The style lives from night and one lamp, not from bright day.
- The agent cannot hear the sound that it mixes. You have to listen.
- A good film takes hours of looking and repairing. The render is the short part.

## Licences
The code is MIT, also the coat, the hair and the painted face of the keeper. three.js is MIT. The base body, the movements and the sounds are CC0. Everything is listed in [LICENSES/CREDITS.md](LICENSES/CREDITS.md). The films you make are yours.

---
Made by Argonova, https://argonova.app
