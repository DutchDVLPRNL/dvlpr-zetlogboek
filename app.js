import { APPARATUUR, KOFFIES, METHODES, SHOP } from './koffies.js';
import {
  LIMIETEN, advies, dagSleutel, dagenSindsBranden, diff, getal, legeStaat, metWater, normaliseer, parseGetal, parseTijd,
  ratio, releaseSleutel, tijd, velden, voegSamen, vorigeZetting,
} from './logic.js';
import { LOGIN_OPEN, ZONDER_ACCOUNT, kanInloggen, login, loguit, rondLoginAf, sessie, synchroniseer, wisUitAccount, zetToestemming } from './account.js';
import { bewaar, bijWijzigingElders, laad, nieuwId, vasteIds, wisBasis } from './opslag.js';

const scherm = document.getElementById('scherm');
const melding = document.getElementById('melding');
let staat = laad();

/* ---------- Hulpjes ---------- */

class Html { constructor(s) { this.s = s; } toString() { return this.s; } }
const esc = (v) => String(v).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const plat = (v) => (v == null || v === false ? '' : Array.isArray(v) ? v.map(plat).join('') : v instanceof Html ? v.s : esc(v));
// Sjabloon dat alle ingevulde waarden ontsnapt, behalve andere h`...`-stukken.
const h = (delen, ...w) => new Html(delen.reduce((uit, d, i) => uit + d + (i < w.length ? plat(w[i]) : ''), ''));

const alleKoffies = () => [...KOFFIES, ...staat.koffies];
const koffie = (id) => alleKoffies().find((k) => k.id === id);
const zetting = (id) => staat.shots.find((s) => s.id === id);
const isRelease = (s) => staat.releases[releaseSleutel(s)] === s.id;
const opVolgorde = () => [...staat.shots].sort((a, b) => b.moment - a.moment);
const SMAAK = { zuur: 'te zuur', balans: 'in balans', bitter: 'te bitter' };
const klok = (m) => new Date(m).toLocaleTimeString('nl-NL', { hour: '2-digit', minute: '2-digit' });
const datum = (m) => new Date(m).toLocaleDateString('nl-NL', { day: 'numeric', month: 'long', year: 'numeric' });
const hash = (s) => s.id.slice(0, 7);
const apparaatNaam = (id) => staat.apparaten.find((a) => a.id === id)?.naam || '';

let meldingKlok;
function meld(tekst, knop) {
  clearTimeout(meldingKlok);
  melding.replaceChildren(document.createTextNode(tekst));
  if (knop) {
    const b = document.createElement('button');
    b.type = 'button';
    b.textContent = knop.label;
    b.onclick = () => { melding.classList.remove('toon'); knop.doe(); };
    melding.append(b);
  }
  melding.classList.add('toon');
  meldingKlok = setTimeout(() => melding.classList.remove('toon'), knop ? 8000 : 4000);
}

// Past de staat aan en bewaart die. Lukt bewaren niet, dan verandert er niets.
function wijzig(fn) {
  const kopie = structuredClone(staat);
  fn(kopie);
  if (!bewaar(kopie)) {
    meld('Opslaan lukt niet. De opslag van je browser is vol of staat uit.');
    return false;
  }
  staat = kopie;
  planSync();
  return true;
}

/* ---------- Installeren als app ---------- */

const INSTALLEER_WEG = 'dvlpr-zetlogboek-installeer-weg';
let installeerbaar = null; // het verzoek van Chrome, alleen als installeren kan en nog niet gebeurd is
let netGeinstalleerd = false;
const alsApp = () => matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const kaartWeg = () => { try { return !!localStorage.getItem(INSTALLEER_WEG); } catch { return false; } };

const installeerKnop = h`<button type="button" class="btn btn-primary" data-doe="installeer">Installeren</button>`;
const INSTALLEER = {
  log: () => installeerbaar && !kaartWeg() && h`<section class="blok installeer"><h2 class="h3">Zetlogboek als app</h2>
    <p>Zet het logboek op je beginscherm. Je opent het dan met één tik, ook zonder internet.</p>
    <div class="acties">${installeerKnop}<button type="button" class="btn btn-ghost" data-doe="installeer-weg">Niet nu</button></div></section>`,
  meer: () => !alsApp() && !netGeinstalleerd && h`<section class="blok"><h2 class="h3">Zetlogboek als app</h2>
    ${installeerbaar ? h`<p>Zet het logboek op je beginscherm. Je opent het dan met één tik, ook zonder internet.</p><div class="acties">${installeerKnop}</div>`
      : h`<p>Op iPhone: open deze pagina in Safari, tik op Deel en kies Zet op beginscherm. Op Android: open het menu van Chrome en kies Toevoegen aan startscherm.</p>
      <p class="hulp">Op iPhone kan het logboek op je beginscherm los staan van dat in Safari. Zet hem dus eerst op je beginscherm en begin daarna met loggen.</p>`}</section>`,
};

// Vult alleen de plekken voor de installatieknop, zodat de rest van het scherm blijft staan.
function toonInstalleer() {
  for (const plek of scherm.querySelectorAll('[data-installeer]')) {
    plek.innerHTML = plat(INSTALLEER[plek.dataset.installeer]());
    plek.hidden = !plek.innerHTML;
  }
}

addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); installeerbaar = e; toonInstalleer(); });
addEventListener('appinstalled', () => { installeerbaar = null; netGeinstalleerd = true; toonInstalleer(); meld('Het zetlogboek is geïnstalleerd.'); });

/* ---------- Account ---------- */

const PROEF = 'dvlpr-zetlogboek-proef';
const FOUTEN = {
  offline: 'Je bent offline. Je logboek wordt bijgewerkt zodra er weer verbinding is.',
  verlopen: 'Je bent uitgelogd. Log opnieuw in om je logboek bij te werken.',
  vol: 'Je logboek past niet meer in je account. Nieuwe zettingen staan alleen op dit toestel. Bewaar een back-up.',
  nieuwer: 'Je account bevat gegevens uit een nieuwere versie. Sluit het logboek en open het opnieuw.',
  gewist: 'Je logboek is op een ander toestel uit je account verwijderd. Hier staat het er nog.',
  ander: 'Het logboek op dit toestel hoort bij een ander account.',
  toestel: 'Opslaan lukt niet. De opslag van je browser is vol of staat uit.',
  druk: 'Je vorige wijziging wordt nog verwerkt. We proberen het zo opnieuw.',
  mislukt: 'Bijwerken lukt nu niet. Je logboek staat nog op dit toestel. Probeer het later opnieuw.',
};
let sync = { bezig: false, fout: null, tijd: null };
let syncKlok;
let syncNogEens = false;

function toonAccount() {
  if (LOGIN_OPEN || sessie()) return true;
  try { return localStorage.getItem(PROEF) === '1'; } catch { return false; }
}

// Ververst het scherm, tenzij er een formulier open staat.
function ververs() {
  if (!scherm.querySelector('form')) toon();
}

