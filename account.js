// Inloggen met het klantaccount van de webshop, en het logboek bewaren bij dat account.
// Werkt alleen op ADRES: alleen dat adres is in Shopify toegestaan (Headless > Customer Account API).
import { compact, normaliseer, voegDrie, zelfde } from './logic.js';
import { bewaarBasis, laad, leesBasis, vasteIds, wisBasis } from './opslag.js';

// true: iedereen ziet het inlogblok. Op false is het alleen te zien na het openen van #/proef.
export const LOGIN_OPEN = true;
// Zoveel zettingen kun je loggen zonder account. Daarna moet je je aanmelden. Bekijken en aanpassen kan altijd.
export const ZONDER_ACCOUNT = 3;

const ADRES = 'https://logboek.dvlprcoffee.nl/';
const CLIENT = '56e33560-e8f8-4db6-88e3-7df889a324a2'; // openbaar, geen geheim
const AUTH = 'https://account.dvlprcoffee.nl/authentication';
const API = 'https://account.dvlprcoffee.nl/customer/api/2026-10/graphql';
const VELD = { namespace: 'zetlogboek', key: 'logboek' };
// Toestemming om het logboek te gebruiken voor persoonlijke tips en aanbiedingen: de datum waarop die gegeven is.
const PERSOONLIJK = { namespace: 'zetlogboek', key: 'persoonlijk' };
const MAX_BYTES = 128 * 1024; // grens van Shopify voor een json-veld

const SESSIE = 'dvlpr-zetlogboek-account';
const LOGIN = 'dvlpr-zetlogboek-login';

// soort: offline, verlopen, vol, nieuwer, gewist, ander, toestel, druk of mislukt
export class AccountFout extends Error {
  constructor(soort, detail = '') { super(`${soort} ${detail}`.trim()); this.soort = soort; }
}

/* ---------- Sessie ---------- */

export function sessie() {
  try { return JSON.parse(localStorage.getItem(SESSIE)); } catch { return null; }
}
const bewaarSessie = (s) => localStorage.setItem(SESSIE, JSON.stringify(s));
const vergeetSessie = () => localStorage.removeItem(SESSIE);
export const kanInloggen = () => location.origin + '/' === ADRES;

const b64 = (bytes) => btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const willekeurig = () => b64(crypto.getRandomValues(new Uint8Array(32)));
function claims(jwt) {
  const deel = jwt.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(deel), (c) => c.charCodeAt(0))));
}

async function haal(url, opties) {
  try { return await fetch(url, opties); } catch { throw new AccountFout('offline'); }
}

async function vraagToken(velden) {
  const r = await haal(`${AUTH}/oauth/token`, { method: 'POST', body: new URLSearchParams({ client_id: CLIENT, ...velden }) });
  if (r.status === 400 || r.status === 401) throw new AccountFout('verlopen');
  if (!r.ok) throw new AccountFout('mislukt', `token ${r.status}`);
  const t = await r.json();
  return { access: t.access_token, refresh: t.refresh_token, idToken: t.id_token, tot: Date.now() + t.expires_in * 1000 };
}

// terug: het scherm na het inloggen. wensen: aangevinkte toestemmingen, { mail, persoonlijk }.
export async function login(terug, wensen) {
  const poging = { terug, wensen, verifier: willekeurig(), state: willekeurig(), nonce: willekeurig() };
  localStorage.setItem(LOGIN, JSON.stringify(poging));
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(poging.verifier));
  location.assign(`${AUTH}/oauth/authorize?` + new URLSearchParams({
    client_id: CLIENT, scope: 'openid email customer-account-api:full', response_type: 'code', redirect_uri: ADRES,
    state: poging.state, nonce: poging.nonce, code_challenge: b64(new Uint8Array(digest)), code_challenge_method: 'S256',
  }));
}

// Komen we net terug van de inlogpagina? Geeft null (nee), false (mislukt) of de aangevinkte wensen.
export async function rondLoginAf() {
  const p = new URLSearchParams(location.search);
  if (!p.has('state') || !(p.has('code') || p.has('error'))) return null;
  history.replaceState(null, '', `${location.pathname}#/backup`);
  try {
    const poging = JSON.parse(localStorage.getItem(LOGIN));
    localStorage.removeItem(LOGIN);
    if (!poging || poging.state !== p.get('state') || !p.has('code')) return false;
    const s = await vraagToken({ grant_type: 'authorization_code', redirect_uri: ADRES, code: p.get('code'), code_verifier: poging.verifier });
    const c = claims(s.idToken);
    if (c.nonce !== poging.nonce) return false;
    bewaarSessie({ ...s, email: c.email || '' });
    if (poging.terug) history.replaceState(null, '', location.pathname + poging.terug);
    return poging.wensen || {};
  } catch {
    return false;
  }
}

