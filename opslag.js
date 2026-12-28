// Alles staat op het toestel zelf (localStorage). Er gaat niets naar een server.
import { KOFFIES } from './koffies.js';
import { legeStaat, normaliseer } from './logic.js';

const SLEUTEL = 'dvlpr-zetlogboek';
export const vasteIds = KOFFIES.map((k) => k.id);

export function laad() {
  let ruw = null;
  try {
    ruw = localStorage.getItem(SLEUTEL);
    return ruw ? normaliseer(JSON.parse(ruw), vasteIds) : legeStaat();
  } catch {
    // Onleesbaar: bewaar een kopie in plaats van die te overschrijven.
    try { if (ruw) localStorage.setItem(SLEUTEL + '-beschadigd', ruw); } catch { /* geen opslag beschikbaar */ }
    return legeStaat();
  }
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

export function bijWijzigingElders(fn) {
  addEventListener('storage', (e) => { if (e.key === SLEUTEL || e.key === null) fn(); });
}

export function nieuwId() {
  return [...crypto.getRandomValues(new Uint8Array(10))].map((b) => b.toString(16).padStart(2, '0')).join('');
}