function planSync() {
  if (!sessie() || sessie().verlopen) return;
  clearTimeout(syncKlok);
  syncKlok = setTimeout(doeSync, 1500);
}

async function doeSync() {
  clearTimeout(syncKlok);
  if (!sessie()) return;
  if (sync.bezig) { syncNogEens = true; return; }
  sync = { ...sync, bezig: true };
  if (document.getElementById('sync-status')) document.getElementById('sync-status').textContent = syncTekst();
  let fout = null;
  try {
    await synchroniseer((nieuw) => { if (!bewaar(nieuw)) return false; staat = nieuw; return true; });
  } catch (e) {
    fout = e.soort || 'mislukt';
    if (fout === 'mislukt') console.warn('Synchroniseren mislukt:', e.message);
  }
  sync = { bezig: false, fout, tijd: fout ? sync.tijd : Date.now() };
  ververs();
  if (fout === 'gewist') meld(FOUTEN.gewist);
  if (syncNogEens) { syncNogEens = false; planSync(); }
  if (fout === 'druk') syncKlok = setTimeout(doeSync, 30000);
}

function syncTekst() {
  if (sync.bezig) return 'Bezig met bijwerken.';
  if (sync.fout) return FOUTEN[sync.fout];
  return sync.tijd ? `Bijgewerkt om ${klok(sync.tijd)}.` : 'Nog niet bijgewerkt.';
}

// Wie ooit inlogde mag doorloggen, ook offline of als de sessie verlopen is.
const nogVrij = () => (LOGIN_OPEN && !sessie() ? Math.max(0, ZONDER_ACCOUNT - staat.shots.length) : Infinity);

const TOESTEMMING = {
  mail: 'Stuur mij tips en aanbiedingen per e-mail.',
  persoonlijk: 'Gebruik mijn logboek voor persoonlijke tips en aanbiedingen.',
};
let wensen = { mail: false, persoonlijk: false }; // aangevinkt voor het inloggen, nooit vooraf ingevuld

const vinkjes = (aan) => h`<div class="vinkjes">${Object.entries(TOESTEMMING).map(([soort, tekst]) =>
  h`<label class="vinkje"><input type="checkbox" data-toestemming="${soort}"${aan[soort] && h` checked`}><span>${tekst}</span></label>`)}</div>`;
const privacyLink = h`<a href="${SHOP}/pages/privacy-zetlogboek" target="_blank" rel="noopener">Lees hoe we met je gegevens omgaan</a>`;
const inlogKnop = (tekst) => h`<button type="button" class="btn btn-primary" data-doe="login"${!kanInloggen() && h` disabled`}>${tekst}</button>`;

function schermAanmelden() {
  return h`<h1 class="h2" tabindex="-1">Meld je aan om verder te loggen</h1>
    <p class="lead">Je hebt ${staat.shots.length} zettingen gelogd. Met een gratis account log je verder. Je zettingen gaan mee en staan dan op al je toestellen.</p>
    <section class="stapel">${vinkjes(wensen)}
      <p class="hulp">Dit is niet verplicht. Je kunt het altijd weer uitzetten onder Meer.</p>
      <div class="acties">${inlogKnop('Aanmelden of inloggen')}<a class="btn btn-ghost" href="#/">Naar je logboek</a></div>
      <p class="hulp">We bewaren je zettingen, koffies en apparatuur bij je klantgegevens in de webshop. ${privacyLink}</p></section>`;
}

function accountBlok() {
  if (!toonAccount()) return '';
  const s = sessie();
  if (!s || s.verlopen) {
    return h`<section class="stapel"><h2 class="h3">Je account</h2>
      <p>${s ? FOUTEN.verlopen : 'Log in met je account van de webshop. Dan staat je logboek ook in je account en op je andere toestellen. Zonder account kun je ' + ZONDER_ACCOUNT + ' zettingen loggen.'}</p>
      ${!s && vinkjes(wensen)}
      <div class="acties">${inlogKnop('Inloggen')}${s && h`<button type="button" class="btn btn-ghost" data-doe="loguit">Uitloggen</button>`}</div>
      <p class="hulp">We bewaren je zettingen, koffies en apparatuur bij je klantgegevens in de webshop. Je kunt ze daar altijd weer uit verwijderen. ${privacyLink}</p></section>`;
  }
  return h`<section class="stapel"><h2 class="h3">Je account</h2>
    <p>Ingelogd${s.email && ` als ${s.email}`}.</p>
    <p class="hulp" id="sync-status" role="status">${syncTekst()}</p>
    <div class="acties">${sync.fout === 'ander'
      ? h`<button type="button" class="btn btn-primary" data-doe="account-vervang">Logboek van dit account openen</button>`
      : h`<button type="button" class="btn btn-primary" data-doe="synchroniseer">Nu bijwerken</button>`}
      <button type="button" class="btn btn-ghost" data-doe="loguit">Uitloggen</button>
      ${sync.fout !== 'ander' && h`<button type="button" class="btn btn-ghost" data-doe="account-wis">Uit account verwijderen</button>`}</div>
    ${vinkjes(s)}</section>`;
}

/* ---------- Concept: het formulier overleeft wisselen van scherm ---------- */

let concept = null; // { waarden, aangeraakt: [] }
let stopwatch = { start: null, verstreken: 0 };
let tik;
try {
  const bewaard = JSON.parse(sessionStorage.getItem('concept'));
  if (bewaard?.concept?.waarden && Array.isArray(bewaard.concept.aangeraakt)) {
    concept = bewaard.concept;
    stopwatch = bewaard.stopwatch;
  }
} catch { /* geen of onleesbaar concept */ }

function bewaarConcept() {
  try { sessionStorage.setItem('concept', JSON.stringify({ concept, stopwatch })); } catch { /* mag mislukken */ }
}
function wisConcept() {
  concept = null;
  stopwatch = { start: null, verstreken: 0 };
  clearInterval(tik);
  try { sessionStorage.removeItem('concept'); } catch { /* mag mislukken */ }
}

const VOORINVUL = ['dosis', 'maalstand', 'temp'];
const laatste = (koffieId, methode) => opVolgorde().find((s) => s.koffie === koffieId && s.methode === methode);

function naarWaarden(s) {
  return {
    koffie: s.koffie, methode: s.methode, dosis: getal(s.dosis), opbrengst: getal(s.opbrengst),
    tijd: s.tijd == null ? '' : tijd(s.tijd).replace(' s', ''), maalstand: s.maalstand, temp: getal(s.temp),
    machine: s.machine || '', molen: s.molen || '',
    smaak: s.smaak || '', cijfer: s.cijfer ? String(s.cijfer) : '', notitie: s.notitie,
  };
}

function nieuwConcept(koffieId, methode) {
  const recent = opVolgorde().find((s) => !koffie(s.koffie)?.op);
  const k = koffieId || recent?.koffie || KOFFIES[0].id;
  const m = methode || opVolgorde().find((s) => s.koffie === k)?.methode || koffie(k)?.methode || 'espresso';
  const c = { waarden: { koffie: k, methode: m }, aangeraakt: [] };
  vulVoorin(c);
  return c;
}

