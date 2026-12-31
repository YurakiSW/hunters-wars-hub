import { redis } from "./redis";
import { normalizeMonsterName } from "./textUtils";
import { getCanonicalNameMap } from "./monsters";

const DEF_IDS_KEY = "def:ids"; // Set di tutti gli id Difesa
const defKey = (id) => `def:${id}`;
const defCountersKey = (id) => `def:${id}:counters`; // Set di id Counter per quella Difesa
const counterKey = (id) => `counter:${id}`;

export function newId(prefix) {
  return `${prefix}_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}

// Un mostro già disambiguato ("Nome (ID xxxxx)") è comunque lo stesso
// mostro del nome pulito — solo scritto diverso perché salvato prima che
// il doppione venisse risolto dalla sincronizzazione. Va tolto SEMPRE prima di decidere se due Difese/Counter sono
// la stessa cosa, altrimenti restano doppioni per sempre anche dopo aver
// sistemato il nome. Aggiunto l'08/08/2026 (Flora — caso Wind Stark).
const stripIdSuffix = (n) => n.replace(/ \(ID \d+\)$/, "");

// Funzione nome -> forma di confronto: niente suffisso "(ID ...)", versione
// collab riportata a quella normale, accenti e maiuscole tolti.
async function canonicalizer() {
  const map = await getCanonicalNameMap();
  return (n) => normalizeMonsterName(map.get(normalizeMonsterName(stripIdSuffix(n))) || stripIdSuffix(n));
}

export async function listDefs() {
  const ids = await redis.smembers(DEF_IDS_KEY);
  if (!ids.length) return [];

  // Stessa cura già applicata a Difese Gilda: con 100+ Difese, fare una
  // richiesta separata per ogni insieme di counter (anche se in parallelo
  // con Promise.all) significa comunque centinaia di chiamate HTTP
  // individuali verso Upstash. Una pipeline per gli insiemi ID + un mget
  // per tutti i record riduce tutto a 2-3 chiamate totali.
  const defsRaw = await redis.mget(...ids.map(defKey));
  const defs = defsRaw.filter(Boolean);
  if (!defs.length) return [];

  const pipeline = redis.pipeline();
  for (const def of defs) pipeline.smembers(defCountersKey(def.id));
  const counterIdSets = await pipeline.exec(); // stesso ordine di defs

  const allCounterIds = [];
  const idsByDef = [];
  for (let i = 0; i < defs.length; i++) {
    const cIds = counterIdSets[i] || [];
    idsByDef.push(cIds);
    allCounterIds.push(...cIds);
  }

  const allCounters = allCounterIds.length ? await redis.mget(...allCounterIds.map(counterKey)) : [];
  const counterById = new Map();
  allCounterIds.forEach((cid, i) => { if (allCounters[i]) counterById.set(cid, allCounters[i]); });

  return defs.map((def, i) => ({
    ...def,
    counters: idsByDef[i].map((cid) => counterById.get(cid)).filter(Boolean),
  }));
}

export async function getDef(id) {
  const def = await redis.get(defKey(id));
  if (!def) return null;
  const counterIds = await redis.smembers(defCountersKey(id));
  const counters = counterIds.length ? await Promise.all(counterIds.map((cid) => redis.get(counterKey(cid)))) : [];
  return { ...def, counters: counters.filter(Boolean) };
}

// Cerca una Difesa già esistente che collida con la terna proposta. Il
// PRIMO mostro è il leader per convenzione (stessa usata altrove, es.
// nell'ordinamento della pagina Counters) — niente campo esplicito, a
// differenza dei Counter che invece un campo `lead` vero ce l'hanno e non
// si affidano alla sola posizione.
//   - stesso leader + stessi altri 2 (ordine libero) -> è la STESSA difesa
//   - stessi 3 mostri ma leader diverso -> è una difesa DIVERSA (il leader
//     cambia le buff di squadra, quindi cambia davvero l'incontro)
// Restituisce { exact, sameTrioDifferentLeader } — al chiamante la scelta
// di cosa fare in ciascun caso.
export async function findMatchingDef(monsters, excludeDefId) {
  const defs = (await listDefs()).filter((d) => d.id !== excludeDefId);
  const canon = await canonicalizer();
  const [lead, ...rest] = monsters;
  const leadC = canon(lead);
  const restC = rest.map(canon).sort().join("|");
  const allC = new Set(monsters.map(canon));

  let exact = null;
  let sameTrioDifferentLeader = null;
  for (const d of defs) {
    const [dLead, ...dRest] = d.monsters;
    const dLeadC = canon(dLead);
    const dRestC = dRest.map(canon).sort().join("|");
    if (dLeadC === leadC && dRestC === restC) { exact = d; break; }
    const dAllC = new Set(d.monsters.map(canon));
    if (!sameTrioDifferentLeader && dAllC.size === allC.size && [...dAllC].every((m) => allC.has(m))) {
      sameTrioDifferentLeader = d;
    }
  }
  return { exact, sameTrioDifferentLeader };
}

export async function createDef({ monsters, desc, authorId, authorNickname, autoApprove }) {
  const id = newId("def");
  const def = {
    id,
    monsters,
    desc: desc || "",
    status: autoApprove ? "approved" : "pending",
    authorId,
    authorNickname,
    createdAt: Date.now(),
  };
  await redis.set(defKey(id), def);
  await redis.sadd(DEF_IDS_KEY, id);
  return def;
}

export async function updateDef(id, patch) {
  const def = await redis.get(defKey(id));
  if (!def) return null;
  const updated = { ...def, ...patch };
  await redis.set(defKey(id), updated);
  return updated;
}

// Toglie il pin da TUTTE le Difese in un colpo solo — serve quando il meta
// del gioco cambia e le difese fissate in cima non hanno più senso, invece
// di doverle togliere una per una.
export async function unpinAllDefs() {
  const defs = await listDefs();
  const pinned = defs.filter((d) => d.pinned);
  if (!pinned.length) return { unpinned: 0 };
  const pipeline = redis.pipeline();
  for (const d of pinned) pipeline.set(defKey(d.id), { ...d, pinned: false });
  await pipeline.exec();
  return { unpinned: pinned.length };
}

export async function deleteDef(id) {
  const counterIds = await redis.smembers(defCountersKey(id));
  if (counterIds.length) {
    await Promise.all(counterIds.map((cid) => redis.del(counterKey(cid))));
  }
  await redis.del(defCountersKey(id));
  await redis.del(defKey(id));
  await redis.srem(DEF_IDS_KEY, id);
}

// Unisce due o più Difese doppie (stesso trio di mostri, create per
// sbaglio più volte) in una sola: tutti i Counter delle "sorgenti"
// vengono spostati dentro "keepId", poi le sorgenti vengono eliminate.
// Nessun Counter viene mai perso, solo raggruppato.
export async function mergeDefs(keepId, sourceIds) {
  let movedCounters = 0;
  for (const sourceId of sourceIds) {
    if (sourceId === keepId) continue;
    const counterIds = await redis.smembers(defCountersKey(sourceId));
    for (const cid of counterIds) {
      const counter = await redis.get(counterKey(cid));
      if (!counter) continue;
      await redis.set(counterKey(cid), { ...counter, defId: keepId });
      await redis.sadd(defCountersKey(keepId), cid);
      movedCounters++;
    }
    await redis.del(defCountersKey(sourceId));
    await redis.del(defKey(sourceId));
    await redis.srem(DEF_IDS_KEY, sourceId);
  }
  return { movedCounters };
}

// Trova gruppi di DIFESE che sono in realtà la stessa difesa, comprese le
// versioni collab/normale dello stesso mostro (es. "Dark Ciri / Son Zhang
// Lao / Driana" e "Fiona / Son Zhang Lao / Driana" quando Dark Ciri e Fiona
// sono registrate come coppia). La PRIMA di ogni gruppo è quella da tenere:
// più counter e, a parità, la più vecchia.
export async function findEquivalentDefs() {
  const [defs, canon] = await Promise.all([listDefs(), canonicalizer()]);
  const groups = new Map();
  for (const d of defs) {
    const key = [...d.monsters].map(canon).sort().join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(d);
  }
  return [...groups.values()]
    .filter((g) => g.length > 1)
    .map((g) => g.sort((a, b) => b.counters.length - a.counters.length || (a.createdAt || 0) - (b.createdAt || 0) || String(a.id).localeCompare(String(b.id))));
}

export async function createCounter(defId, data, { authorId, authorNickname, autoApprove, approvedById, approvedByNickname }) {
  const id = newId("counter");
  const counter = {
    id,
    defId,
    status: autoApprove ? "approved" : "pending",
    authorId,
    authorNickname,
    approvedById: autoApprove ? (approvedById ?? authorId) : null,
    approvedByNickname: autoApprove ? (approvedByNickname ?? authorNickname) : null,
    offense: data.offense,
    lead: data.lead,
    turnOrder: data.turnOrder,
    units: data.units,
    focus: data.focus,
    strategy: data.strategy,
    warning: data.warning || "",
    tag: data.tag === "alternative" ? "alternative" : "main", // MAIN COUNTER (default) o ALTERNATIVA
    video: data.video || null,
    images: data.images || [],
    createdAt: Date.now(),
  };
  await redis.set(counterKey(id), counter);
  await redis.sadd(defCountersKey(defId), id);
  return counter;
}

// Crea in blocco molte Difese e Counter con UNA sola pipeline (una sola
// chiamata di rete), invece di una createDef/createCounter sequenziale per
// ognuno. Usato dall'import da log SWEX, dove una siege intera può
// produrre decine o centinaia di bozze in un colpo solo — farle una per
// una supererebbe facilmente il tempo limite della funzione.
// newDefs: [{ id, monsters, desc, authorId, authorNickname, autoApprove }] — id già generato con newId("def")
export async function updateCounter(id, patch) {
  const counter = await redis.get(counterKey(id));
  if (!counter) return null;
  const updated = { ...counter, ...patch, id: counter.id, defId: counter.defId };
  await redis.set(counterKey(id), updated);
  return updated;
}

export async function deleteCounter(defId, id) {
  await redis.del(counterKey(id));
  await redis.srem(defCountersKey(defId), id);
}

export async function getCounter(id) {
  return redis.get(counterKey(id));
}

export function counterHasBuildInfo(c) {
  return c.units?.some((u) => u.runes || u.artifactLeft?.length || u.artifactRight?.length);
}

// Corregge il leader di un counter usando il campo `lead` (il nome, sempre
// affidabile dal log — per convenzione in Siege il primo mostro dell'attacco
// è SEMPRE il leader) quando nessuna unità ha ancora `lead:true`. Capita sui
// counter importati automaticamente senza replay completo (vedi
// siegeStats.js: quel percorso lascia `units[].lead` a false per tutti,
// tenendo il leader vero solo in questo campo separato). Segna SOLO
// `lead:true` sull'unità giusta — l'ORDINE dell'array resta esattamente
// quello del log, non si tocca mai qui (un eventuale riordino è
// un'azione separata, a mano, dal form di modifica). Non fa nulla se il
// leader non è riconoscibile tra le unità salvate (nome diverso per
// qualche motivo) — mai una scelta a caso.
export async function fixCounterLeader(counterId) {
  const counter = await getCounter(counterId);
  if (!counter) return { ok: false, error: "Counter non trovato." };
  if (counter.units?.some((u) => u.lead)) return { ok: false, error: "Ha già un leader segnato." };
  if (!counter.lead) return { ok: false, error: "Nessun nome leader salvato su questo counter." };

  const target = normalizeMonsterName(counter.lead);
  const idx = (counter.units || []).findIndex((u) => normalizeMonsterName(u.name) === target);
  if (idx === -1) return { ok: false, error: `"${counter.lead}" non trovato tra le unità del counter.` };

  const units = counter.units.map((u, i) => ({ ...u, lead: i === idx }));
  await updateCounter(counterId, { units });
  return { ok: true };
}

// Trova gruppi di counter duplicati sulla STESSA Difesa: stesso leader
// (posizione 1), le altre 2 unit intercambiabili (non conta l'ordine).
// Anche qui i nomi passano per il canonico: due counter uguali giocati uno con
// la versione collab e uno con quella normale sono lo stesso counter.
async function findDuplicateCounters() {
  const [defs, canon] = await Promise.all([listDefs(), canonicalizer()]);
  const groups = new Map();
  for (const d of defs) {
    for (const c of d.counters) {
      const [lead, ...rest] = c.offense;
      const key = `${d.id}::${canon(lead)}::${rest.map(canon).sort().join("|")}`;
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push({ defId: d.id, defMonsters: d.monsters, counter: c });
    }
  }
  return [...groups.values()].filter((g) => g.length > 1);
}

// Cosa farebbe la pulizia dei counter doppi, senza toccare niente. REGOLA DI
// SICUREZZA: un counter scritto da una persona non si cancella MAI da solo (note
// e strategia non si ricostruiscono, un counter da Siege Log sì).
//   - gruppo con un counter umano       -> si tolgono solo i "Siege Log"
//   - gruppo di soli "Siege Log"        -> si tiene quello con la build
//   - gruppo con 2+ counter umani       -> non si tocca, si segnala
export async function planDuplicateCounters() {
  const toDelete = [];
  const needsReview = [];
  // "Da log" solo se nessuno l'ha corretto a mano: una volta che una persona
  // ci ha messo mano vale come contenuto umano a tutti gli effetti.
  const isFromLog = (e) => e.counter.authorNickname === "Siege Log" && !e.counter.manuallyEdited;
  for (const group of await findDuplicateCounters()) {
    const manual = group.filter((e) => !isFromLog(e));
    const fromLog = group.filter(isFromLog);
    if (manual.length > 1) {
      needsReview.push({ defId: group[0].defId, defMonsters: group[0].defMonsters, offense: group[0].counter.offense, authors: manual.map((e) => e.counter.authorNickname) });
      continue;
    }
    const extra = manual.length === 1
      ? fromLog
      : [...fromLog].sort((a, b) => Number(!!counterHasBuildInfo(b.counter)) - Number(!!counterHasBuildInfo(a.counter))).slice(1);
    for (const e of extra) toDelete.push({ defId: e.defId, counterId: e.counter.id, defMonsters: e.defMonsters, offense: e.counter.offense });
  }
  return { toDelete, needsReview };
}

export async function cleanupDuplicateCounters() {
  const { toDelete, needsReview } = await planDuplicateCounters();
  for (const d of toDelete) await deleteCounter(d.defId, d.counterId);
  return { removed: toDelete.length, needsReview };
}
