// Optional two-way Google Calendar: puts a watched launch into the person's own calendar, moves it when the
// launch moves, removes it when they stop watching. Runs only in the page (no server): Google Identity Services
// hands out a short-lived token for one scope, calendar.events, and nothing is stored but which launches are synced.
//
// Off until IXORA sets a Google OAuth client ID at build time (repository variable GOOGLE_CLIENT_ID, read as
// VITE_GOOGLE_CLIENT_ID). Without it the Launches tab offers the one-copy link and .ics files instead.
// @ts-ignore plain JS
import { googleEvent, googleId } from './ics.mjs';

const CID = (import.meta.env && import.meta.env.VITE_GOOGLE_CLIENT_ID) || '';
export const gcalAvailable = !!CID;
const SCOPE = 'https://www.googleapis.com/auth/calendar.events';
const API = 'https://www.googleapis.com/calendar/v3/calendars/primary/events';
let token = '', expires = 0, client = null, gis = null;

function loadGis() {
  if (gis) return gis;
  gis = new Promise((res, rej) => { const s = document.createElement('script'); s.src = 'https://accounts.google.com/gsi/client'; s.async = true; s.onload = () => res(window.google); s.onerror = () => rej(new Error('Google sign-in did not load')); document.head.appendChild(s); });
  return gis;
}
async function getToken() {
  if (token && Date.now() < expires - 60e3) return token;
  const g = await loadGis();
  return new Promise((res, rej) => {
    client = g.accounts.oauth2.initTokenClient({
      client_id: CID, scope: SCOPE, prompt: '',
      callback: r => { if (r && r.access_token) { token = r.access_token; expires = Date.now() + (Number(r.expires_in) || 3600) * 1000; res(token); } else rej(new Error(r && r.error || 'not allowed')); },
      error_callback: e => rej(new Error(e && e.type === 'popup_closed' ? 'sign-in closed' : 'sign-in failed')),
    });
    client.requestAccessToken();
  });
}
async function call(method, url, body) {
  const t = await getToken();
  const r = await fetch(url, { method, headers: { Authorization: `Bearer ${t}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
  if (r.status === 401) { token = ''; throw new Error('sign in again'); }
  return r;
}

/** a token is in hand, so a sync can run without asking the person again */
export const gcalHasToken = () => !!token && Date.now() < expires - 60e3;

/** add or update a launch's event (same id every time, so it never duplicates) */
export async function gcalPut(l, seq = 0, opts) {
  if (!CID) throw new Error('not set up');
  const ev = googleEvent(l, seq, opts); if (!ev) throw new Error('the date is not set yet');
  let r = await call('PUT', `${API}/${ev.id}`, ev);              // update (or bring back one that was deleted)
  if (r.status === 404) r = await call('POST', API, ev);           // first time: insert with our id
  if (r.status === 409) r = await call('PUT', `${API}/${ev.id}`, ev);
  if (!r.ok) throw new Error(`Google said ${r.status}`);
  return r.json();
}
export async function gcalDelete(l) {
  if (!CID) return;
  const r = await call('DELETE', `${API}/${googleId(l)}`);
  if (!r.ok && r.status !== 404 && r.status !== 410) throw new Error(`Google said ${r.status}`);
}