// Neemt apparatuur, dosis, maalstand en temperatuur over van de vorige keer, behalve wat je zelf al invulde.
function vulVoorin(c) {
  const w = c.waarden;
  const vorige = laatste(w.koffie, w.methode);
  for (const soort of ['machine', 'molen']) {
    if (c.aangeraakt.includes(soort)) continue;
    const bruikbaar = staat.apparaten.filter((a) => a.soort === soort && !a.weg).map((a) => a.id);
    w[soort] = [vorige, ...opVolgorde()].map((s) => s?.[soort]).find((id) => bruikbaar.includes(id)) || (bruikbaar.length === 1 ? bruikbaar[0] : '');
  }
  const oud = vorige ? naarWaarden(vorige) : {};
  const zelfdeMolen = opVolgorde().find((s) => s.koffie === w.koffie && s.methode === w.methode && (s.molen || '') === w.molen);
  oud.maalstand = zelfdeMolen?.maalstand;
  for (const veld of VOORINVUL) if (!c.aangeraakt.includes(veld)) w[veld] = oud[veld] || '';
  if (!c.aangeraakt.includes('opbrengst')) w.opbrengst = metWater(w.methode) ? oud.opbrengst || '' : '';
}

/* ---------- Schermen ---------- */

const releaseChip = h`<span class="chip chip-release">release</span>`;

function regel(s) {
  const k = koffie(s.koffie);
  return h`<li><a class="commit" href="#/zetting/${s.id}">
    <span class="commit-kop"><strong>${k.naam}</strong><span class="label">${s.methode}</span>${isRelease(s) && releaseChip}</span>
    <span class="commit-recept">${getal(s.dosis)} g → ${getal(s.opbrengst)} g${s.tijd != null && h` in ${tijd(s.tijd)}`}</span>
    <span class="commit-voet label">${hash(s)} · ${klok(s.moment)}${s.smaak && ` · ${SMAAK[s.smaak]}`}${s.cijfer && ` · ${s.cijfer}/5`}</span>
  </a></li>`;
}

function lijst(shots) {
  const dagen = new Map();
  for (const s of shots) {
    const d = dagSleutel(s.moment);
    if (!dagen.has(d)) dagen.set(d, []);
    dagen.get(d).push(s);
  }
  const nu = dagSleutel(Date.now());
  return [...dagen.entries()].map(([d, items]) => h`<section class="dag">
    <h2 class="comment">// ${d === nu ? 'vandaag' : datum(items[0].moment)}</h2>
    <ul class="commits">${items.map(regel)}</ul></section>`);
}

function schermLog() {
  const shots = opVolgorde();
  if (!shots.length) {
    return h`<div class="leeg">
      <p class="comment">// nog geen zettingen</p>
      <h1 class="h2" tabindex="-1">Zet, proef, stel bij.</h1>
      <p class="lead">Log wat je doet, van maalstand tot smaak. Je ziet wat er veranderde ten opzichte van je vorige kop en bewaart je beste recept.</p>
      <a class="btn btn-primary" href="#/nieuw">Log je eerste zetting</a>
    </div>
    <h2 class="comment">// de koffies</h2>
    ${koffieLijst(KOFFIES)}
    <div data-installeer="log" hidden></div>`;
  }
  const releases = shots.filter(isRelease);
  return h`<h1 class="h2" tabindex="-1">Logboek</h1>
    <div data-installeer="log" hidden></div>
    ${releases.length > 0 && h`<section class="dag"><h2 class="comment">// je releases</h2>
      <ul class="releases">${releases.map((s) => h`<li class="release">
        <a href="#/zetting/${s.id}"><strong>${koffie(s.koffie).naam}</strong> <span class="label">${s.methode}</span>
        <span class="release-ratio">${ratio(s.dosis, s.opbrengst)}</span>
        <span class="label">${[`${getal(s.dosis)} g`, tijd(s.tijd), s.maalstand && `maalstand ${s.maalstand}`].filter(Boolean).join(' · ')}</span></a>
        <button type="button" class="btn btn-ghost btn-sm" data-doe="opnieuw" data-id="${s.id}">Zet opnieuw</button>
      </li>`)}</ul></section>`}
    ${lijst(shots)}`;
}

function keuze(naam, opties, waarde, klas = '') {
  return h`<div class="keuze ${klas}">${opties.map(([v, label]) => h`<label><input type="radio" name="${naam}" value="${v}"${v === waarde && h` checked`}><span>${label}</span></label>`)}</div>`;
}

function invoer(naam, label, eenheid, waarde, extra = '') {
  return h`<div class="veld"><label for="f-${naam}">${label}</label>
    <div class="invoer"><input id="f-${naam}" name="${naam}" value="${waarde || ''}" autocomplete="off" aria-describedby="fout-${naam}" ${extra}>${eenheid && h`<span class="eenheid">${eenheid}</span>`}</div>
    <p class="fout" id="fout-${naam}"></p></div>`;
}


const actief = (soort) => staat.apparaten.filter((a) => a.soort === soort && !a.weg);

function apparaatKeuze(soort, gekozen) {
  const opties = staat.apparaten.filter((a) => a.soort === soort && (!a.weg || a.id === gekozen));
  const { naam } = APPARATUUR[soort];
  return h`<fieldset id="keuze-${soort}"><legend>${naam}</legend>
    ${opties.length > 0 && keuze(soort, [...opties.map((a) => [a.id, a.naam]), ['', 'geen']], gekozen || '')}
    <button type="button" class="btn btn-ghost btn-sm apparaat-erbij" data-doe="apparaat-open" data-id="${soort}" aria-expanded="false" aria-controls="nieuw-${soort}">${opties.length ? `Andere ${naam.toLowerCase()}` : naam} toevoegen</button>
    <div id="nieuw-${soort}" class="nieuw-apparaat" data-soort="${soort}" hidden>
      ${typeKeuze(soort)}
      ${invoer(`nieuw-${soort}`, 'Merk en model', '', '', h`maxlength="60"`)}
      <div class="acties"><button type="button" class="btn btn-primary btn-sm" data-doe="apparaat-nieuw" data-id="${soort}">Toevoegen</button>
        <button type="button" class="btn btn-ghost btn-sm" data-doe="apparaat-open" data-id="${soort}">Annuleren</button></div>
    </div></fieldset>`;
}

const typeKeuze = (soort) => h`<div class="veld"><label for="type-${soort}">Type</label><div class="invoer"><select id="type-${soort}" name="type">${Object.entries(APPARATUUR[soort].types).map(([v, label]) => h`<option value="${v}">${label}</option>`)}</select></div></div>`;

