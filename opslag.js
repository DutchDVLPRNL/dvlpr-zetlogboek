// Alles staat op het toestel zelf (localStorage). Wie inlogt, bewaart het ook bij het account: zie account.js.
import { KOFFIES } from './koffies.js';
import { legeStaat, normaliseer } from './logic.js';

const SLEUTEL = 'dvlpr-zetlogboek';
const BASIS = SLEUTEL + '-basis';
export const vasteIds = KOFFIES.map((k) => k.id);

export function laad() {
  let ruw = null;
  try {
    ruw = localStorage.getItem(SLEUTEL);
    if (ruw) return normaliseer(JSON.parse(ruw), vasteIds);
  } catch {
    // Onleesbaar: bewaar een kopie in plaats van die te overschrijven.
    try { if (ruw) localStorage.setItem(SLEUTEL + '-beschadigd', ruw); } catch { /* geen opslag beschikbaar */ }
  }
  // Zonder logboek ook geen basis. Anders lijkt het bij synchroniseren alsof alles gewist is.
  wisBasis();
  return legeStaat();
}

// Geeft false terug als het toestel niet wil opslaan (vol, of privévenster).
export function bewaar(staat) {
  try {
    localStorage.setItem(SLEUTEL, JSON.stringify(staat));
    return true;
  } catch {
    return false;
  }
}

// De basis: het logboek zoals toestel en account het laatst gemeen hadden, van welke klant en van wanneer.
export function leesBasis() {
  try {
    const b = JSON.parse(localStorage.getItem(BASIS));
    return b ? { ...b, staat: normaliseer(b.staat, vasteIds) } : null;
  } catch {
    return null;
  }
}
export function bewaarBasis(basis) {
  // Een oude basis is veilig (dan wordt opnieuw vergeleken), dus mislukken mag.
  try { localStorage.setItem(BASIS, JSON.stringify(basis)); } catch { /* opslag vol */ }
}
export function wisBasis() {
  try { localStorage.removeItem(BASIS); } catch { /* geen opslag beschikbaar */ }
}

export function bijWijzigingElders(fn) {
  addEventListener('storage', (e) => { if (e.key === SLEUTEL || e.key === null) fn(); });
}

export function nieuwId() {
  return [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