export function loguit() {
  const s = sessie();
  vergeetSessie();
  if (!s?.idToken || !navigator.onLine || !kanInloggen()) return false;
  location.assign(`${AUTH}/logout?` + new URLSearchParams({ id_token_hint: s.idToken, post_logout_redirect_uri: ADRES }));
  return true;
}

/* ---------- Klantaccount-API ---------- */

async function vernieuw() {
  const s = sessie();
  if (!s?.refresh) throw new AccountFout('verlopen');
  try {
    const t = await vraagToken({ grant_type: 'refresh_token', refresh_token: s.refresh });
    if (!sessie()) throw new AccountFout('verlopen'); // intussen uitgelogd
    bewaarSessie({ ...s, ...t, refresh: t.refresh || s.refresh, idToken: t.idToken || s.idToken });
  } catch (e) {
    if (e.soort === 'verlopen' && sessie()) bewaarSessie({ email: s.email, verlopen: true });
    throw e;
  }
}

async function api(query, variables = {}, nogEens = true) {
  const s = sessie();
  if (!s || s.verlopen) throw new AccountFout('verlopen');
  if (Date.now() > s.tot - 60000) await vernieuw();
  const r = await haal(API, {
    method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: sessie().access }, body: JSON.stringify({ query, variables }),
  });
  if (r.status === 401 && nogEens) { await vernieuw(); return api(query, variables, false); }
  if (!r.ok) throw new AccountFout('mislukt', `api ${r.status}`);
  const { data, errors } = await r.json();
  if (errors?.length) throw new AccountFout('mislukt', errors[0].message);
  return data;
}

const LEES = `query($namespace: String!, $key: String!) {
  customer { id emailAddress { emailAddress marketingState } metafield(namespace: $namespace, key: $key) { value compareDigest updatedAt }
    persoonlijk: metafield(namespace: "${PERSOONLIJK.namespace}", key: "${PERSOONLIJK.key}") { value } } }`;
const SCHRIJF = `mutation($metafields: [MetafieldsSetInput!]!) {
  metafieldsSet(metafields: $metafields) { metafields { updatedAt } userErrors { code message } } }`;
const WIS = `mutation($metafields: [MetafieldIdentifierInput!]!) {
  metafieldsDelete(metafields: $metafields) { deletedMetafields { key } userErrors { code message } } }`;

const MAIL = (doe) => `mutation { uit: customerEmailMarketing${doe} { emailAddress { marketingState } userErrors { code message } } }`;
const wilMail = (state) => state === 'SUBSCRIBED' || state === 'PENDING';

// Eén tabblad tegelijk, anders verlengen twee tabbladen dezelfde sessie.
const omBeurten = (fn) => (navigator.locks ? navigator.locks.request('dvlpr-zetlogboek', fn) : fn());

const isLeeg = (st) => !st.shots.length && !st.koffies.length && !st.apparaten.length && !Object.keys(st.branddata).length;

function leesServer(waarde) {
  let ruw; let st;
  try { ruw = JSON.parse(waarde); st = normaliseer(ruw, vasteIds); } catch { throw new AccountFout('nieuwer'); }
  // Staat er iets in dat deze versie niet kent, schrijf dan niets terug. Anders zou dat verdwijnen.
  for (const lijst of ['shots', 'koffies', 'apparaten']) {
    if ((ruw[lijst] || []).length !== st[lijst].length) throw new AccountFout('nieuwer');
  }
  return st;
}

// Vlak na een wijziging geeft Shopify soms nog heel even de oude versie terug. Die mag niets terugdraaien.
const isVerouderd = (veld, basis) => !!basis && (veld
  ? Date.parse(veld.updatedAt) < Date.parse(basis.op)
  : Date.now() - basis.bewaard < 60000);

