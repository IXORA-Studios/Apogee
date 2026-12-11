// The light part of Explore: how a launch's rocket, provider, pad, booster and programme map to Explore pages.
// Loaded with the app (the mission page links through it); the catalogue and its pages load later, on first use.
// @ts-ignore plain JS shared with the data job
import { shortRocket } from '../launch/ics.mjs';

export const slug = s => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');

// written pages that match Launch Library's names (rx) · family: the page is a family and each version gets its own
export const VEH = {'starship': { rx: /^starship|super heavy/i }, 'falcon-9': { rx: /falcon 9/i }, 'falcon-heavy': { rx: /falcon heavy/i }, 'new-glenn': { rx: /new glenn/i }, 'new-shepard': { rx: /new shepard/i }, 'electron': { rx: /^electron/i }, 'neutron': { rx: /neutron/i }, 'vulcan': { rx: /vulcan/i }, 'atlas-v': { rx: /atlas v/i }, 'sls': { rx: /space launch system|\bsls\b/i }, 'ariane-6': { rx: /ariane 6/i }, 'vega-c': { rx: /vega/i }, 'long-march': { rx: /long march|chang zheng|\bcz-/i, family: true }, 'zhuque': { rx: /zhuque/i, family: true }, 'kinetica': { rx: /kinetica|lijian/i }, 'soyuz': { rx: /soyuz/i }, 'angara': { rx: /angara/i }, 'h3': { rx: /^h3\b|h3-/i }, 'pslv': { rx: /pslv/i }, 'lvm3': { rx: /lvm3|lvm-3|gslv mk ?iii/i }, 'gslv': { rx: /gslv(?! ?mk ?iii)/i }, 'alpha': { rx: /^alpha\b|firefly alpha/i }, 'terran-r': { rx: /terran r/i }};
export const CO = {'spacex': /spacex/i, 'nasa': /\bnasa\b|national aeronautics/i, 'blue-origin': /blue origin/i, 'rocket-lab': /rocket lab/i, 'ula': /united launch alliance|\bula\b/i, 'casc': /china aerospace science and technology|\bcasc\b/i, 'cmsa': /china manned space|\bcmsa\b/i, 'landspace': /landspace/i, 'cas-space': /cas space|cas-space/i, 'roscosmos': /roscosmos|russian federal space|russian space/i, 'esa': /european space agency|\besa\b/i, 'arianespace': /arianespace/i, 'avio': /\bavio\b/i, 'isro': /indian space research|\bisro\b/i, 'jaxa': /japan aerospace|\bjaxa\b|mitsubishi heavy/i, 'firefly': /firefly/i, 'relativity': /relativity/i, 'northrop': /northrop/i, 'vast': /\bvast\b/i, 'axiom': /axiom/i, 'voyager': /voyager (space|technologies)|starlab/i, 'sierra-space': /sierra (space|nevada)/i};
export const MIS = {'artemis': /artemis/i, 'starlink': /starlink/i, 'kuiper': /kuiper|amazon leo/i, 'oneweb': /oneweb/i};
// craft on the globe that have an Explore page, and what to call them
export const OSEL = { iss: ['station/iss', 'ISS'], css: ['station/tiangong', 'Tiangong'], hst: ['mission/hubble', 'Hubble'], stl: ['mission/starlink', 'Starlink'], 'g:starlink': ['mission/starlink', 'Starlink'], 'g:kuiper': ['mission/kuiper', 'Kuiper'], 'g:oneweb': ['mission/oneweb', 'OneWeb'] };

export function shortSite(l) {
  return ((l.site || '').split(',')[0].replace(/ Space Force Station| SFS| Space Force Base| SFB| Satellite Launch Center| Space Launch Site| Space Center| Cosmodrome| Launch Complex 1|Rocket Lab /g, '').replace(/People's Republic of China/, '').trim()) || l.pad || '';
}
const vehOf = rk => { for (const id in VEH) if (VEH[id].rx.test(rk || '')) return [id, VEH[id]]; return null; };
export const familyOf = rk => { const v = vehOf(rk); return v && v[1].family ? v[0] : null; };
export function vehicleIdOf(rocket) {
  if (!rocket) return null;
  const v = vehOf(rocket);
  if (v && !v[1].family) return v[0];
  return slug(shortRocket(rocket)) || null;
}
export function companyIdOf(l) {
  const p = [l.provider, l.providerAbbr].filter(Boolean).join(' ');
  if (!p) return null;
  for (const id in CO) if (CO[id].test(p)) return id;
  return slug(l.provider || l.providerAbbr);
}
export const padIdOf = l => (l.pad ? slug(l.pad + ' ' + shortSite(l)) : null);
export const boosterIdOf = serial => (serial ? slug(serial) : null);
export function stationIdOfDest(dest) {
  if (!dest) return null;
  if (/international space station|\biss\b/i.test(dest)) return 'iss';
  if (/tiangong|chinese space station|\bcss\b/i.test(dest)) return 'tiangong';
  return null;
}
export function missionIdOf(text) { for (const id in MIS) if (MIS[id].test(text || '')) return id; return null; }

// Explore paths, for links anywhere in the app ('vehicle/falcon-9' …); null when there is nothing to show
export const P = {
  vehicle: l => { const id = vehicleIdOf(l.rocket); return id ? 'vehicle/' + id : null; },
  company: l => { const id = companyIdOf(l); return id ? 'company/' + id : null; },
  pad: l => { const id = padIdOf(l); return id ? 'pad/' + id : null; },
  booster: serial => { const id = boosterIdOf(serial); return id ? 'booster/' + id : null; },
  station: dest => { const id = stationIdOfDest(dest); return id ? 'station/' + id : null; },
  program: text => { const id = missionIdOf(text); return id ? 'mission/' + id : null; },
  stationByOsel: osel => (OSEL[osel] ? OSEL[osel][0] : null),
  oselLabel: osel => (OSEL[osel] ? OSEL[osel][1] : null),
};