function apparaatBlok(soort) {
  const { naam, types } = APPARATUUR[soort];
  const lijstje = actief(soort);
  return h`<section class="blok"><h2 class="h3">${naam}</h2>
    ${lijstje.length > 0 && h`<ul class="commits">${lijstje.map((a) => h`<li class="apparaat"><span><strong>${a.naam}</strong><br><span class="muted">${types[a.type]}</span></span>
      <button type="button" class="btn btn-ghost btn-sm" data-doe="apparaat-weg" data-id="${a.id}" aria-label="${a.naam} verwijderen">Verwijderen</button></li>`)}</ul>`}
    <form class="formulier" data-apparaat="${soort}" novalidate>
      ${typeKeuze(soort)}
      ${invoer(soort, 'Merk en model', '', '', h`maxlength="60"`)}
      <button class="btn btn-ghost">${naam} toevoegen</button>
    </form></section>`;
}

function schermApparatuur() {
  return h`<h1 class="h2" tabindex="-1">Je apparatuur</h1>
    <p class="lead">Kies bij elke zetting waarmee je zette. Je maalstand onthouden we per molen, want stand 12 is op elke molen anders.</p>
    ${concept?.aangeraakt.length > 0 && h`<a class="btn btn-primary" href="#/nieuw">Terug naar je zetting</a>`}
    ${apparaatBlok('machine')}${apparaatBlok('molen')}`;
}

function schermFormulier(bewerk) {
  if (!bewerk && !nogVrij()) return schermAanmelden();
  if (!bewerk && !concept) concept = nieuwConcept();
  if (!bewerk && !koffie(concept.waarden.koffie)) concept = nieuwConcept();
  if (!bewerk) {
    for (const soort of ['machine', 'molen']) {
      if (concept.waarden[soort] && !apparaatNaam(concept.waarden[soort])) concept.waarden[soort] = '';
      if (!concept.waarden[soort] && !concept.aangeraakt.includes(soort) && actief(soort).length === 1) concept.waarden[soort] = actief(soort)[0].id;
    }
  }
  const w = bewerk ? naarWaarden(bewerk) : concept.waarden;
  const koffies = alleKoffies().filter((k) => !k.op || k.id === w.koffie);
  const cijfers = h`inputmode="decimal"`;
  return h`<h1 class="h2" tabindex="-1">${bewerk ? 'Zetting aanpassen' : 'Nieuwe zetting'}</h1>
  ${!bewerk && nogVrij() < Infinity && h`<p class="hulp">Nog ${nogVrij()} ${nogVrij() === 1 ? 'zetting' : 'zettingen'} zonder account.</p>`}
  <form id="formulier" class="formulier" novalidate data-bewerk="${bewerk?.id || ''}">
    <fieldset><legend>Koffie</legend>${keuze('koffie', koffies.map((k) => [k.id, k.naam]), w.koffie)}</fieldset>
    <fieldset><legend>Methode</legend>${keuze('methode', METHODES.map((m) => [m.id, m.naam]), w.methode)}</fieldset>
    ${apparaatKeuze('machine', w.machine)}
    ${apparaatKeuze('molen', w.molen)}
    <div class="paar">
      ${invoer('dosis', 'Dosis', 'g', w.dosis, cijfers)}
      ${invoer('maalstand', 'Maalstand', '', w.maalstand, h`maxlength="20"`)}
    </div>
    ${!bewerk && h`<div class="timer">
      <output id="timer" class="timer-tijd" aria-label="Verstreken tijd">0,0</output>
      <div class="timer-knoppen">
        <button type="button" class="btn btn-primary" data-doe="timer">Start</button>
        <button type="button" class="btn btn-ghost" data-doe="timer-nul">Op nul</button>
      </div></div>`}
    <div class="paar">
      ${invoer('opbrengst', metWater(w.methode) ? 'Water' : 'In de kop', 'g', w.opbrengst, cijfers)}
      ${invoer('tijd', 'Tijd', 's', w.tijd, h`placeholder="28 of 3:10"`)}
    </div>
    <p id="hulp-americano" class="hulp"${w.methode !== 'americano' && h` hidden`}>Weeg de espresso, zonder het water dat je toevoegt.</p>
    <p class="ratio"><span class="label">ratio</span> <output id="ratio">–</output></p>
    <div class="paar">${invoer('temp', 'Temperatuur', '°C', w.temp, cijfers)}</div>
    <fieldset><legend>Smaak</legend>${keuze('smaak', Object.entries(SMAAK), w.smaak, 'keuze-gelijk')}</fieldset>
    <fieldset><legend>Cijfer</legend>${keuze('cijfer', ['1', '2', '3', '4', '5'].map((n) => [n, n]), w.cijfer, 'keuze-gelijk')}</fieldset>
    <div class="veld"><label for="f-notitie">Notitie</label>
      <textarea id="f-notitie" name="notitie" rows="3" maxlength="300">${w.notitie || ''}</textarea></div>
    <div class="acties">
      <button class="btn btn-primary">${bewerk ? 'Wijzigingen opslaan' : 'Zetting opslaan'}</button>
      ${bewerk ? h`<a class="btn btn-ghost" href="#/zetting/${bewerk.id}">Annuleren</a>` : h`<button type="button" class="btn btn-ghost" data-doe="leegmaken">Leegmaken</button>`}
    </div>
  </form>`;
}

function schermZetting(s) {
  const k = koffie(s.koffie);
  const vorige = vorigeZetting(staat.shots, s);
  const verschil = vorige ? diff(vorige, s, apparaatNaam) : [];
  const tip = advies(s);
  const dagen = dagenSindsBranden(s.branddatum, s.moment);
  return h`<p class="comment">commit ${hash(s)}</p>
    <h1 class="h2" tabindex="-1">${k.naam}, ${s.methode}</h1>
    <p class="muted onder-kop">${datum(s.moment)}, ${klok(s.moment)}${dagen != null && ` · ${dagen} ${dagen === 1 ? 'dag' : 'dagen'} na branden`} ${isRelease(s) && releaseChip}</p>
    <p class="groot"><span>${ratio(s.dosis, s.opbrengst)}</span></p>
    <dl class="feiten">${velden(s).filter(([, v]) => v).map(([n, v]) => h`<div><dt>${n}</dt><dd>${v}</dd></div>`)}
      ${['machine', 'molen'].map((soort) => apparaatNaam(s[soort]) && h`<div><dt>${soort}</dt><dd>${apparaatNaam(s[soort])}</dd></div>`)}
      ${s.smaak && h`<div><dt>smaak</dt><dd>${SMAAK[s.smaak]}</dd></div>`}
      ${s.cijfer && h`<div><dt>cijfer</dt><dd>${s.cijfer}/5</dd></div>`}</dl>
    ${s.notitie && h`<p class="notitie">${s.notitie}</p>`}
    ${tip ? h`<section class="tip"><h2 class="h3">${tip.kop}</h2><p>${tip.tekst}</p></section>`
      : h`<section class="tip"><h2 class="h3">Al geproefd?</h2><p>Geef aan of hij te zuur, te bitter of in balans was. Dan krijg je een tip voor de volgende.</p><a class="btn btn-dark btn-sm" href="#/bewerk/${s.id}">Smaak invullen</a></section>`}
    ${vorige && h`<section class="terminal diff"><h2 class="diff-kop"><span class="prompt">$</span> git diff <a href="#/zetting/${vorige.id}">${hash(vorige)}</a></h2>
      ${verschil.length ? verschil.map((d) => h`<p class="min">- ${d.naam} ${d.oud}</p><p class="ok">+ ${d.naam} ${d.nieuw}</p>`) : h`<p>Zelfde recept als je vorige zetting.</p>`}</section>`}
    <div class="acties">
      <button type="button" class="btn btn-primary" data-doe="opnieuw" data-id="${s.id}">Zet opnieuw</button>
      <button type="button" class="btn btn-ghost" data-doe="release" data-id="${s.id}">${isRelease(s) ? 'Geen release meer' : 'Maak release'}</button>
      <a class="btn btn-ghost" href="#/bewerk/${s.id}">Aanpassen</a>
      <button type="button" class="btn btn-ghost" data-doe="verwijder" data-id="${s.id}">Verwijderen</button>
    </div>`;
}

