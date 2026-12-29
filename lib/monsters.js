import { redis } from "./redis";
import { normalizeMonsterName } from "./textUtils";

const SYNCED_KEY = "monsters:synced"; // [{ name, iconUrl }] — da swarfarm, sola lettura
const MANUAL_KEY = "monsters:manual"; // [{ name, iconUrl, addedBy }] — aggiunti a mano dall'Admin
const ALIASES_KEY = "monsters:aliases"; // { "nomignolo": "Nome Ufficiale" } — mappatura nomignoli di gilda

export async function getSyncedMonsters() {
  return (await redis.get(SYNCED_KEY)) || [];
}

export async function setSyncedMonsters(list) {
  await redis.set(SYNCED_KEY, list);
  await redis.set("monsters:synced:updatedAt", Date.now());
}

// Elenco dei mostri comparsi per la PRIMA volta nell'ultimo sync (ID mai
// visti in nessun sync precedente) — aggiunto il 05/08/2026 (Flora) come
// sostituto onesto del riconoscimento automatico dei collab: non sappiamo
// dire "è un collab", ma sappiamo dire "è nuovo, dagli un'occhiata",
// senza scoprirlo per caso mesi dopo come è successo con Übel.
export async function getNewMonstersSinceLastSync() {
  return (await redis.get("monsters:newSinceLastSync")) || [];
}

export async function setNewMonstersSinceLastSync(list) {
  await redis.set("monsters:newSinceLastSync", list);
}

export async function getManualMonsters() {
  return (await redis.get(MANUAL_KEY)) || [];
}

export async function addManualMonster({ name, iconUrl, addedBy }) {
  const list = await getManualMonsters();
  const clean = name.trim();
  const next = [...list.filter((m) => m.name.toLowerCase() !== clean.toLowerCase()), { name: clean, iconUrl: iconUrl || null, addedBy }];
  await redis.set(MANUAL_KEY, next);
  return next;
}

export async function removeManualMonster(name) {
  const list = await getManualMonsters();
  const next = list.filter((m) => m.name !== name);
  await redis.set(MANUAL_KEY, next);
  return next;
}

// --- Coppie collab <-> versione normale -------------------------------
// Ogni collab (LOTR, Cookie Run, Street Fighter, ...) esce con un mostro
// "gemello" non-collab: kit e stat base IDENTICI, ma unit_master_id, nome e
// aspetto diversi. Per il sito sono LO STESSO mostro: se non li unifichiamo,
// lo stesso counter giocato con l'uno o con l'altro genera due counter
// separati e le statistiche si spezzano in due.
//
// Formato salvato: { "nome gemello normalizzato": "Nome Canonico" }. Il
// nome canonico è quello che il sito userà per chiavi e confronti; per la
// visualizzazione teniamo comunque traccia di entrambi (vedi getTwinPairs).
const TWINS_KEY = "monsters:twins";

export async function getTwins() {
  return (await redis.get(TWINS_KEY)) || {};
}

// Coppia canonica <-> alternativa, come lista, per mostrarla in admin e per
// disegnare l'icona "mezza e mezza".
export async function getTwinPairs() {
  const twins = await getTwins();
  const byCanonical = new Map();
  for (const [alt, canonical] of Object.entries(twins)) {
    if (!byCanonical.has(canonical)) byCanonical.set(canonical, []);
    byCanonical.get(canonical).push(alt);
  }
  return [...byCanonical.entries()].map(([canonical, alts]) => ({ canonical, alts }));
}

export async function setTwin(altName, canonicalName) {
  const twins = await getTwins();
  const alt = (altName || "").trim();
  const canonical = (canonicalName || "").trim();
  if (!alt || !canonical) throw new Error("Servono entrambi i nomi.");
  if (normalizeMonsterName(alt) === normalizeMonsterName(canonical)) {
    throw new Error("I due nomi sono lo stesso mostro.");
  }
  twins[normalizeMonsterName(alt)] = canonical;
  await redis.set(TWINS_KEY, twins);
  return twins;
}