// Brengt toestel en account gelijk. `pas` bewaart het resultaat op het toestel en geeft false als dat niet lukt.
export const synchroniseer = (pas) => omBeurten(async () => {
  for (let poging = 0; poging < 4; poging++) {
    if (poging) await new Promise((r) => setTimeout(r, poging * 1500));
    const { customer: c } = await api(LEES, VELD);
    const s = sessie(); // kan intussen uitgelogd zijn
    if (s?.access) {
      // Net gewijzigde toestemming niet terugdraaien met een oud antwoord.
      const vers = Date.now() - (s.wensenOp || 0) < 60000;
      bewaarSessie({ ...s, email: c.emailAddress?.emailAddress || s.email, ...(!vers && { mail: wilMail(c.emailAddress?.marketingState), persoonlijk: !!c.persoonlijk }) });
    }
    const hier = normaliseer(laad(), vasteIds);
    const basis = leesBasis(); // na laad(): die gooit de basis weg als het logboek onleesbaar is
    if (basis && basis.klant !== c.id) throw new AccountFout('ander');
    if (isVerouderd(c.metafield, basis)) continue;
    if (basis && !c.metafield) { wisBasis(); vergeetSessie(); throw new AccountFout('gewist'); }
    const daar = c.metafield ? leesServer(c.metafield.value) : null;
    const samen = daar ? voegDrie(basis?.staat, hier, daar) : hier;
    if (!daar && isLeeg(samen)) return;
    let op = c.metafield?.updatedAt;

    if (!daar || !zelfde(samen, daar)) {
      const value = JSON.stringify(compact(samen));
      if (new TextEncoder().encode(value).length > MAX_BYTES) throw new AccountFout('vol');
      const { metafieldsSet: uit } = await api(SCHRIJF, {
        metafields: [{ ownerId: c.id, ...VELD, type: 'json', value, compareDigest: c.metafield?.compareDigest ?? null }],
      });
      const [f] = uit.userErrors;
      if (f && /STALE|DIGEST/.test(f.code)) continue; // een ander toestel was net eerder: opnieuw lezen
      if (f) throw new AccountFout('mislukt', `${f.code} ${f.message}`);
      op = uit.metafields[0].updatedAt;
    }

    // Tijdens het versturen kan er iets gelogd zijn.
    const nu = normaliseer(laad(), vasteIds);
    const eind = voegDrie(hier, nu, samen);
    if (!zelfde(eind, nu) && !pas(eind)) throw new AccountFout('toestel');
    bewaarBasis({ klant: c.id, staat: samen, op, bewaard: Date.now() });
    return;
  }
  throw new AccountFout('druk');
});

// Haalt het logboek uit het account. Op dit toestel blijft het staan.
export const wisUitAccount = () => omBeurten(async () => {
  const { customer: c } = await api(LEES, VELD);
  const weg = [c.metafield && VELD, c.persoonlijk && PERSOONLIJK].filter(Boolean);
  if (weg.length) {
    const { metafieldsDelete: uit } = await api(WIS, { metafields: weg.map((v) => ({ ownerId: c.id, ...v })) });
    if (uit.userErrors.length) throw new AccountFout('mislukt', uit.userErrors[0].message);
  }
  wisBasis();
});

// Legt toestemming vast bij de klant in Shopify, of trekt die in. Geeft true als de klant nog moet bevestigen per e-mail.
export const zetToestemming = (soort, aan) => omBeurten(async () => {
  let bevestigen = false;
  if (soort === 'mail') {
    const { uit } = await api(MAIL(aan ? 'Subscribe' : 'Unsubscribe'));
    const [f] = uit.userErrors;
    if (f && !(aan && f.code === 'CUSTOMER_ALREADY_SUBSCRIBED')) throw new AccountFout('mislukt', f.message);
    bevestigen = uit.emailAddress?.marketingState === 'PENDING';
  } else {
    const { customer: c } = await api(LEES, VELD);
    const veld = { ownerId: c.id, ...PERSOONLIJK };
    if (aan !== !!c.persoonlijk) {
      const r = aan
        ? (await api(SCHRIJF, { metafields: [{ ...veld, type: 'date_time', value: new Date().toISOString() }] })).metafieldsSet
        : (await api(WIS, { metafields: [veld] })).metafieldsDelete;
      if (r.userErrors.length) throw new AccountFout('mislukt', r.userErrors[0].message);
    }
  }
  const s = sessie();
  if (s?.access) bewaarSessie({ ...s, [soort]: aan, wensenOp: Date.now() });
  return bevestigen;
});
