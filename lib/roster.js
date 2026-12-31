import { redis } from "./redis";

const ROSTER_KEY = "guild:roster"; // [{ nickname, grade }]

// Toglie accenti e caratteri speciali (trattini, underscore, spazi...) per
// il confronto: "-Ròb-" e "rob" combaciano, ma "Robe" no (resta un
// confronto ESATTO dopo la pulizia, non "contiene").
export function normalizeNickname(s) {
  return (s || "")
    .normalize("NFD").replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
}

export async function getRoster() {
  return (await redis.get(ROSTER_KEY)) || [];
}

// Sovrascrive il roster condiviso (unico per tutta la gilda: chi lo carica
// non conta, il contenuto è lo stesso per tutti visto che riflette la
// gilda intera). Chiamato dall'API roster upload.
export async function setRoster(entries) {
  await redis.set(ROSTER_KEY, entries);
  await redis.set("guild:roster:updatedAt", Date.now());
}

export function findRosterEntry(roster, nickname) {
  const clean = normalizeNickname(nickname);
  return roster.find((r) => normalizeNickname(r.nickname) === clean) || null;
}