function koffieLijst(koffies) {
  return h`<ul class="koffies">${koffies.map((k) => {
    const aantal = staat.shots.filter((s) => s.koffie === k.id).length;
    return h`<li><a href="#/koffie/${k.id}">
      ${k.foto ? h`<img src="${k.foto}" alt="" width="88" height="88">` : h`<span class="geen-foto" aria-hidden="true">${k.naam.slice(0, 1).toUpperCase()}</span>`}
      <span><strong class="h3">${k.naam}</strong>
      <span class="muted">${k.land || k.brander || 'Eigen koffie'}${k.op && ' · op'}</span>
      <span class="label">${aantal === 0 ? 'nog niet gezet' : `${aantal} ${aantal === 1 ? 'zetting' : 'zettingen'}`}</span></span></a></li>`;
  })}</ul>`;
}

function schermKoffies() {
  return h`<h1 class="h2" tabindex="-1">Koffies</h1>${koffieLijst(alleKoffies())}
    <section class="blok"><h2 class="h3">Andere koffie toevoegen</h2>
    <form id="koffie-formulier" class="formulier" novalidate>
      ${invoer('naam', 'Naam', '', '', h`maxlength="40"`)}
      ${invoer('brander', 'Brander', '', '', h`maxlength="60"`)}
      ${invoer('kenmerk', 'Smaaknotities', '', '', h`maxlength="200"`)}
      <button class="btn btn-ghost">Koffie toevoegen</button>
    </form></section>`;
}

function schermKoffie(k) {
  const eigen = !vasteIds.includes(k.id);
  const shots = opVolgorde().filter((s) => s.koffie === k.id);
  const branddatum = staat.branddata[k.id] || '';
  const dagen = dagenSindsBranden(branddatum, Date.now());
  const r = k.recept;
  return h`${k.foto && h`<img class="koffie-foto" src="${k.foto}" alt="Zak ${k.naam} van DVLPR. Coffee" width="600" height="600">`}
    <h1 class="h2" tabindex="-1">${k.naam}</h1>
    <p class="muted onder-kop">${eigen ? k.brander || 'Eigen koffie' : `${k.land}, ${k.herkomst}`}</p>
    <dl class="feiten feiten-breed">
      ${(k.smaak || !eigen) && h`<div><dt>smaak</dt><dd>${k.smaak || 'Volgt nog'}</dd></div>`}
      ${!eigen && h`<div><dt>geschikt voor</dt><dd>${k.zetmethodes || 'Volgt nog'}</dd></div>
      <div><dt>recept van de brander</dt><dd>${typeof r === 'string' ? r : r ? `${r.methode}: ${getal(r.dosis)} g → ${getal(r.opbrengst)} g in ${tijd(r.tijd)}, ${getal(r.temp)} °C` : 'Volgt nog'}</dd></div>`}
    </dl>
    <div class="veld"><label for="branddatum">Branddatum van je huidige zak</label>
      <div class="invoer"><input type="date" id="branddatum" data-koffie="${k.id}" value="${branddatum}" max="${dagSleutel(Date.now())}"></div>
      <p class="hulp" id="brand-hulp">${dagen == null ? 'Staat op de zak. Nieuwe zettingen onthouden dan hoe vers de koffie was.' : `${dagen} ${dagen === 1 ? 'dag' : 'dagen'} geleden gebrand.`}</p></div>
    <div class="acties"><button type="button" class="btn btn-primary" data-doe="zet-koffie" data-id="${k.id}">Zet deze koffie</button>
      ${k.shop && h`<a class="btn btn-ghost" href="${k.shop}" target="_blank" rel="noopener">Bestel in de webshop</a>`}
      ${eigen && h`<button type="button" class="btn btn-ghost" data-doe="koffie-op" data-id="${k.id}">${k.op ? 'Weer in huis' : 'Zak is op'}</button>`}
      ${eigen && !shots.length && h`<button type="button" class="btn btn-ghost" data-doe="koffie-weg" data-id="${k.id}">Verwijderen</button>`}</div>
    ${lijst(shots)}`;
}

function schermBackup() {
  const n = staat.shots.length;
  const inAccount = sessie() && !sessie().verlopen && sync.tijd;
  return h`<h1 class="h2" tabindex="-1">Meer</h1>
    ${accountBlok()}
    <section class="${toonAccount() ? 'blok' : 'stapel'}"><h2 class="h3">Je apparatuur</h2>
      <p>${['machine', 'molen'].flatMap(actief).map((a) => a.naam).join(', ') || 'Nog geen koffiemachine of koffiemolen ingesteld.'}</p>
      <a class="btn btn-ghost naar-apparatuur" href="#/apparatuur">Machine en molen beheren</a></section>
    <section class="blok"><h2 class="h3">Back-up</h2>
    <p>${inAccount ? 'Je logboek staat op dit toestel en in je account. Een back-up is een extra kopie in een bestand.' : 'Je logboek staat alleen op dit toestel. Wis je je browsergegevens, dan is het weg. Bewaar daarom af en toe een back-up.'}</p>
    <div class="acties"><button type="button" class="btn btn-primary" data-doe="exporteer"${n === 0 && !staat.koffies.length && !staat.apparaten.length && h` disabled`}>Back-up opslaan</button>
      <label class="btn btn-ghost bestand">Back-up terugzetten<input type="file" id="importeer" accept=".json,application/json"></label></div>
    <p class="hulp">${n} ${n === 1 ? 'zetting' : 'zettingen'} in je logboek. Terugzetten voegt toe wat ontbreekt en laat de rest staan.</p></section>
    <div data-installeer="meer" hidden></div>`;
}

const nietGevonden = () => h`<h1 class="h2" tabindex="-1">Niet gevonden</h1><p class="lead">Deze pagina of zetting bestaat niet meer.</p><a class="btn btn-primary" href="#/">Naar je logboek</a>`;

