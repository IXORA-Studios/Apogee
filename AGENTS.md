# AGENTS.md: how to work on Apogee

For any AI coding agent working in this repository (Gemini in Antigravity, Claude, or another). Read it before you
change anything. If a task asks for something this file forbids, stop and say so in your reply instead of doing it.

## What Apogee is

A space tracker by IXORA, a design studio: launches, everything in orbit, and the companies and vehicles behind them.
It is a static web app (PWA) on GitHub Pages: https://ixora-studios.github.io/Apogee/

- Stack: Vite 8, TypeScript, Preact with `htm` templates, Vitest 5 (+ happy-dom for DOM tests).
- Data: a GitHub Action (`.github/workflows/deploy.yml`) runs `scripts/fetch-data.mjs` three times an hour and rebuilds
  the site. Browsers read the files it writes (`data/*.json`); near a launch the page also asks Launch Library directly.
- No AI runs inside the app. Nothing in Apogee calls a model.

## Commands

```sh
npm install
npm run data -- --fixture   # made-up but realistic data, to work offline (never hit the real APIs while developing)
npm run dev                 # local server
npm test                    # vitest run; CI runs this before every deploy
npm run build               # tsc --noEmit && vite build
```

A change is not done until `npm test` and `npm run build` both pass.

## Where things are

| Path | What |
|---|---|
| `src/proto/logic.js` | the app's lifecycle; its methods are mixed in from the files beside it |
| `src/proto/routes.js` `settings.js` `light.js` `planet.js` `globe.js` `globe-shaders.js` `render.js` `shared.js` | the app's methods, by surface (`Object.assign(Logic.prototype, …)`) |
| `src/proto/template.js` | the page markup (htm) |
| `src/proto/html.js` | the shared `html` tag (`htm` bound to Preact) |
| `src/proto/limbfx.js` | I1 on the Now planet: the gather when Apogee opens, and the turn to a new pad |
| `src/proto/rockets.js` | the rocket silhouettes in Now's next-up slice |
| `public/styles.css`, `public/launches.css`, `public/explore.css` | styles |
| `src/sky/launches.ts` | the launch feed, live polling near T-0, slips and scrubs |
| `src/launch/` | launch day, flight paths, the telemetry estimate, packing Launch Library data |
| `src/close/` | the 3D close view (WebGL2): Starbase, Starship, the flight |
| `src/sound/` | the sound engine and cues |
| `src/keep/` | what a person keeps and the nights they were there (`store.ts`), when a launch becomes a night (`nights.ts`), the copies (`copy.ts`), the key, a night's plate (`plate.js`: its layout is a fixed format, see the top of the file); on the device only, never in a report |
| `src/explore/halls/wing.js` | how the wing is set out; it stands in the Makers hall's scene |
| `src/report.ts`, `relay/` | crash reports and feedback (privacy rules below) |
| `test/` | tests |
| `docs/` | audit logs and notes |

## Hard rules

**Git**
- Never push to `main`. Work on a branch named `feat/…`, `fix/…` or `docs/…`, push it, and open a pull request.
  The repository owner reviews and merges every PR.
- No force-push, no history rewrites, no deleting branches you didn't create.
- One topic per PR. The PR description says what changed, why, and how you checked it, in plain English.

**Credit and privacy**
- IXORA is the author of everything. No real person's name goes in any file, commit, comment, licence or product.
- Never read, copy or commit secrets: no tokens, keys, `.env` files, OAuth client secrets. Only the public OAuth
  client ID may appear in code. A Launch Library key, if there ever is one, lives in repo Secrets as `LL2_TOKEN`.
- Crash reports and feedback (`src/report.ts`, `relay/`) must never carry user information: no location or home, watch
  list, kept things or nights, searches, typed text, settings or identifiers. Keep the scrubbing and its tests intact.

**Sources**
- Launch Library 2 (free tier: about 15 requests an hour per IP) and CelesTrak (one download per update). Never add
  calls from loops, tests or every render. Tests use fixtures or mocks, never the network.
- telemetry.starshipspaceprogram.com is reference only: no copying, no scraping.
- EOX imagery needs its CC BY 4.0 credit wherever it is shown.

**Design**
- Apogee's look is decided by the repository owner from numbered options on the options canvas. Agents other than
  Claude don't make visual design decisions: no new colours, layouts, type, motion or materials. If a task can't be
  done without one, stop and write in the PR which choice is needed.
- Plain fixes (bugs, performance, accessibility that keeps the look) can go straight into a PR.
- Keep it cheap on power: no new per-frame work, no polling loops; drop an effect rather than ship it expensive.

**Checks before a PR**
- `npm test` and `npm run build` pass.
- If anything visible changed: look at it at 390, 768 and 1280 px wide, light and dark, with no console errors.
- Say what you checked in the PR.

## Code gotchas

- In `htm` templates write `<br/>`, never `<br>`.
- Many lines are long one-liners. A `// comment` at the end of one swallows the rest of the line: use `/* … */`.
- The DOM tests need `// @vitest-environment happy-dom` at the top of the file.
- Light mode is first; check dark too. Text colours come from the CSS variables (`--ink`, `--ink2`, `--q`), not hex.
- Time-based screens: use the `?scenario=` test states (`final`, `hold`) or a frozen clock in tests, not the real time.

## When you finish

Push the branch, open the PR, and reply with its link and a short list of what changed and what you checked. If
something was left undone or you weren't sure, say so plainly.