export async function setTwinsBulk(entries) {
  const twins = await getTwins();
  let saved = 0;
  for (const { altName, canonicalName } of entries || []) {
    const alt = (altName || "").trim();
    const canonical = (canonicalName || "").trim();
    if (!alt || !canonical) continue;
    if (normalizeMonsterName(alt) === normalizeMonsterName(canonical)) continue;
    twins[normalizeMonsterName(alt)] = canonical;
    saved++;
  }
  await redis.set(TWINS_KEY, twins);
  return { saved, total: Object.keys(twins).length };
}

// Coppie tolte a mano: la sincronizzazione non le riaggiunge da sola.
const TWINS_REJECTED_KEY = "monsters:twins-rejected";
export async function getTwinsRejected() { return (await redis.get(TWINS_REJECTED_KEY)) || []; }
// Ultime coppie aggiunte da sole dalla sincronizzazione (per vederle in Admin).
const TWINS_AUTO_KEY = "monsters:twins-auto-last";
export async function getTwinsAutoLast() { return (await redis.get(TWINS_AUTO_KEY)) || null; }
export async function setTwinsAutoLast(v) { await redis.set(TWINS_AUTO_KEY, v); }

export async function removeTwin(altName) {
  const twins = await getTwins();
  const can = twins[normalizeMonsterName(altName)];
  if (can) {
    const rej = new Set(await getTwinsRejected());
    rej.add(`${normalizeMonsterName(altName)}|${normalizeMonsterName(can)}`);
    await redis.set(TWINS_REJECTED_KEY, [...rej]);
  }
  delete twins[normalizeMonsterName(altName)];
  await redis.set(TWINS_KEY, twins);
  return twins;
}

// Mappa normalizzata "qualsiasi nome" -> "nome canonico", pronta da passare
// alle funzioni che costruiscono le chiavi. Include anche il canonico che
// punta a se stesso, così la risoluzione è sempre una sola lookup.
export async function getCanonicalNameMap() {
  const [twins, synced] = await Promise.all([getTwins(), getSyncedMonsters()]);
  const map = new Map();
  // Doppioni identici "Nome (ID x)" -> "Nome" (vedi sync, dupOf).
  for (const m of synced) if (m?.dupOf) {
    map.set(normalizeMonsterName(m.name), twins[normalizeMonsterName(m.dupOf)] || m.dupOf);
  }
  for (const [altNorm, canonical] of Object.entries(twins)) {
    map.set(altNorm, canonical);
    map.set(normalizeMonsterName(canonical), canonical);
  }
  return map;
}

export async function getAliases() {
  return (await redis.get(ALIASES_KEY)) || {};
}

export async function setAlias(nickname, officialName) {
  const aliases = await getAliases();
  aliases[nickname.trim()] = officialName.trim();
  await redis.set(ALIASES_KEY, aliases);
  return aliases;
}

export async function setAliasesBulk(entries) {
  const aliases = await getAliases();
  for (const [nickname, officialName] of Object.entries(entries)) {
    if (nickname?.trim() && officialName?.trim()) aliases[nickname.trim()] = officialName.trim();
  }
  await redis.set(ALIASES_KEY, aliases);
  return aliases;
}

// Elenco completo usato dall'autocomplete: sincronizzati + manuali,
// deduplicati. Le chiavi degli alias sono anch'esse nomi validi da
// selezionare (puntano a un mostro ufficiale già presente).
export async function getFullMonsterList() {
  const [synced, manual, aliases] = await Promise.all([getSyncedMonsters(), getManualMonsters(), getAliases()]);
  const byName = new Map();
  for (const m of synced) byName.set(m.name.toLowerCase(), m);
  for (const m of manual) byName.set(m.name.toLowerCase(), m);
  const aliasEntries = Object.keys(aliases).map((nickname) => ({
    name: nickname,
    iconUrl: byName.get(aliases[nickname].toLowerCase())?.iconUrl || null,
    isAlias: true,
    officialName: aliases[nickname],
  }));
  return [...byName.values(), ...aliasEntries].sort((a, b) => a.name.localeCompare(b.name));
}

