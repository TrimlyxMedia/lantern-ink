# Tests

Only results that were seen are written here, on 26 December 2026. What was not tested is named at the end.

## Computer A, without a graphics card
| | |
|---|---|
| System | Linux (Ubuntu) in a rented machine, 8 threads |
| Graphics card (`window.GPU`) | none, SwiftShader (software renderer) |
| Browser | Google Chrome 159 |
| Node, ffmpeg, Python | 22.23, 6.1, 3.13 with numpy 2.4 |

The project was made by `new` in an empty folder with a space in its name. Other programs used the same machine and slowed it down, so read the times as long ones.

| Command | Result | Time |
|---|---|---|
| `doctor --angle swiftshader` | a line for each program, the software renderer is marked `[CHECK]`, nothing was installed | 14 s |
| `new PROJECT` | the copy runs alone; a second time it is refused, because the folder is not empty | 1 s |
| `still PROJECT f8,f41,f70,f86 --full` | four right pictures, 1920x1080 | 258 s |
| `sheet PROJECT --every 0.5 --s .25 --ss 1` | one page with both shots | 21 s |
| `strip PROJECT f36 --n 12 --s .25 --ss 1` | twelve frames in a row | about 40 s |
| `check PROJECT` | only `[ok]` lines, 96 frames measured, no finding | 887 s |
| `video PROJECT --s .5 --ss 1` | 96 frames, 960x540 | 806 s |
| `mix PROJECT` | 10 cues, every one can be heard by its numbers, -16.0 LUFS, -1.6 dBTP | 4 s |
| `finish PROJECT` | `[ok]` for picture, frames, length, loudness and peak, and one `[CHECK]` line that says this film is a small one and not the delivery | 2 s |

Largest values of `check` for the start template: boot 0.8 mm away from the planks, hand 0.5 mm away from the handle, hand 0.6 mm inside it, fastest joint 59 mm in one frame (limit 60).

## Computer B, with a graphics card
Windows 10, NVIDIA GeForce RTX 4060 (d3d11), Google Chrome, Node 22.16, ffmpeg 9.1, Python 3.12. The computer was very busy during these runs, so they say little about the speed of the card.

| Command | Result | Time |
|---|---|---|
| `doctor` | only `[ok]` lines, the card is recognised | 79 s until the first picture |
| `sheet PROJECT --every 0.25` | 16 right pictures | 140 s |
| `check PROJECT` | 96 frames, no finding, the same largest values as on computer A | not measured |

These three runs used the start template shortly before its last small repairs (collar, hem, mouth, rain, lightning).

An interrupted `video` was tested on computer B with the software renderer and a simple test page of 288 frames: ended by force when 120 frames were ready, started again, and the result had all 288 frames, every one the right one.

## Pictures
| | |
|---|---|
| The same frame on Linux and on Windows, both with the software renderer | identical in every pixel |
| Frame 30 alone, and frame 30 drawn after frame 90 | identical |

## Own clips
| `tools/clips_from_glb.py` | Result |
|---|---|
| `IN.glb --list` | name and seconds of each animation |
| `OUT.json IN.glb "Walk_Loop=walk"` | a file with this one clip |

## Not tested
- `video` and `finish` with a graphics card in full size. How long a film takes there is therefore not known.
- Nobody has watched the start template as a moving film, and nobody has listened to its sounds.
- macOS, Edge, and a graphics card under Linux.
- A film of several minutes, and a body other than the keeper.
- An agent that follows `SKILL.md` from the first question to the delivery.
