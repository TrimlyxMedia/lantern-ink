# Sound

**You cannot hear.** Choose recordings by name, description and measurement, and say this to the user at delivery. The first sound of our film passed its measurements, and the person who listened to it called it very bad. We built a second one from real recordings, one for each event.

## The cue list
All sounds are in `sound/cues.json`. Frames, not seconds.
```json
{ "music": { "file": "sound/tension.ogg", "gain_db": -10 },
  "cues": [
    { "name": "thunder", "file": "thunder", "frame": 52, "gain_db": 0, "pan": 0, "note": "after the flash at frame 40" },
    { "name": "rain",  "file": "rain", "frame": 0, "gain_db": -20, "loop": true, "fade_in": 3.75 }
  ] }
```
A plain list of cues without music is allowed too. `gain_db` 0 is as loud as a strong effect, whatever the level of the recording. Steps lie at about -8, rain and wind at about -20. The first audible part of the recording falls on the frame.

Write the list from the picture: go through `strip` pictures and note the frame at which the foot lands, the latch opens, the drop falls. A sound may be at most 1 frame away from its picture.

## Bed and events
- **Bed:** what is always there in this place, for example rain and wind. It changes exactly on the cut. Inside, rain is dull and has little above 3 kHz. Outside it is wide.
- **Events:** what somebody does or what tells the story. At most two recordings on top of each other for one event.
- Let rain begin like rain. As a hard start it sounded like a switch; a fade over about 90 frames, 3.75 seconds, was the correction.
- The same recording is used once. A repeated creak is recognised at once. `mix` refuses it unless you write `"again": true`. Steps take turns between several recordings and differ by 1 to 3 dB.
- Distance: quieter, duller and with less close detail. Not only quieter.
- `pan` follows the place in the picture.

## Levels
| What | Our film | What the commands check |
|---|---|---|
| Whole film | -16 LUFS, 1 more or less | `mix` aims at about -16 LUFS |
| Highest peak | at most -1.6 dBTP | `mix` stays at or below -1.5 dBTP |
| An event against the bed | at least 8 dB above it in its strongest octave during the first 150 ms | `mix` warns below 3 dB in its band |
| The same on a telephone, without everything below 300 Hz | at least 6 dB | not checked |
| Loudest moment against the loudest thunder | at least 5 LU above | not checked |
| Limiter | reduces at most 3 dB | `mix` prints how much it takes away |

Make a film loud by the level of each sound, not by pressing everything at the end. Our first mix was pressed by up to 14 dB and everything had the same size.

## Music
- Tension music is a separate file. It must be yours to use: made by yourself, or with a licence that allows this film. This skill contains none.
- It may begin late. A low, thin tone that slowly gets nearer is enough.
- **It stops completely before the scare**, at the moment when the person notices something. It comes back once, with the loud moment, or not at all.
- Under foreground sounds the music went down by 2 to 5 dB in our film, within 30 ms, and came back over 400 ms.

## Silence before the scare
Silence is not a hole. If everything is cut, the listener thinks that the player has stopped.
- Our hold before the scream was 21.40 LU below what came before. The plan was 18 to 25 dB.
- In it: a very faint room, two single small sounds and one breath in. Nothing else.
- A quiet event in it must stand at least 12 dB above the room.
- Then the loud moment, the only one in the film.

## Choosing a recording without hearing it
1. Read name, description and licence. Take only sounds whose licence you can show.
2. Compare at least three for every important event: length, time until the loudest point, noise in the pauses, where most of the energy lies, clipping.
3. Draw waveform and spectrogram and look at them. A hard broad click where a soft thing should be is wrong. So is a second event or a voice.
4. Cut 2 to 5 ms before the beginning, never into it.
5. Ask of each second: would somebody who hears only this second say what it is? If not, replace it or leave it out.

## What to ask the user to listen for
Give a short list of places with the second and what should be heard there, first on the telephone, then with headphones, without turning the volume up before the scare. We gave eight places. Good candidates: the first step, the door, thunder after lightning, the quiet hold, the loud moment, the end.