export async function isKnownMonster(name) {
  const list = await getFullMonsterList();
  const target = normalizeMonsterName(name);
  return list.some((m) => normalizeMonsterName(m.name) === target);
}

// Accuracy base della specie (da swarfarm) — serve per il blocco Combat
// Stats, perché è l'unica stat base assente dal replay di Siege. Restituisce
// una mappa { nomeNormalizzato: accuracyBase } per evitare una lettura Redis
// per ogni singolo mostro di ogni singolo counter.
// Lista di esclusione "non tenere mai il nome pulito" per com2us_id
// specifici, verificati a mano uno per uno (mai un'automatismo silenzioso
// su tutto il bestiario — lezione imparata il 05/08/2026). Salvata su
// Redis invece che scritta nel codice: aggiungerne uno nuovo da Admin ha
// effetto dal sync successivo, senza bisogno di un nuovo pacchetto.
export async function getNeverCleanIds() {
  return (await redis.get("monsters:neverCleanIds")) || [];
}

export async function addNeverCleanId(com2usId) {
  const list = await getNeverCleanIds();
  if (!list.includes(com2usId)) {
    list.push(com2usId);
    await redis.set("monsters:neverCleanIds", list);
  }
  return list;
}

export async function removeNeverCleanId(com2usId) {
  const list = (await getNeverCleanIds()).filter((id) => id !== com2usId);
  await redis.set("monsters:neverCleanIds", list);
  return list;
}

export async function getBaseAccuracyByName() {
  const [synced, aliases] = await Promise.all([getSyncedMonsters(), getAliases()]);
  const map = new Map();
  for (const m of synced) {
    if (m.baseAccuracy != null) map.set(normalizeMonsterName(m.name), m.baseAccuracy);
  }
  // I nomignoli di gilda puntano allo stesso mostro: stessa accuracy base.
  for (const [nickname, officialName] of Object.entries(aliases)) {
    const val = map.get(normalizeMonsterName(officialName));
    if (val != null) map.set(normalizeMonsterName(nickname), val);
  }
  return map;
}

// Come getBaseAccuracyByName ma restituisce TUTTE le stat base che il replay
// non contiene, più la leader skill e l'elemento. Aggiunta il 14/08/2026
// (Flora): accuracy, crit rate e crit damage variano per mostro (Camilla
// parte da 30% di crit rate, Tesarion da 25% di accuracy) e la leader skill
// alza le stat di tutta la squadra in Siege.
export async function getMonsterBaseStatsByName() {
  const [synced, aliases] = await Promise.all([getSyncedMonsters(), getAliases()]);
  const map = new Map();
  for (const m of synced) {
    map.set(normalizeMonsterName(m.name), {
      accuracy: m.baseAccuracy ?? undefined,
      critRate: m.baseCritRate ?? undefined,
      critDamage: m.baseCritDamage ?? undefined,
      element: m.element ?? null,
      leaderSkill: m.leaderSkill ?? null,
    });
  }
  // I nomignoli di gilda puntano allo stesso mostro: stesse stat base.
  for (const [nickname, officialName] of Object.entries(aliases)) {
    const val = map.get(normalizeMonsterName(officialName));
    if (val) map.set(normalizeMonsterName(nickname), val);
  }
  return map;
}

export async function resolveMonsterIcon(name) {
  const list = await getFullMonsterList();
  const target = normalizeMonsterName(name);
  const match = list.find((m) => normalizeMonsterName(m.name) === target);
  return match?.iconUrl || null;
}

// Toglie una coppia senza segnarla come "rifiutata" (pulizia automatica).
export async function removeTwinQuiet(altName) {
  const twins = await getTwins();
  delete twins[normalizeMonsterName(altName)];
  await redis.set(TWINS_KEY, twins);
}