/* ---------- Navigatie ---------- */

let vorigeHash = null;
function toon() {
  clearInterval(tik);
  const [pad, id] = location.hash.replace(/^#\/?/, '').split('/');
  const s = zetting(id);
  const k = koffie(id);
  // Link vanaf de webshop of een QR-code: #/zet/source opent het formulier met die koffie.
  // Een zetting die al bezig is blijft staan, alleen de koffie wisselt.
  if (pad === 'zet') {
    if (k && !concept) concept = nieuwConcept(id);
    else if (k) { concept.waarden.koffie = id; vulVoorin(concept); }
    bewaarConcept();
    location.replace('#/nieuw');
    return;
  }
  if (pad === 'proef') { // toont het inlogblok zolang LOGIN_OPEN uit staat
    try { localStorage.setItem(PROEF, '1'); } catch { /* geen opslag beschikbaar */ }
    location.replace('#/backup');
    return;
  }
  const [menu, inhoud] = {
    '': () => ['log', schermLog()],
    nieuw: () => ['nieuw', schermFormulier()],
    bewerk: () => ['log', s ? schermFormulier(s) : nietGevonden()],
    zetting: () => ['log', s ? schermZetting(s) : nietGevonden()],
    koffies: () => ['koffies', schermKoffies()],
    koffie: () => ['koffies', k ? schermKoffie(k) : nietGevonden()],
    backup: () => ['backup', schermBackup()],
    apparatuur: () => ['backup', schermApparatuur()],
  }[pad]?.() || ['', nietGevonden()];
  scherm.innerHTML = inhoud.s;
  for (const a of document.querySelectorAll('[data-menu]')) {
    if (a.dataset.menu === menu) a.setAttribute('aria-current', 'page');
    else a.removeAttribute('aria-current');
  }
  toonInstalleer();
  if (document.getElementById('formulier')) werkFormulierBij();
  if (document.getElementById('timer')) toonTimer();
  if (vorigeHash !== null && vorigeHash !== location.hash) {
    scrollTo(0, 0);
    scherm.querySelector('h1')?.focus({ preventScroll: true });
  }
  vorigeHash = location.hash;
}

function ga(doel) {
  if (location.hash === doel) toon();
  else location.hash = doel;
}

/* ---------- Formulier ---------- */

const formulier = () => document.getElementById('formulier');

function werkFormulierBij() {
  const f = formulier();
  const w = Object.fromEntries(new FormData(f));
  document.getElementById('ratio').textContent = ratio(parseGetal(w.dosis), parseGetal(w.opbrengst)) || '–';
  f.querySelector('label[for="f-opbrengst"]').textContent = metWater(w.methode) ? 'Water' : 'In de kop';
  document.getElementById('hulp-americano').hidden = w.methode !== 'americano';
}

const verstreken = () => stopwatch.verstreken + (stopwatch.start ? Date.now() - stopwatch.start : 0);

function toonTimer() {
  const uit = document.getElementById('timer');
  const knop = document.querySelector('[data-doe="timer"]');
  const teken = () => {
    const sec = Math.floor(verstreken() / 100) / 10;
    uit.textContent = sec < 60 ? sec.toFixed(1).replace('.', ',') : tijd(Math.floor(sec));
  };
  clearInterval(tik);
  teken();
  if (stopwatch.start) tik = setInterval(teken, 100);
  knop.textContent = stopwatch.start ? 'Stop' : stopwatch.verstreken ? 'Verder' : 'Start';
  uit.classList.toggle('loopt', !!stopwatch.start);
}

function zetTijdVeld(waarde) {
  formulier().elements.tijd.value = waarde;
  concept.waarden.tijd = waarde;
  bewaarConcept();
}

function fout(naam, tekst) {
  document.getElementById(`fout-${naam}`).textContent = tekst;
  document.getElementById(`f-${naam}`).toggleAttribute('aria-invalid', !!tekst);
}

function leesFormulier(f) {
  const w = Object.fromEntries(new FormData(f));
  const uit = {};
  let eerste = null;
  const lees = (naam, parse, verplicht, eenheid) => {
    const ruw = w[naam].trim();
    const v = parse(ruw);
    const [min, max] = LIMIETEN[naam];
    let t = '';
    if (!ruw) t = verplicht ? 'Vul dit in om op te slaan.' : '';
    else if (v == null) t = naam === 'tijd' ? 'Schrijf de tijd als 28 of 3:10.' : 'Vul een getal in, zoals 18,5.';
    else if (v < min || v > max) t = `Kies een waarde van ${min} tot ${max} ${eenheid}.`;
    fout(naam, t);
    if (t && !eerste) eerste = naam;
    uit[naam] = ruw ? v : null;
  };
  lees('dosis', parseGetal, true, 'gram');
  lees('opbrengst', parseGetal, true, 'gram');
  lees('tijd', parseTijd, false, 'seconden');
  lees('temp', parseGetal, false, '°C');
  if (eerste) {
    document.getElementById(`f-${eerste}`).focus();
    return null;
  }
  return {
    ...uit, koffie: w.koffie, methode: w.methode, maalstand: w.maalstand.trim(),
    machine: w.machine || null, molen: w.molen || null,
    smaak: w.smaak || null, cijfer: w.cijfer ? Number(w.cijfer) : null, notitie: w.notitie.trim(),
  };
}

function bewaarZetting(f) {
  if (!f.dataset.bewerk && stopwatch.start) acties.timer();
  // Wel ingevuld maar niet op Toevoegen gedrukt: neem de nieuwe apparatuur toch mee.
  for (const soort of ['machine', 'molen']) {
    if (document.getElementById(`f-nieuw-${soort}`).value.trim() && !acties['apparaat-nieuw'](soort)) return;
  }
  const gegevens = leesFormulier(f);
  if (!gegevens) return;
  const nu = Date.now();
  const oud = zetting(f.dataset.bewerk);
  if (f.dataset.bewerk && !oud) { ga('#/'); return; }
  if (!oud && !nogVrij()) { toon(); return; } // in een ander tabblad vol gelogd of uitgelogd
  const branddatum = oud && oud.koffie === gegevens.koffie ? oud.branddatum : staat.branddata[gegevens.koffie] || null;
  const s = { ...(oud || { id: nieuwId(), moment: nu }), ...gegevens, branddatum, gewijzigd: nu };
  const gelukt = wijzig((st) => {
    if (oud) {
      st.shots = st.shots.map((x) => (x.id === s.id ? s : x));
      if (isRelease(oud) && releaseSleutel(oud) !== releaseSleutel(s)) delete st.releases[releaseSleutel(oud)];
    } else st.shots.push(s);
  });
  if (!gelukt) return;
  if (!oud) {
    wisConcept();
    navigator.storage?.persist?.().catch(() => {});
  }
  meld(oud ? 'Wijzigingen opgeslagen.' : 'Zetting opgeslagen.');
  ga(`#/zetting/${s.id}`);
}

/* ---------- Acties ---------- */

const acties = {
  async installeer() {
    const verzoek = installeerbaar;
    if (!verzoek) return;
    installeerbaar = null; // Chrome staat elk verzoek maar één keer toe
    try { await verzoek.prompt(); await verzoek.userChoice; } catch { /* venster kon niet open */ }
    toonInstalleer();
  },
  'installeer-weg'() {
    try { localStorage.setItem(INSTALLEER_WEG, '1'); } catch { /* geen opslag beschikbaar */ }
    toonInstalleer();
    meld('Installeren kan later nog onder Meer.');
  },
  timer() {
    if (stopwatch.start) {
      stopwatch = { start: null, verstreken: verstreken() };
      const sec = stopwatch.verstreken / 1000;
      if (!concept.aangeraakt.includes('tijd')) concept.aangeraakt.push('tijd');
      zetTijdVeld(sec < 60 ? getal(sec) : tijd(sec));
    } else {
      stopwatch.start = Date.now();
      bewaarConcept();
    }
    toonTimer();
  },
  'timer-nul'() {
    stopwatch = { start: null, verstreken: 0 };
    zetTijdVeld('');
    toonTimer();
  },
  leegmaken() {
    const { koffie: k, methode: m } = concept.waarden;
    wisConcept();
    concept = nieuwConcept(k, m);
    toon();
  },
  opnieuw(id) {
    const { koffie: k, methode, dosis, maalstand, temp, opbrengst, machine, molen } = naarWaarden(zetting(id));
    wisConcept();
    concept = {
      waarden: { koffie: k, methode, machine, molen, dosis, maalstand, temp, opbrengst: metWater(methode) ? opbrengst : '' },
      aangeraakt: [],
    };
    bewaarConcept();
    ga('#/nieuw');
  },
  'zet-koffie'(id) {
    wisConcept();
    concept = nieuwConcept(id);
    bewaarConcept();
    ga('#/nieuw');
  },
  release(id) {
    const s = zetting(id);
    const was = isRelease(s);
    if (wijzig((st) => { if (was) delete st.releases[releaseSleutel(s)]; else st.releases[releaseSleutel(s)] = id; })) {
      toon();
      scherm.querySelector('[data-doe="release"]')?.focus();
      meld(was ? 'Dit is geen release meer.' : `Dit is nu je release voor ${koffie(s.koffie).naam}, ${s.methode}.`);
    }
  },
  verwijder(id) {
    const s = zetting(id);
    const was = isRelease(s);
    const gelukt = wijzig((st) => {
      st.shots = st.shots.filter((x) => x.id !== id);
      if (was) delete st.releases[releaseSleutel(s)];
    });
    if (!gelukt) return;
    ga('#/');
    meld('Zetting verwijderd.', {
      label: 'Terugzetten',
      doe: () => {
        wijzig((st) => { st.shots.push(s); if (was) st.releases[releaseSleutel(s)] ??= id; });
        toon();
      },
    });
  },
  'koffie-op'(id) {
    if (wijzig((st) => { const k = st.koffies.find((x) => x.id === id); k.op = !k.op; })) toon();
  },
  'koffie-weg'(id) {
    const k = koffie(id);
    if (!wijzig((st) => { st.koffies = st.koffies.filter((x) => x.id !== id); delete st.branddata[id]; })) return;
    ga('#/koffies');
    meld(`${k.naam} verwijderd.`, { label: 'Terugzetten', doe: () => { wijzig((st) => st.koffies.push(k)); toon(); } });
  },
  'apparaat-open'(soort) {
    const blok = document.getElementById(`nieuw-${soort}`);
    const knop = document.querySelector(`#keuze-${soort} .apparaat-erbij`);
    const open = blok.hidden;
    blok.hidden = !open;
    knop.hidden = open;
    knop.setAttribute('aria-expanded', open);
    if (open) { document.getElementById(`type-${soort}`).focus(); return; }
    document.getElementById(`f-nieuw-${soort}`).value = '';
    fout(`nieuw-${soort}`, '');
    knop.focus();
  },
  // Voegt apparatuur toe vanuit het zetformulier en kiest die meteen. De rest van het formulier blijft staan.
  'apparaat-nieuw'(soort) {
    const veld = document.getElementById(`f-nieuw-${soort}`);
    const naam = veld.value.trim();
    if (!naam) { fout(`nieuw-${soort}`, 'Vul het merk en model in.'); veld.focus(); return false; }
    const a = { id: nieuwId(), soort, naam, type: document.getElementById(`type-${soort}`).value, weg: false };
    if (!wijzig((st) => st.apparaten.push(a))) return false;
    document.getElementById(`keuze-${soort}`).outerHTML = apparaatKeuze(soort, a.id).s;
    const gekozen = document.querySelector(`#keuze-${soort} input:checked`);
    gekozen.dispatchEvent(new Event('input', { bubbles: true }));
    gekozen.focus();
    meld(`${naam} toegevoegd.`);
    return true;
  },
  'apparaat-weg'(id) {
    const a = staat.apparaten.find((x) => x.id === id);
    const gebruikt = staat.shots.some((s) => s[a.soort] === id);
    // Al gebruikt: verberg het, zodat oude zettingen de naam houden.
    const gelukt = wijzig((st) => {
      if (gebruikt) st.apparaten.find((x) => x.id === id).weg = true;
      else st.apparaten = st.apparaten.filter((x) => x.id !== id);
    });
    if (!gelukt) return;
    toon();
    meld(`${a.naam} verwijderd.`, {
      label: 'Terugzetten',
      doe: () => { wijzig((st) => { st.apparaten = [...st.apparaten.filter((x) => x.id !== id), a]; }); toon(); },
    });
  },
  login() { login(location.hash === '#/nieuw' ? '#/nieuw' : '', wensen).catch(() => meld('Inloggen lukt niet. Probeer het later opnieuw.')); },
  synchroniseer() { doeSync(); },
  async loguit() {
    if (sync.fout !== 'ander') await doeSync();
    sync = { bezig: false, fout: null, tijd: null };
    if (!loguit()) { toon(); meld('Je bent uitgelogd. Je logboek staat nog op dit toestel.'); }
  },
  async 'account-wis'() {
    if (!confirm('Je logboek uit je account verwijderen? Op dit toestel blijft het staan. Daarna word je uitgelogd. Wil je verder loggen, dan moet je je opnieuw aanmelden.')) return;
    clearTimeout(syncKlok);
    if (sync.bezig) { meld('Je logboek wordt nog bijgewerkt. Probeer het zo opnieuw.'); return; }
    try { await wisUitAccount(); } catch (e) { meld(FOUTEN[e.soort] || FOUTEN.mislukt); return; }
    sync = { bezig: false, fout: null, tijd: null };
    if (!loguit()) { toon(); meld('Je logboek is uit je account verwijderd.'); }
  },
  async 'account-vervang'() {
    if (!confirm('Het logboek op dit toestel vervangen door dat van dit account? Maak eerst een back-up als je het wilt bewaren.')) return;
    if (!bewaar(legeStaat())) { meld(FOUTEN.toestel); return; }
    wisBasis();
    staat = laad();
    wisConcept();
    await doeSync();
  },
  async exporteer() {
    const naam = `dvlpr-zetlogboek-${dagSleutel(Date.now())}.json`;
    const bestand = new File([JSON.stringify(staat, null, 2)], naam, { type: 'application/json' });
    if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [bestand] })) {
      try { await navigator.share({ files: [bestand] }); return; } catch (e) { if (e.name === 'AbortError') return; }
    }
    const a = document.createElement('a');
    a.href = URL.createObjectURL(bestand);
    a.download = naam;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 60000);
    meld('Back-up gemaakt.');
  },
};

