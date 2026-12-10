# Apogee

Launches and everything in orbit, live. A space tracker by IXORA.

## What's here

- **Now**: the next launch as a countdown (the fuse), the week ahead and what's overhead tonight.
- **In orbit**: every active satellite on the globe, moved on the GPU. Tap one, or search by name or NORAD number, to fly to it and see its orbit.

## Sound

Apogee has its own sounds, all made for IXORA. They're listed in `public/sound/README.md`.

- **Interface:** set "Thrown bolt". It's quiet and on by default. It starts after your first tap and follows the phone's silent switch.
- **Events:** launch day begins, Go for launch, ten minutes out, holds and scrubs, liftoff, the outcome, the ISS pass and a craft acquired on the globe.
- **Listen to Launch:** on the launch-day card. It plays the Stage 0 sequence and its score on the real clock, so liftoff in the audio is the real T−0. It moves with the launch, stops on a hold, a scrub or when you open the webcast, and can play through silent mode for that launch only.
- **The globe:** a procedural sand voice (`src/sound/sand.ts`) runs on the particle shader's own timing. On loading, a far hiss gathers, rushes in, ticks as the points lock from the centre out, then hushes and settles as the planet prints. On a material change, the old surface crumbles, the sand swirls once round the planet and settles. Re-picking mid-flight brings a gust, never a restart. It's silent with reduced motion and makes nothing at rest.
- **Settings:** More → Sound. Master on/off and level, one switch per kind of sound, a sample of each, silent mode, mono audio and haptics.

The engine is `src/sound/engine.ts` and the cues are in `src/sound/cues.js`. Nothing loads until you tap. Launch audio (about 1 MB) and the stings download only when first needed, and the audio context sleeps 2.5 s after the last sound.

## Data

A scheduled GitHub Action rebuilds the site every hour with fresh data:

- Orbits: [CelesTrak](https://celestrak.org) GP data for all active satellites (OMM). Positions use SGP4 via [satellite.js](https://github.com/shashwatak/satellite-js) for a chosen craft; the swarm is moved on the GPU from the same elements.
- Launches, station crews and docked vehicles: [Launch Library 2](https://thespacedevs.com/llapi) by The Space Devs, every hour. In the last two hours before a launch the app also asks Launch Library directly every 5 minutes, so holds and slips show quickly.
- Orbits refresh every 2 hours, CelesTrak's own update cycle.
- Passes over home: worked out in the browser with SGP4 from the user's location (asked once, rounded to about 1 km, kept on the device). Visible means the craft is sunlit while the sky is dark (Sun 6° or more below the horizon).

Browsers never call these sources directly, which keeps Apogee within CelesTrak's one-download-per-update rule and Launch Library's free rate limit.

Earth imagery: NASA Blue Marble and Black Marble (public domain).

## Develop

```sh
npm install
npm run data -- --fixture   # made-up but realistic data, for working offline
npm run dev
```

`npm run data` (no flag) fetches the real data. Test states for the Now page: `?scenario=final` (Final hour), `?scenario=hold`, `?dark=1`, `#orbit`.

## Deploy

GitHub Pages, from the `Deploy` workflow. In the repository settings, set Pages → Source to **GitHub Actions**.

## Install

Open https://ixora-studios.github.io/Apogee/?install in Chrome or Edge and press **Install Apogee** (or use the install icon in the address bar). On iPhone or iPad: Safari → Share → Add to Home Screen.

Installed or not, Apogee updates itself: a service worker checks for a new deploy when the app opens, every 30 minutes and when the connection returns, downloads it in the background, and swaps it in the next time the window is hidden or idle. It also opens offline with the last data it saw.
