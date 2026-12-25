# Apogee

Launches and everything in orbit, live. A space tracker by IXORA.

## What's here

- **Now**: the next launch as a countdown (the fuse), the week ahead and what's overhead tonight.
- **Launches** opens at the ring: every launch that has a day stands on it as a silhouette, in the order they leave (`src/launch/ring/`; `order.js` decides who stands where, `Ring.js` holds the words). The list is one press away: one schedule for every provider, a mission page for each launch, Watch with calendar alerts. A device without WebGL 2 gets the list at once.
- **In orbit**: every active satellite on the globe, moved on the GPU. Tap one, or search by name or NORAD number, to fly to it and see its orbit.
- **The start** (`src/boot/`): `index.html` paints a closed bud on slate before anything has loaded; `start.js` loads the app behind it, then the IXORA flower wakes (a short film in `public/start`, made from the live 3D mark by `scripts/start-film/render.mjs`; the flat mark where a film can't play) and its light opens the app at the current tab. If the app needs longer, the flower stays awake. `?boot=0` skips it. `Loader.js` is the loader for everything inside the app: `waiting(host, 'Opening …')`, then `near()` and `done()`.
- **Explore** opens at the Gate: four halls (Rockets, Stations, Missions, Makers) to walk through, one thing in the light at a time (`src/explore/halls/`; the packed scenes are in `public/halls/` and are only fetched when Explore opens). The whole library stands in them: `library.js` sets out every rocket, station, mission and maker from the live data and the catalogue, so a new one gets its place, its outline and its words by itself. Texts written by hand are in `places.js`; silhouettes come from one library that Launches uses too (`src/silhouettes/`): drawn (`public/silhouettes`) or made from a rocket's sizes (`sizes.js`; add a line to `SPEC` when a new rocket deserves better than the plain one); `nature.js` sets out rocks, trees and people along the way; `engine.js` draws one stretch of walls again and again. A device without WebGL 2 gets the plain list instead. Behind the halls: vehicles (with the booster fleet and records), stations (crewed now, on the way, retired, on one timeline), missions and science (Artemis, constellations, deep space with live signal delay, Mars, observatories, Earth & Sun) and companies. Every rocket, booster, pad, station, programme and provider named anywhere in the app links to its page. Written content is in `src/explore/catalog.js`; how Launch Library names map to pages is in `src/explore/links.js`.

## Getting around

- **Search** (the lens, Ctrl/⌘ K or /) finds launches, all ~16,000 satellites, Explore pages, crew, pads, boosters and settings, with scope chips and typo tolerance (`src/search/engine.js`). It loads after first paint.
- **Navigation adapts to the screen**: a bottom bar on phones, a rail down the left from 600 px and on phones held sideways, doorway tabs in the header from 900 px.
- **Each tab remembers its place**; tapping the tab you're on goes back to its start and its top. A jump across tabs (a rocket from a mission page, a station from the globe) puts a "‹ back" chip in the header.
- **More** holds Appearance, Sound, Home location, Ambient view (on phones), Install and About & sources.

## Sound

Apogee has its own sounds, all made for IXORA. They're listed in `public/sound/README.md`.

- **Interface:** the IXORA cue set from the brand guidelines (Gestures & feedback): Tick, Press, On/Off, Done, Arrival, Hold, Error and Liftoff, one meaning each, made live from tones (nothing downloads). It starts after your first tap and follows the phone's silent switch. Each cue has its own short haptic pattern, under its own switch.
- **Events:** launch day begins, Go for launch, ten minutes out, holds and scrubs, liftoff, the outcome, the ISS pass and a craft acquired on the globe.
- **Listen to Launch:** on the launch-day card. It plays the Stage 0 sequence and its score on the real clock, so liftoff in the audio is the real T−0. It moves with the launch, stops on a hold, a scrub or when you open the webcast, and can play through silent mode for that launch only.
- **The globe:** a procedural sand voice (`src/sound/sand.ts`) runs on the particle shader's own timing. On loading, a far hiss gathers, rushes in, ticks as the points lock from the centre out, then hushes and settles as the planet prints. On a material change, the old surface crumbles, the sand swirls once round the planet and settles. Re-picking mid-flight brings a gust, never a restart. It's silent with reduced motion and makes nothing at rest.
- **Settings:** More → Sound. Master on/off and level, one switch per kind of sound, a sample of each, silent mode, mono audio and haptics.

The engine is `src/sound/engine.ts` and the cues are in `src/sound/cues.js`. Nothing loads until you tap. Launch audio (about 1 MB) downloads only when first needed, and the audio context sleeps 2.5 s after the last sound.

## Data

A scheduled GitHub Action rebuilds the site three times an hour (minutes 7, 27 and 47) with fresh data. Every run first runs the tests (`npm test`); a run that can't get real launches and orbits (from the source, its own cache or the live site's last copy) fails instead of deploying, so the site never shows sample data:

- Orbits: [CelesTrak](https://celestrak.org) GP data for all active satellites (OMM). Positions use SGP4 via [satellite.js](https://github.com/shashwatak/satellite-js) for a chosen craft; the swarm is moved on the GPU from the same elements.
- Launches, station crews and docked vehicles: [Launch Library 2](https://thespacedevs.com/llapi) by The Space Devs, three times an hour (crews hourly). Around a launch the app also asks Launch Library directly at set moments (90, 45, 20, 10 and 3 minutes before, and 1, 5 and 15 after; every 10 minutes during a hold; at most 8 times an hour), so holds and slips show sooner.
- Orbits refresh every 2 hours, CelesTrak's own update cycle.
- Passes over home: worked out in the browser with SGP4 from the user's location (asked once, rounded to about 1 km, kept on the device). Visible means the craft is sunlit while the sky is dark (Sun 6° or more below the horizon).

- Fleet (boosters and every active rocket's record): Launch Library 2, twice a day (`fleet.json`, two calls).
- Archive (every finished launch since 2000, one file per company, for flight replays on the globe): `data/archive/`. It is built backwards one page of 100 an hour until complete, then kept current from each run's recent results at no extra cost. Flights whose plan was never published replay on their rocket's typical profile (`src/launch/profiles.js`) and say so.

Company logos (`public/logo/`) are drawn in one colour as masks over the text colour (`src/explore/logos.js`). Companies without a supplied logo show a monogram; logos are never redrawn by hand.

Browsers otherwise never call these sources directly (only that one launch, only near T-0), which keeps Apogee within CelesTrak's one-download-per-update rule and Launch Library's free rate limit.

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
