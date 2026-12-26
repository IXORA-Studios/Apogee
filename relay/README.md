# Apogee report relay

The app files bug reports and feedback as GitHub issues on this repository through this small worker. The worker
holds the only GitHub token; the web page never sees it.

It is also the app's clock: every 10 minutes it starts the data job on GitHub, whose own schedule runs hours late.

## What it accepts

Exactly two shapes, checked field by field (`validate()` in `worker.js`), under 16 KB, from the app's own origin:

- **bug**: the error message and stack (the worker computes the crash fingerprint itself from the cleaned message and
  stack and ignores any sent `fp`), the page section (`now`, `launch`, `explore/vehicle`…; unknown pages become
  `other`, empty stays empty), the last 25 things that happened by the names of the controls (`button.nsk "Later launch"`,
  `page orbit`), and a coarse device line (`Safari 18 · iOS · phone`).
- **feedback**: a topic (bug, idea, other), the text the person typed, the page section, and the device line only if
  they ticked "include app details".

Both shapes require a valid `at` timestamp within 30 days before and 1 day after now, and reject a `build` that is
present but malformed.

It never reads, logs or forwards IP addresses or other headers, scrubs everything again (emails, phone numbers,
coordinates, UUIDs, URLs — `<link>` in feedback, `assets/<file>:line:col` or `<url>` in crashes — and quoted strings
in crash messages/stacks), escapes Markdown link/image characters and HTML comments in feedback, and persists nothing
(it keeps only an in-memory 24 h feedback content hash map and per-minute rate-limit fallback windows: 5/min for
feedback, 10/min for crashes, below the shared 30/min limit). The same crash again adds a one-line comment to its open
`auto-report` issue whose title starts with `[bug <fp>]` (at most 20) instead of a new issue. Feedback de-duplication
reserves the content hash before any network call (releasing it if creation fails) and verifies cross-isolate hits by
exact `<!-- fb:<hash> -->` marker. Labels: `auto-report` + `bug` for crashes; `feedback` + `bug`/`enhancement`/`question`.

## Setting it up (once, about ten minutes)

1. **A token.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate. Resource owner: IXORA-Studios.
   Repository access: only `IXORA-Studios/Apogee`. Permissions: **Issues: Read and write** and
   **Actions: Read and write** (nothing else). Set an expiry you'll remember to renew: when it runs out, reports are
   refused and the data falls back to GitHub's own schedule.
2. **Labels.** In the repo's Issues → Labels, make sure `auto-report` and `feedback` exist (`bug`, `enhancement` and
   `question` are GitHub's defaults).
3. **The worker.** With a free Cloudflare account: `npm i -g wrangler`, `wrangler login`, then in this folder
   `wrangler secret put GITHUB_TOKEN` (paste the token) and `wrangler deploy`. It prints the worker's address,
   e.g. `https://apogee-relay.<you>.workers.dev`.
4. **Tell the app.** Repo → Settings → Secrets and variables → Actions → Variables → `REPORT_URL` = that address.
   The next deploy picks it up. Until then the app keeps reports on the device (at most 20) and the feedback sheet
   offers to open a pre-filled GitHub issue instead.

## The clock

`wrangler deploy` sets it from `wrangler.toml`. In the dashboard instead: the worker → Settings → Trigger Events → Add →
Cron Triggers → `3,13,23,33,43,53 * * * *`. Whether it works shows under the worker's Cron Events and on GitHub under Actions,
as a "Deploy" run started by `workflow_dispatch` every 10 minutes.

## A new token

GitHub → the token → Edit (add Actions: Read and write if it is missing) → Regenerate token, then put the new value in the
worker's secret `GITHUB_TOKEN`. Nothing else changes.

To stop it at any time: delete the variable (the app goes quiet) or revoke the token (the worker can't post).
