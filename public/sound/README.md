# Apogee sound

Every sound here is IXORA's own. It was designed and approved on the IXORA sound listening board, versions 5 to 10, in December 2026.

| Folder | What | When it downloads |
|---|---|---|
| `launch/score.mp3` | Listen to Launch: the Stage 0 sequence with Precision gears, plus the score 2c·2. T−0 sits at 12.2 s. | When Listen to Launch is armed |
| `launch/seq.mp3` | The same sequence with no music (the "Machines only" setting). T−0 sits at 12.2 s. | When armed in that mode |
| `launch/ign.mp3` | Ignition only: turbopumps, ba-thump and the roar, for the liftoff of a watched launch. T−0 sits at 3.2 s. | At that liftoff |

## Made live, not from files

- The interface and event cues (`src/sound/engine.ts`, `voice()`): the IXORA cue set from the brand guidelines' Gestures & feedback board. Tick (a line or stop crossed), Press (a key confirms), On and Off, Done (a task finished; a launch watched; a pass that's up; a success), Arrival (launch day, Go, ten minutes out), Hold (a hold or a scrub), Error (something failed), Liftoff (T−0 only). They replaced the recorded "Thrown bolt" set and the stings on 19 Dec 2026; those files are in the git history.

- The globe's sand (`src/sound/sand.ts`) is built in the browser from filtered noise grains, so it needs no downloads.

## Sources and licences

- **Recordings** (machinery and interface): Kenney Impact Sounds, RPG Audio, UI Audio and Interface Sounds (kenney.nl, CC0), plus the VCSL ratchet (CC0). IXORA cut, layered and processed them. No credit is needed.
- **Orchestra** in the score: VSCO 2 Community Edition by Versilian Studios (CC0).
- **Synthesis and composition**: IXORA. The voice, sub, roar, stings and score are all original to IXORA.

The renders come from the board's own engine, run offline. The scripts and design notes are in the IXORA project docs (`ixora-brand/sound-board-v5.md` to `v10.md`).