async function importeer(invoerVeld) {
  const bestand = invoerVeld.files[0];
  invoerVeld.value = '';
  if (!bestand) return;
  let extra;
  try {
    extra = normaliseer(JSON.parse(await bestand.text()), vasteIds);
  } catch {
    meld('Dit bestand is geen back-up van het zetlogboek. Er is niets veranderd.');
    return;
  }
  const { staat: samen, nieuw } = voegSamen(staat, extra);
  if (wijzig((st) => Object.assign(st, samen))) {
    toon();
    meld(nieuw === 0 ? 'Alle zettingen stonden er al.' : `${nieuw} ${nieuw === 1 ? 'zetting' : 'zettingen'} teruggezet.`);
  }
}

async function wijzigToestemming(vak) {
  const { toestemming: soort } = vak.dataset;
  const aan = vak.checked;
  if (!sessie() || sessie().verlopen) { wensen[soort] = aan; return; }
  vak.disabled = true;
  try {
    const bevestigen = await zetToestemming(soort, aan);
    meld(bevestigen ? 'Bevestig je aanmelding via de e-mail die je krijgt.' : aan ? 'Toestemming opgeslagen.' : 'Toestemming ingetrokken.');
  } catch (e) {
    vak.checked = !aan;
    meld(e.soort === 'offline' ? 'Je bent offline. Er is niets gewijzigd.' : 'Opslaan lukt niet. Er is niets gewijzigd.');
  }
  vak.disabled = false;
}

