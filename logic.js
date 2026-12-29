// Rekenregels, zonder scherm of opslag, zodat ze los te testen zijn.
import { APPARATUUR, METHODES } from './koffies.js';

export const LIMIETEN = {
  dosis: [1, 250], opbrengst: [1, 5000], tijd: [1, 3600], temp: [20, 100],
};
const SMAKEN = ['zuur', 'balans', 'bitter'];

export function parseGetal(tekst) {
  const t = String(tekst ?? '').trim().replace(',', '.');
  return /^\d+(\.\d+)?$/.test(t) ? Number(t) : null;
}

// "28", "28,5" of "3:10"
export function parseTijd(tekst) {
  const t = String(tekst ?? '').trim();
  const m = /^(\d{1,2}):([0-5]\d)$/.exec(t);
  return m ? Number(m[1]) * 60 + Number(m[2]) : parseGetal(t);
}

export function getal(n) {
  return n == null ? '' : String(Math.round(n * 10) / 10).replace('.', ',');
}

export function tijd(sec) {
  if (sec == null) return '';
  if (sec < 60) return getal(sec) + ' s';
  const s = Math.round(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function ratio(dosis, opbrengst) {
  return dosis > 0 && opbrengst > 0 ? '1:' + getal(opbrengst / dosis) : null;
}

export function dagSleutel(moment) {
  const d = new Date(moment);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

// Hele dagen tussen branddatum (JJJJ-MM-DD) en een moment. Null als de datum ontbreekt of later valt.
export function dagenSindsBranden(branddatum, moment) {
  if (!branddatum) return null;
  const dagen = Math.round((Date.parse(dagSleutel(moment)) - Date.parse(branddatum)) / 864e5);
  return dagen >= 0 ? dagen : null;
}

// Eén tip per keer: wie twee dingen tegelijk verandert, weet niet wat werkte.
export function advies(shot) {
  const { smaak, methode, tijd: t } = shot;
  if (!smaak) return null;
  if (smaak === 'balans') {
    return { kop: 'Niets aan veranderen.', tekst: 'Deze is in balans. Maak er je release van, dan vind je hem altijd terug.' };
  }
  const kort = methode === 'espresso' || methode === 'americano';
  if (smaak === 'zuur') {
    if (kort && t > 35) {
      return { kop: 'Laat iets meer doorlopen.', tekst: 'Hij liep al lang, dus fijner malen helpt waarschijnlijk niet. Houd de maalstand gelijk en ga voor een paar gram meer in de kop.' };
    }
    return { kop: 'Maal iets fijner.', tekst: 'Te zuur betekent meestal te weinig extractie. Fijner malen haalt er meer uit. Houd de rest gelijk.' };
  }
  if (kort && t != null && t < 22) {
    return { kop: 'Stop iets eerder.', tekst: 'Hij liep al snel, dus grover malen helpt waarschijnlijk niet. Houd de maalstand gelijk en ga voor een paar gram minder in de kop.' };
  }
  return { kop: 'Maal iets grover.', tekst: 'Te bitter betekent meestal te veel extractie. Grover malen haalt er minder uit. Houd de rest gelijk.' };
}

export const metWater = (methode) => METHODES.some((m) => m.id === methode && m.water);

export function velden(shot) {
  return [
    ['dosis', shot.dosis == null ? '' : getal(shot.dosis) + ' g'],
    [metWater(shot.methode) ? 'water' : 'opbrengst', shot.opbrengst == null ? '' : getal(shot.opbrengst) + ' g'],
    ['tijd', tijd(shot.tijd)],
    ['maalstand', shot.maalstand || ''],
    ['temperatuur', shot.temp == null ? '' : getal(shot.temp) + ' °C'],
  ];
}

// Verschil met de vorige zetting, als regels voor de diff.
export function diff(vorige, shot, naamVan = () => '') {
  // Een maalstand zegt alleen iets binnen dezelfde molen.
  const zelfdeMolen = (vorige.molen || null) === (shot.molen || null);
  const apparaten = ['machine', 'molen'].flatMap((soort) => {
    const [van, naar] = [naamVan(vorige[soort]), naamVan(shot[soort])];
    return van && naar && vorige[soort] !== shot[soort] ? [{ naam: soort, oud: van, nieuw: naar }] : [];
  });
  const oud = velden(vorige);
  return [...apparaten, ...velden(shot).flatMap(([naam, nieuw], i) =>
    nieuw && oud[i][1] && oud[i][1] !== nieuw && (naam !== 'maalstand' || zelfdeMolen) ? [{ naam, oud: oud[i][1], nieuw }] : [])];
}

export function vorigeZetting(shots, shot) {
  return shots
    .filter((s) => s.id !== shot.id && s.koffie === shot.koffie && s.methode === shot.methode && s.moment < shot.moment)
    .sort((a, b) => b.moment - a.moment)[0] || null;
}

export const releaseSleutel = (s) => `${s.koffie}|${s.methode}`;

export function legeStaat() {
  return { versie: 1, shots: [], koffies: [], apparaten: [], branddata: {}, releases: {} };
}

const tekst = (v, max) => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const isId = (v) => typeof v === 'string' && /^[a-z0-9-]{1,40}$/.test(v);
const isDatum = (v) => typeof v === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v));
const binnen = (v, [min, max]) => (typeof v === 'number' && v >= min && v <= max ? v : null);

// Maakt van onbekende invoer (opslag of back-up) een geldige staat. Gooit een fout als het geen logboek is.
export function normaliseer(ruw, vasteIds) {
  if (!ruw || typeof ruw !== 'object' || ruw.versie !== 1 || !Array.isArray(ruw.shots)) {
    throw new Error('Dit is geen back-up van het zetlogboek.');
  }
  const uit = legeStaat();
  const gezien = new Set(vasteIds);
  for (const k of Array.isArray(ruw.koffies) ? ruw.koffies : []) {
    if (!k || !isId(k.id) || gezien.has(k.id) || !tekst(k.naam, 40)) continue;
    gezien.add(k.id);
    uit.koffies.push({ id: k.id, naam: tekst(k.naam, 40), brander: tekst(k.brander, 60), smaak: tekst(k.smaak, 200), op: k.op === true });
  }
  const apparaatIds = new Set(); // "soort id", zodat een molen nooit als machine telt
  const alleApparaatIds = new Set();
  for (const a of Array.isArray(ruw.apparaten) ? ruw.apparaten : []) {
    if (!a || !isId(a.id) || alleApparaatIds.has(a.id) || !Object.hasOwn(APPARATUUR, a.soort) || !tekst(a.naam, 60)) continue;
    alleApparaatIds.add(a.id);
    apparaatIds.add(`${a.soort} ${a.id}`);
    const type = a.type === 'halfautomaat' ? 'piston' : a.type; // Halfautomaat bestaat niet meer: dat is nu Espressomachine
    uit.apparaten.push({ id: a.id, soort: a.soort, naam: tekst(a.naam, 60), type: Object.hasOwn(APPARATUUR[a.soort].types, type) ? type : 'anders', weg: a.weg === true });
  }
  const shotIds = new Set();
  for (const s of ruw.shots) {
    if (!s || !isId(s.id) || shotIds.has(s.id) || !gezien.has(s.koffie)) continue;
    if (!METHODES.some((m) => m.id === s.methode) || !(s.moment > 0 && s.moment < 8e15)) continue;
    const dosis = binnen(s.dosis, LIMIETEN.dosis);
    const opbrengst = binnen(s.opbrengst, LIMIETEN.opbrengst);
    if (dosis == null || opbrengst == null) continue;
    shotIds.add(s.id);
    uit.shots.push({
      id: s.id, koffie: s.koffie, methode: s.methode, moment: s.moment, gewijzigd: s.gewijzigd > 0 ? s.gewijzigd : s.moment,
      dosis, opbrengst, tijd: binnen(s.tijd, LIMIETEN.tijd), temp: binnen(s.temp, LIMIETEN.temp),
      maalstand: tekst(s.maalstand, 20), smaak: SMAKEN.includes(s.smaak) ? s.smaak : null,
      cijfer: [1, 2, 3, 4, 5].includes(s.cijfer) ? s.cijfer : null,
      machine: apparaatIds.has('machine ' + s.machine) ? s.machine : null, molen: apparaatIds.has('molen ' + s.molen) ? s.molen : null,
      notitie: tekst(s.notitie, 300), branddatum: isDatum(s.branddatum) ? s.branddatum : null,
    });
  }
  for (const [id, d] of Object.entries(ruw.branddata || {})) {
    if (gezien.has(id) && isDatum(d)) uit.branddata[id] = d;
  }
  for (const s of uit.shots) {
    if ((ruw.releases || {})[releaseSleutel(s)] === s.id) uit.releases[releaseSleutel(s)] = s.id;
  }
  return uit;
}

// Voegt een back-up toe aan wat er al staat. Bij dezelfde zetting wint de laatst gewijzigde.
export function voegSamen(nu, extra) {
  const shots = new Map(nu.shots.map((s) => [s.id, s]));
  let nieuw = 0;
  for (const s of extra.shots) {
    const bestaand = shots.get(s.id);
    if (!bestaand) nieuw++;
    if (!bestaand || s.gewijzigd > bestaand.gewijzigd) shots.set(s.id, s);
  }
  const eigen = new Set(nu.koffies.map((k) => k.id));
  const eigenApparaten = new Set(nu.apparaten.map((a) => a.id));
  const staat = {
    versie: 1,
    shots: [...shots.values()],
    koffies: [...nu.koffies, ...extra.koffies.filter((k) => !eigen.has(k.id))],
    apparaten: [...nu.apparaten, ...extra.apparaten.filter((a) => !eigenApparaten.has(a.id))],
    branddata: { ...extra.branddata, ...nu.branddata },
    releases: { ...extra.releases, ...nu.releases },
  };
  // Een bewerkte zetting kan van koffie of methode gewisseld zijn: laat geen verkeerde release achter.
  for (const [sleutel, id] of Object.entries(staat.releases)) {
    const s = shots.get(id);
    if (!s || releaseSleutel(s) !== sleutel) delete staat.releases[sleutel];
  }
  return { staat, nieuw };
}

/* ---------- Bewaren bij het account ---------- */

// Zonder lege velden, want per account past er maar 128 KB. normaliseer() vult ze weer aan.
export function compact(staat) {
  const kaal = (o) => Object.fromEntries(Object.entries(o).filter(([k, v]) => v != null && v !== '' && v !== false && !(k === 'gewijzigd' && v === o.moment)));
  return { ...staat, shots: staat.shots.map(kaal), koffies: staat.koffies.map(kaal), apparaten: staat.apparaten.map(kaal) };
}

const LIJSTEN = ['shots', 'koffies', 'apparaten'];
const opId = (lijst) => Object.fromEntries(lijst.map((x) => [x.id, x]));
const gelijk = (a, b) => JSON.stringify(a) === JSON.stringify(b);

// Zelfde inhoud, los van de volgorde. Verwacht genormaliseerde staten.
export function zelfde(a, b) {
  const kern = (st) => [...LIJSTEN.map((n) => opId(st[n])), st.branddata, st.releases].map((o) => Object.entries(o).sort(([x], [y]) => (x < y ? -1 : 1)));
  return gelijk(kern(a), kern(b));
}

// Voegt twee toestellen samen op basis van wat ze het laatst gemeen hadden. Zo verdwijnt wat ergens
// gewist is, en blijft wat ergens nieuw is. Wijzigden beide hetzelfde, dan wint de laatste zetting.
// Is het op de ene plek gewist en op de andere gewijzigd, dan blijft het staan.
export function voegDrie(basis, hier, daar) {
  const oud = basis || legeStaat();
  const kies = (b, h, d) => {
    if (gelijk(h, d) || gelijk(d, b)) return h;
    if (gelijk(h, b)) return d;
    if (h === undefined || d === undefined) return h ?? d;
    return d.gewijzigd > h.gewijzigd ? d : h;
  };
  const meng = (b, h, d) => {
    const uit = {};
    for (const k of new Set([...Object.keys(h), ...Object.keys(d)])) {
      const v = kies(b[k], h[k], d[k]);
      if (v !== undefined) uit[k] = v;
    }
    return uit;
  };
  const uit = { versie: 1 };
  for (const n of LIJSTEN) uit[n] = Object.values(meng(opId(oud[n]), opId(hier[n]), opId(daar[n])));
  for (const n of ['branddata', 'releases']) uit[n] = meng(oud[n], hier[n], daar[n]);
  // Een zetting mag niet verdwijnen omdat de koffie of molen op een ander toestel gewist is.
  const terug = (lijst, id) => {
    if (!id || uit[lijst].some((x) => x.id === id)) return;
    const x = [hier, daar, oud].flatMap((st) => st[lijst]).find((y) => y.id === id);
    if (x) uit[lijst].push(x);
  };
  for (const s of uit.shots) { terug('koffies', s.koffie); terug('apparaten', s.machine); terug('apparaten', s.molen); }
  const shots = opId(uit.shots);
  for (const [sleutel, id] of Object.entries(uit.releases)) {
    if (!shots[id] || releaseSleutel(shots[id]) !== sleutel) delete uit.releases[sleutel];
  }
  return uit;
}
