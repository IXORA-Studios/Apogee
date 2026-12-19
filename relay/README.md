# Apogee report relay

The app files bug reports and feedback as GitHub issues on this repository through this small worker. The worker
holds the only GitHub token; the web page never sees it.

## What it accepts

Exactly two shapes, checked field by field (`validate()` in `worker.js`), under 16 KB, from the app's own origin:

- **bug**: a crash fingerprint, the error message and stack, the page section (`now`, `launch`, `explore/vehicle`…),
  the last 25 things that happened by the names of the controls (`button.nsk "Later launch"`, `page orbit`), and a
  coarse device line (`Safari 18 · iOS · phone · dark`).
- **feedback**: a topic (bug, idea, other), the text the person typed, the page section, and the device line only if
  they ticked "include app details".

It never reads, logs or forwards IP addresses or other headers, scrubs everything again (emails, phone numbers,
coordinates, UUIDs, URLs), and stores nothing. The same crash again adds a one-line comment to its open issue (at most
20) instead of a new issue. Labels: `auto-report` + `bug` for crashes; `feedback` + `bug`/`enhancement`/`question`.

## Setting it up (once, about ten minutes)

1. **A token.** GitHub → Settings → Developer settings → Fine-grained tokens → Generate. Resource owner: IXORA-Studios.
   Repository access: only `IXORA-Studios/Apogee`. Permissions: **Issues: Read and write** (nothing else). Set an
   expiry you'll remember to renew.
2. **Labels.** In the repo's Issues → Labels, make sure `auto-report` and `feedback` exist (`bug`, `enhancement` and
   `question` are GitHub's defaults).
3. **The worker.** With a free Cloudflare account: `npm i -g wrangler`, `wrangler login`, then in this folder
   `wrangler secret put GITHUB_TOKEN` (paste the token) and `wrangler deploy`. It prints the worker's address,
   e.g. `https://apogee-relay.<you>.workers.dev`.
4. **Tell the app.** Repo → Settings → Secrets and variables → Actions → Variables → `REPORT_URL` = that address.
   The next deploy picks it up. Until then the app keeps reports on the device (at most 20) and the feedback sheet
   offers to open a pre-filled GitHub issue instead.

To stop it at any time: delete the variable (the app goes quiet) or revoke the token (the worker can't post).
