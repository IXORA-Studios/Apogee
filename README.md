# Apogee

Launches and everything in orbit, live. A space tracker by IXORA.

## What's here

- **Now**: the next launch as a countdown (the fuse), the week ahead and what's overhead tonight.
- **In orbit**: every active satellite on the globe, moved on the GPU. Tap one, or search by name or NORAD number, to fly to it and see its orbit.

## Data

A scheduled GitHub Action rebuilds the site every 3 hours with fresh data:

- Orbits: [CelesTrak](https://celestrak.org) GP data for all active satellites (OMM). Positions use SGP4 via [satellite.js](https://github.com/shashwatak/satellite-js) for a chosen craft; the swarm is moved on the GPU from the same elements.
- Launches: [Launch Library 2](https://thespacedevs.com/llapi) by The Space Devs.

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