/* ---------- Gebeurtenissen ---------- */

scherm.addEventListener('click', (e) => {
  const knop = e.target.closest('[data-doe]');
  if (knop) acties[knop.dataset.doe](knop.dataset.id);
});

scherm.addEventListener('input', (e) => {
  const f = formulier();
  if (!f || !f.contains(e.target)) return;
  const { name, value } = e.target;
  const nieuw = e.target.closest('.nieuw-apparaat');
  if (nieuw) { fout(`nieuw-${nieuw.dataset.soort}`, ''); return; }
  if (!f.dataset.bewerk) {
    concept.waarden[name] = value;
    if (!concept.aangeraakt.includes(name)) concept.aangeraakt.push(name);
    if (['koffie', 'methode', 'machine', 'molen'].includes(name)) {
      vulVoorin(concept);
      for (const veld of [...VOORINVUL, 'opbrengst', 'machine', 'molen']) if (f.elements[veld]) f.elements[veld].value = concept.waarden[veld];
    }
    bewaarConcept();
  }
  if (document.getElementById(`fout-${name}`)) fout(name, '');
  werkFormulierBij();
});

// Enter bij nieuwe apparatuur voegt die toe, in plaats van de hele zetting op te slaan.
scherm.addEventListener('keydown', (e) => {
  const nieuw = e.target.closest('.nieuw-apparaat');
  if (e.key !== 'Enter' || !nieuw || e.target.tagName !== 'INPUT') return;
  e.preventDefault();
  acties['apparaat-nieuw'](nieuw.dataset.soort);
});

scherm.addEventListener('change', (e) => {
  if (e.target.id === 'importeer') importeer(e.target);
  if (e.target.dataset.toestemming) wijzigToestemming(e.target);
  if (e.target.id === 'branddatum') {
    const { value, dataset, max } = e.target;
    if (value > max) { document.getElementById('brand-hulp').textContent = 'Deze datum ligt in de toekomst. Kies de datum op de zak.'; return; }
    if (wijzig((st) => { if (value) st.branddata[dataset.koffie] = value; else delete st.branddata[dataset.koffie]; })) {
      const d = dagenSindsBranden(value, Date.now());
      document.getElementById('brand-hulp').textContent = d == null ? 'Geen branddatum ingesteld.' : `${d} ${d === 1 ? 'dag' : 'dagen'} geleden gebrand.`;
    }
  }
});

scherm.addEventListener('submit', (e) => {
  e.preventDefault();
  if (e.target.id === 'formulier') bewaarZetting(e.target);
  const { apparaat: soort } = e.target.dataset;
  if (soort) {
    const naam = e.target.elements[soort].value.trim();
    if (!naam) { fout(soort, 'Vul het merk en model in.'); document.getElementById(`f-${soort}`).focus(); return; }
    const a = { id: nieuwId(), soort, naam, type: e.target.elements.type.value, weg: false };
    if (wijzig((st) => st.apparaten.push(a))) { toon(); meld(`${naam} toegevoegd.`); document.getElementById(`f-${soort}`).focus(); }
  }
  if (e.target.id === 'koffie-formulier') {
    const w = Object.fromEntries(new FormData(e.target));
    const naam = w.naam.trim();
    if (!naam) { fout('naam', 'Geef de koffie een naam.'); document.getElementById('f-naam').focus(); return; }
    const k = { id: nieuwId(), naam, brander: w.brander.trim(), smaak: w.kenmerk.trim(), op: false };
    if (wijzig((st) => st.koffies.push(k))) { meld(`${naam} toegevoegd.`); ga(`#/koffie/${k.id}`); }
  }
});

addEventListener('hashchange', toon);
// Een ander tabblad wijzigde het logboek: neem dat over, maar gooi geen half ingevuld formulier weg.
bijWijzigingElders(() => { staat = laad(); if (!formulier() && !scherm.querySelector('form')) toon(); });

addEventListener('online', planSync);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && Date.now() - (sync.tijd || 0) > 60000) planSync();
});

toon();
rondLoginAf().then(async (gewenst) => {
  if (gewenst !== null) toon();
  if (gewenst === false) meld('Inloggen is niet gelukt. Probeer het opnieuw.');
  if (!sessie() || sessie().verlopen) return;
  await doeSync();
  if (!gewenst) return;
  if (sync.fout) meld(FOUTEN[sync.fout]);
  try {
    let bevestigen = false;
    for (const soort of Object.keys(TOESTEMMING)) if (gewenst[soort]) bevestigen = await zetToestemming(soort, true) || bevestigen;
    if (bevestigen) meld('Bevestig je aanmelding via de e-mail die je krijgt.');
  } catch {
    meld('Je toestemming is niet opgeslagen. Je kunt die geven onder Meer.');
  }
  ververs();
});
if ('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(() => {});
