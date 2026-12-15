import { redis } from "./redis";
import { newId } from "./defs";
import { getFullMonsterList, getCanonicalNameMap, getMonsterBaseStatsByName } from "./monsters";
import { canonicalMonsterName, normalizeMonsterName } from "./textUtils";
import { orderedTeamKey } from "./siegeLogParser";
import { describeRuneSets, describeRuneMainStats, computeCombatStats, computeTeamBonusPct, RUNE_SET_BY_ID } from "./runeSets";
import { describeUnitArtifacts } from "./artifactEffects";
import { describeUnitRelic } from "./relicEffects";
import { getRoster } from "./roster";
import { listDefenseBattlesForBuilds } from "./guildDefenses";

// ---------------------------------------------------------------------------
// DEF BUILDS (13/12/2026, Flora): una scheda per ogni squadra di DIFESA siege
// (le varianti con leader diverso sono schede diverse), costruita sulla copia
// con il win rate migliore tra tutte quelle dei giocatori. Serve da guida di
// runaggio per chi deve costruire le difese. Di cosa attacca la difesa non ci
// importa: contano solo la squadra, chi la usa, come è runata e come va.
//
// Dati (tutti dal plugin SWEX, vedi app/api/ingest/def-builds):
//   defb:deckStat   deck_id -> { wiz, ... } dalla scheda iniziale (serve solo a sapere chi manca: il WR NON si legge da qui, il giocatore può azzerarlo)
//   WR: dalle battaglie dei log di difesa (Difese Gilda, stagione corrente), per giocatore + squadra
//   defb:team       deck_id -> { wiz, base, units[] }    squadra (aprendo il giocatore)
//   defb:equip      deck_id -> { wiz, at, units[] }      rune/artefatti/relic (toccando un mostro)
//   defb:names      wizard_id -> nome
//   defb:siegeIds   set degli id siege visti (per "ricontrolla a ogni siege")
// Schede:
//   defb:cards (set di id) + defb:card:{id}; defb:tomb:{teamKey} = scheda eliminata.
//   defb:arch (set) + defb:arch:{id} = ARCHIVIO: difese che il giocatore ha eliminato in gioco
//   (sparite dalla scheda iniziale della siege). Non è legato alla stagione: i giocatori
//   cambiano difesa più volte nella stessa stagione e quelle vecchie possono tornare utili.
//
// Regole concordate:
//  - nessuna soglia minima di battaglie per APPARIRE (le difese servono subito
//    ai ragazzi); basta che la copia sia stata usata almeno una volta, perché
//    senza battaglie non c'è nessun win rate. Il punteggio di Wilson serve solo
//    a SCEGLIERE tra due copie, mai a escluderne una.
//  - si ricontrolla ad ogni siege, e in più ogni volta che SWEX invia dati (force): la scheda automatica si sostituisce
//    solo se spunta una copia davvero migliore (a parità resta la corrente);
//  - una scheda modificata a mano non viene mai toccata: se spunta una copia
//    migliore nasce una "proposta automatica" collegata, e i gestori scelgono
//    se tenere entrambe, solo l'automatica o solo la manuale;
//  - una scheda eliminata (o una proposta scartata) non risorge finché non
//    compare una copia chiaramente migliore.
// ---------------------------------------------------------------------------

export const MIN_BATTLES = 1;       // una copia mai usata non ha win rate
export const MIN_WR = 0.2;           // sotto questo win rate la difesa non compare (15/12/2026, Flora: "troppa roba inutile")
export const RECHECK_EVERY = 1;     // siege (e in più a ogni invio di dati da SWEX: reevaluate({ force: true }))
export const EPS = 0.005;           // "migliore" = punteggio di Wilson più alto di almeno questo
export const CLEARLY_BETTER = 0.15; // per far risorgere ciò che un gestore ha tolto
export const FEW_BATTLES = 5;       // sotto questo numero la scheda dice "poche battaglie"

const K = {
  stat: "defb:deckStat",
  team: "defb:team",
  equip: "defb:equip",
  names: "defb:names",
  sieges: "defb:siegeIds",
  cards: "defb:cards",
  card: (id) => `defb:card:${id}`,
  tomb: (tk) => `defb:tomb:${tk}`,
  arch: "defb:arch", // archivio: difese eliminate in gioco dai giocatori (non legato alla stagione)
  archCard: (id) => `defb:arch:${id}`,
};

// Limite inferiore dell'intervallo di Wilson (95%) per una proporzione.
export function wilson(wins, total) {
  if (!total) return 0;
  const z = 1.96;
  const p = wins / total;
  const d = 1 + (z * z) / total;
  const c = p + (z * z) / (2 * total);
  const m = z * Math.sqrt((p * (1 - p)) / total + (z * z) / (4 * total * total));
  return (c - m) / d;
}

const num = (v) => (Number.isFinite(Number(v)) ? Number(v) : 0);
const isId = (v) => Number.isInteger(v) && v > 0;

// --------------------------- validazione ingresso ---------------------------

async function rosterIds() {
  const roster = await getRoster();
  return new Set(roster.map((r) => r.wizardId).filter((x) => x != null));
}

// Un'unità arriva già ridotta dal plugin; qui si ripulisce e si limita.
function cleanUnit(u) {
  if (!u || !isId(u.masterId)) return null;
  const arr = (a, n) => (Array.isArray(a) ? a.slice(0, n) : []);
  return {
    unitId: u.unitId ?? null,
    masterId: u.masterId,
    level: num(u.level),
    base: u.base ? { hp: num(u.base.hp), atk: num(u.base.atk), def: num(u.base.def), spd: num(u.base.spd), resistance: num(u.base.resistance) } : null,
    runes: arr(u.runes, 6).map((r) => ({ set_id: r.set_id, slot_no: r.slot_no, pri_eff: r.pri_eff, sec_eff: r.sec_eff, prefix_eff: r.prefix_eff })),
    artifacts: arr(u.artifacts, 2).map((a) => ({ type: a.type, attribute: a.attribute, slot: a.slot, pri_effect: a.pri_effect, sec_effects: arr(a.sec_effects, 8) })),
    relics: arr(u.relics, 1).map((r) => ({ type: r.type, pri_effect: r.pri_effect, sec_effect: r.sec_effect, upgrade_curr: r.upgrade_curr })),
  };
}

// Chi può modificare, eliminare e decidere le proposte di DEF BUILDS (13/12/2026,
// Flora): Admin, Revisore Counters e Siege Leader.
export function canManageDefBuilds(user) {
  return user?.role === "admin" || user?.role === "reviewer" || user?.role === "siege_leader";
}

// ------------------------------- salvataggi -------------------------------

// Scheda iniziale: win rate di TUTTE le difese della gilda.
// Archivio: la difesa eliminata in gioco si conserva con rune, WR e proprietario.
// Idempotente: una difesa già archiviata non si riscrive.
async function archiveCard(card) {
  const id = `dfa${card.deckId}`;
  if (await redis.get(K.archCard(id))) return false;
  await redis.set(K.archCard(id), { ...card, id, source: "auto", proposalFor: null, archived: true, archivedAt: Date.now() });
  await redis.sadd(K.arch, id);
  return true;
}
async function archiveDecks(goneIds) {
  const gone = new Set(goneIds.map(String));
  const w = await loadWorld(); // le difese sparite sono ancora nella scheda salvata
  let n = 0;
  for (const c of buildCandidates(w)) {
    if (!gone.has(String(c.deckId))) continue;
    if (await archiveCard(cardFromCandidate(c, w))) n++;
  }
  return n;
}

export async function saveDefStats(p) {
  const members = await rosterIds();
  const decks = Array.isArray(p.decks) ? p.decks : [];
  const fields = {};
  // I totali della scheda iniziale sono PER STAGIONE: ripartono da zero a ogni
  // nuova stagione (verificato sui log da luglio a dicembre: la stessa difesa
  // passa per esempio da 0/9 a 0/4 al cambio stagione). Se un totale cala
  // rispetto all'ultima lettura, il valore precedente si somma a un riporto,
  // così il win rate della scheda non si azzera mai.
  const prevAll = (await redis.hgetall(K.stat)) || {};
  for (const d of decks) {
    if (!Array.isArray(d) || !isId(d[0]) || !isId(d[1])) continue;
    if (members.size && !members.has(d[1])) continue; // solo giocatori della gilda
    const sheet = { w: num(d[2]), d: num(d[3]), l: num(d[4]) };
    const prev = prevAll[String(d[0])];
    let carry = { w: prev?.cw || 0, d: prev?.cd || 0, l: prev?.cl || 0 };
    if (prev) {
      const last = { w: prev.lw ?? prev.w ?? 0, d: prev.ld ?? prev.d ?? 0, l: prev.ll ?? prev.l ?? 0 };
      if (sheet.w < last.w || sheet.d < last.d || sheet.l < last.l) {
        carry = { w: carry.w + last.w, d: carry.d + last.d, l: carry.l + last.l };
      }
    }
    fields[String(d[0])] = {
      wiz: d[1],
      w: carry.w + sheet.w, d: carry.d + sheet.d, l: carry.l + sheet.l, // totale usato dal resto del codice
      cw: carry.w, cd: carry.d, cl: carry.l, lw: sheet.w, ld: sheet.d, ll: sheet.l,
    };
  }
  const nameFields = {};
  for (const w of Array.isArray(p.wizards) ? p.wizards : []) {
    if (Array.isArray(w) && isId(w[0]) && typeof w[1] === "string" && w[1]) nameFields[String(w[0])] = w[1].slice(0, 40);
  }
  // Difese sparite dalla scheda iniziale = eliminate dal giocatore in gioco: finiscono
  // nell'archivio. Per sicurezza si procede solo se la scheda ricevuta è completa
  // (almeno metà delle difese già note), così una risposta parziale non svuota tutto.
  let archived = 0;
  const prevIds = Object.keys(prevAll);
  const gone = prevIds.filter((id) => !(id in fields));
  if (gone.length && Object.keys(fields).length >= prevIds.length * 0.5) {
    archived = await archiveDecks(gone);
    await redis.hdel(K.stat, ...gone);
  }
  // Una difesa archiviata che ricompare nella scheda iniziale è di nuovo attiva:
  // esce dall'archivio (se sparisce ancora, ci rientra con i dati aggiornati).
  const archIds = new Set(await redis.smembers(K.arch));
  for (const id of Object.keys(fields)) {
    const aid = `dfa${id}`;
    if (archIds.has(aid)) { await redis.srem(K.arch, aid); await redis.del(K.archCard(aid)); }
  }
  if (Object.keys(fields).length) await redis.hset(K.stat, fields);
  if (Object.keys(nameFields).length) await redis.hset(K.names, nameFields);
  if (isId(p.siegeId)) await redis.sadd(K.sieges, String(p.siegeId));
  return { decks: Object.keys(fields).length, archived };
}

// Squadre di un giocatore (si apre il giocatore in gioco).
export async function saveDefTeams(p) {
  if (!isId(p.wizardId)) return { decks: 0 };
  const members = await rosterIds();
  if (members.size && !members.has(p.wizardId)) return { decks: 0 };
  const fields = {};
  for (const d of Array.isArray(p.decks) ? p.decks : []) {
    if (!isId(d.deckId)) continue;
    const units = (Array.isArray(d.units) ? d.units : [])
      .filter((u) => isId(u.masterId)).slice(0, 3)
      .map((u) => ({ unitId: u.unitId ?? null, masterId: u.masterId, level: num(u.level) }));
    if (units.length !== 3) continue;
    fields[String(d.deckId)] = { wiz: p.wizardId, base: d.baseNumber ?? null, units, at: Date.now() };
  }
  if (Object.keys(fields).length) await redis.hset(K.team, fields);
  if (typeof p.wizardName === "string" && p.wizardName) await redis.hset(K.names, { [String(p.wizardId)]: p.wizardName.slice(0, 40) });
  return { decks: Object.keys(fields).length };
}

// Rune/artefatti/relic (si tocca un mostro della difesa; al login per le proprie).
export async function saveDefEquip(p) {
  if (!isId(p.wizardId)) return { decks: 0 };
  const members = await rosterIds();
  if (members.size && !members.has(p.wizardId)) return { decks: 0 };
  const fields = {};
  for (const d of Array.isArray(p.decks) ? p.decks : []) {
    if (!isId(d.deckId)) continue;
    const units = (Array.isArray(d.units) ? d.units : []).slice(0, 3).map(cleanUnit).filter(Boolean);
    // Una build vale solo se ogni mostro ha le sue 6 rune: meglio niente che a metà.
    if (units.length !== 3 || units.some((u) => u.runes.length !== 6)) continue;
    fields[String(d.deckId)] = { wiz: p.wizardId, at: Date.now(), units };
  }
  if (Object.keys(fields).length) await redis.hset(K.equip, fields);
  if (typeof p.wizardName === "string" && p.wizardName) await redis.hset(K.names, { [String(p.wizardId)]: p.wizardName.slice(0, 40) });
  return { decks: Object.keys(fields).length };
}

// ------------------------------ costruzione schede ------------------------------

function displayUnits(names, rawUnits, baseStatsByName) {
  const raw = rawUnits.map((u, i) => ({
    name: names[i], lead: i === 0, rawRunes: u.runes, rawArtifacts: u.artifacts, rawRelics: u.relics,
    rawSpd: u.base?.spd ?? null, rawCombatBase: u.base,
  }));
  const teamBonus = computeTeamBonusPct(raw, names[0], baseStatsByName, normalizeMonsterName);
  return raw.map((u) => {
    const art = describeUnitArtifacts(u.rawArtifacts);
    return {
      name: u.name,
      lead: u.lead,
      runes: describeRuneSets(u.rawRunes),
      stats: describeRuneMainStats(u.rawRunes),
      statsFlexible: false,
      artifactLeft: art.artifactLeft,
      artifactRight: art.artifactRight,
      artifactLeftMainStat: art.artifactLeftMainStat,
      artifactRightMainStat: art.artifactRightMainStat,
      notes: [""],
      spd: u.rawSpd,
      combatStats: computeCombatStats(u.rawRunes, u.rawCombatBase, u.rawArtifacts, u.rawRelics, baseStatsByName?.get(normalizeMonsterName(u.name)), teamBonus),
      relicMainStat: describeUnitRelic(u.rawRelics),
    };
  });
}

// ------------------------------ ricalcolo ------------------------------

async function loadWorld() {
  const [stats, team, equip, names, siegeCount, monsterList, canonicalMap, baseStatsByName, cardIds, battles] = await Promise.all([
    redis.hgetall(K.stat), redis.hgetall(K.team), redis.hgetall(K.equip), redis.hgetall(K.names),
    redis.scard(K.sieges), getFullMonsterList(), getCanonicalNameMap(), getMonsterBaseStatsByName(),
    redis.smembers(K.cards), listDefenseBattlesForBuilds(),
  ]);
  const monsterByComId = new Map();
  for (const m of monsterList) if (m.com2usId) monsterByComId.set(m.com2usId, m.name);
  const cards = cardIds.length ? (await redis.mget(...cardIds.map(K.card))).filter(Boolean) : [];
  // Win rate dalle BATTAGLIE dei log di difesa (stagione corrente), per
  // giocatore + squadra (leader + altri ordinati). Mai dai totali della scheda
  // iniziale: ogni giocatore può azzerare il proprio win rate da solo.
  const nickToWiz = new Map();
  for (const [id, nm] of Object.entries(names || {})) nickToWiz.set(normalizeMonsterName(nm), Number(id));
  const battleWR = new Map();
  for (const b of battles) {
    const wid = b.wizardId ?? nickToWiz.get(normalizeMonsterName(b.ownerNick));
    if (wid == null || !Array.isArray(b.unitIds)) continue;
    const nm = b.unitIds.map((id) => monsterByComId.get(id));
    if (nm.length !== 3 || nm.some((n) => !n)) continue;
    const key = `${wid}|${orderedTeamKey(nm.map((n) => canonicalMonsterName(n, canonicalMap)))}`;
    const e = battleWR.get(key) || { w: 0, d: 0, l: 0 };
    if (b.won) e.w++; else e.l++;
    battleWR.set(key, e);
  }
  // Difese che esistono ancora in gioco = quelle presenti nell'ultima scheda iniziale.
  // Se la scheda non è mai arrivata non si filtra nulla.
  const liveDecks = stats && Object.keys(stats).length ? new Set(Object.keys(stats)) : null;
  return { stats: stats || {}, team: team || {}, equip: equip || {}, names: names || {}, siegeCount, monsterByComId, canonicalMap, baseStatsByName, cards, battleWR, liveDecks };
}

// Build = il set da 4 pezzi montato su ciascun mostro (13/12/2026, Flora): è
// quello che comanda la build. I set da 2 pezzi cambiano spesso e non contano.
// Due copie della stessa squadra con un set da 4 diverso su almeno un mostro
// sono schede DIVERSE, ognuna con il suo win rate.
// Conta come set da 4 anche con 3 sole rune (la quarta è spesso una runa di un
// altro set, tipo Intangible, ma la build è quella): così non nascono doppioni.
const FOUR_PIECE_SETS = new Set([3, 5, 8, 10, 11, 13]); // Swift, Rage, Fatal, Despair, Vampire, Violent
const SIG_VERSION = 2; // alza il numero quando cambia la regola: le schede vecchie si ricalcolano
function fourSetOf(runes) {
  const c = new Map();
  for (const r of runes || []) c.set(r.set_id, (c.get(r.set_id) || 0) + 1);
  let best = 0, bestN = 2;
  for (const [id, n] of c) if (FOUR_PIECE_SETS.has(id) && (n > bestN || (n === bestN && best && id < best))) { best = id; bestN = n; }
  return best;
}
const gk = (teamKey, sig) => (sig == null ? teamKey : `${teamKey}#${sig}`);

// Squadra, ordine e build di una copia, anche se non ha battaglie.
function resolveCopy(deckId, eq, w) {
  let units = eq.units;
  const tm = w.team[deckId];
  if (tm?.units?.length === 3 && units.every((u) => u.unitId != null)) {
    const byId = new Map(units.map((u) => [u.unitId, u]));
    const ordered = tm.units.map((u) => byId.get(u.unitId));
    if (ordered.every(Boolean)) units = ordered;
  }
  const names = units.map((u) => {
    const n = w.monsterByComId.get(u.masterId);
    return n ? canonicalMonsterName(n, w.canonicalMap) : null;
  });
  if (names.includes(null)) return null;
  const sets = units.map((u) => fourSetOf(u.runes));
  const sig = names.map((n, i) => `${normalizeMonsterName(n)}:${sets[i]}`).sort().join(",");
  const label = sets.map((id) => (id ? RUNE_SET_BY_ID[id] || `Set ${id}` : "—")).join(" / ");
  return { units, names, teamKey: orderedTeamKey(names), sig, label, base: tm?.base ?? null };
}

// Candidati: ogni copia (deck_id) con rune, mostri riconosciuti e win rate dalle battaglie.
function buildCandidates(w) {
  const out = [];
  for (const [deckId, eq] of Object.entries(w.equip)) {
    if (w.liveDecks && !w.liveDecks.has(deckId)) continue; // eliminata in gioco: non è più una difesa attiva
    const r = resolveCopy(deckId, eq, w);
    if (!r) continue;
    const st = w.battleWR.get(`${eq.wiz}|${r.teamKey}`);
    const total = st ? st.w + st.d + st.l : 0;
    if (total < MIN_BATTLES) continue; // nessuna battaglia nei log: nessun win rate
    if (st.w / total < MIN_WR) continue; // win rate troppo basso: non compare
    out.push({
      deckId: Number(deckId), wizardId: eq.wiz, owner: w.names[String(eq.wiz)] || null,
      w: st.w, d: st.d, l: st.l, total, score: wilson(st.w, total),
      teamKey: r.teamKey, sig: r.sig, label: r.label, groupKey: gk(r.teamKey, r.sig),
      names: r.names, rawUnits: r.units, capturedAt: eq.at || null, base: r.base,
    });
  }
  return out;
}

function betterCandidate(a, b) {
  if (!b) return true;
  if (a.score !== b.score) return a.score > b.score;
  if (a.total !== b.total) return a.total > b.total;
  return (a.capturedAt || 0) > (b.capturedAt || 0);
}

function cardFromCandidate(c, w, extra = {}) {
  return {
    id: newId("dfb"),
    teamKey: c.teamKey,
    buildSig: c.sig, buildLabel: c.label, sigV: SIG_VERSION,
    monsters: c.names,
    source: "auto",
    proposalFor: null,
    deckId: c.deckId,
    wizardId: c.wizardId,
    owner: c.owner,
    w: c.w, d: c.d, l: c.l, total: c.total, score: c.score,
    capturedAt: c.capturedAt,
    checkedAt: w.siegeCount,
    units: displayUnits(c.names, c.rawUnits, w.baseStatsByName),
    desc: "",
    origin: { deckId: c.deckId, score: c.score },
    createdAt: Date.now(),
    updatedAt: Date.now(),
    ...extra,
  };
}

// Sostituisce il CONTENUTO automatico di una scheda con quello di una copia
// (id, data di creazione e descrizione restano).
function refillFromCandidate(card, c, w) {
  return {
    ...card,
    buildSig: c.sig, buildLabel: c.label, sigV: SIG_VERSION,
    monsters: c.names, deckId: c.deckId, wizardId: c.wizardId, owner: c.owner,
    w: c.w, d: c.d, l: c.l, total: c.total, score: c.score,
    capturedAt: c.capturedAt, checkedAt: w.siegeCount,
    units: displayUnits(c.names, c.rawUnits, w.baseStatsByName),
    origin: { deckId: c.deckId, score: c.score },
    updatedAt: Date.now(),
  };
}

export async function reevaluate({ force = false } = {}) {
  const w = await loadWorld();
  const cands = buildCandidates(w);
  const candByDeck = new Map(cands.map((c) => [c.deckId, c]));
  const dirty = new Map(); // id -> scheda da salvare
  const created = [];
  const stat = { created: 0, replaced: 0, proposals: 0, refreshed: 0 };
  const mark = (card) => dirty.set(card.id, card);

  // 0) Schede già esistenti: quelle nate prima delle build prendono la loro
  //    build dalla copia da cui vengono; le automatiche prendono le rune nuove
  //    se la stessa difesa è stata riaperta in gioco DOPO l'ultima lettura.
  //    Le schede modificate a mano non si toccano mai (solo l'etichetta build).
  const allCards = w.cards.map((c) => ({ ...c }));
  for (const c of allCards) {
    const eq = w.equip[String(c.deckId)];
    if ((c.buildSig == null || c.sigV !== SIG_VERSION) && eq) {
      const r = resolveCopy(String(c.deckId), eq, w);
      if (r && r.teamKey === c.teamKey) { c.buildSig = r.sig; c.buildLabel = r.label; c.sigV = SIG_VERSION; mark(c); }
    }
    if (c.source !== "auto") continue;
    const cd = candByDeck.get(c.deckId);
    if (cd && cd.teamKey === c.teamKey && (cd.capturedAt || 0) > (c.capturedAt || 0)) {
      Object.assign(c, refillFromCandidate(c, cd, w), { checkedAt: c.checkedAt });
      mark(c); stat.refreshed++;
    }
  }

  const bestByGroup = new Map();
  for (const c of cands) if (betterCandidate(c, bestByGroup.get(c.groupKey))) bestByGroup.set(c.groupKey, c);
  const cardsByGroup = new Map();
  for (const c of allCards) {
    const key = gk(c.teamKey, c.buildSig);
    if (!cardsByGroup.has(key)) cardsByGroup.set(key, []);
    cardsByGroup.get(key).push(c);
  }
  const groupKeys = [...new Set([...bestByGroup.keys(), ...cardsByGroup.keys()])];
  // Lapidi: per gruppo; quelle vecchie (solo per squadra) valgono per tutte le sue build.
  const tombKeys = [...new Set(groupKeys.flatMap((g) => [g, g.split("#")[0]]))];
  const tombVals = tombKeys.length ? await redis.mget(...tombKeys.map(K.tomb)) : [];
  const tombByKey = new Map(tombKeys.map((k, i) => [k, tombVals[i]]));
  const tombByTeam = new Map(groupKeys.map((g) => [g, tombByKey.get(g) || tombByKey.get(g.split("#")[0]) || null]));
  const bestByTeam = bestByGroup;
  const teamKeys = groupKeys;
  const cardsByTeam = cardsByGroup;

  const removed = new Set();
  for (const tk of teamKeys) {
    let cards = cardsByTeam.get(tk) || [];

    // 0b) Dopo un cambio di regola due schede automatiche possono finire nella
    //     stessa build: si tiene la migliore (a parità la più recente).
    const autos = cards.filter((c) => c.source === "auto" && !c.proposalFor);
    if (autos.length > 1) {
      autos.sort((a, b) => (b.score || 0) - (a.score || 0) || (b.capturedAt || 0) - (a.capturedAt || 0));
      for (const extra of autos.slice(1)) { removed.add(extra.id); dirty.delete(extra.id); }
      cards = cards.filter((c) => !removed.has(c.id));
    }

    // 1) Numeri sempre aggiornati: ogni scheda segue il win rate della SUA copia.
    for (const c of cards) {
      const st = w.battleWR.get(`${c.wizardId}|${c.teamKey}`);
      if (!st) continue;
      const total = num(st.w) + num(st.d) + num(st.l);
      if (total !== c.total || num(st.w) !== c.w) {
        c.w = num(st.w); c.d = num(st.d); c.l = num(st.l); c.total = total; c.score = wilson(c.w, total);
        mark(c); stat.refreshed++;
      }
    }

    const rate = (c) => (c.total > 0 ? num(c.w) / c.total : 0);
    const dead = (c) => !!w.liveDecks && !w.liveDecks.has(String(c.deckId)); // la sua difesa non esiste più in gioco
    const best = bestByTeam.get(tk);
    if (!best) {
      // Nessuna copia sopra il minimo: le schede automatiche (e le proposte) spariscono.
      // Quelle modificate a mano restano sempre.
      for (const c of cards) {
        if (c.source !== "auto" || !(rate(c) < MIN_WR || dead(c))) continue;
        if (dead(c)) await archiveCard(c); // eliminata in gioco: si conserva nell'archivio
        removed.add(c.id); dirty.delete(c.id);
      }
      continue;
    }
    const tomb = tombByTeam.get(tk);
    const blockedByTomb = !!tomb && !(best.score > (tomb.score || 0) + CLEARLY_BETTER);

    const auto = cards.find((c) => c.source === "auto" && !c.proposalFor);
    const manuals = cards.filter((c) => c.source === "manual");
    const proposal = cards.find((c) => c.proposalFor);

    if (auto) {
      // 2) Scheda automatica: ricontrollo ogni RECHECK_EVERY siege.
      //    Se la sua copia è scesa sotto il minimo si cambia subito con la migliore.
      const autoBad = rate(auto) < MIN_WR || dead(auto);
      if (force || autoBad || w.siegeCount - (auto.checkedAt ?? 0) >= RECHECK_EVERY) {
        if (best.deckId !== auto.deckId && (autoBad || best.score > auto.score + EPS)) {
          if (dead(auto)) await archiveCard(auto);
          const next = refillFromCandidate(auto, best, w);
          mark(next); stat.replaced++;
        } else {
          auto.checkedAt = w.siegeCount; mark(auto);
        }
      }
      continue;
    }

    if (!manuals.length) {
      // 3) Nessuna scheda per questa squadra: si crea subito.
      if (blockedByTomb) continue;
      const card = cardFromCandidate(best, w);
      mark(card); created.push(card); stat.created++;
      continue;
    }

    // 4) Solo schede modificate a mano: mai toccarle. Se c'è una copia
    //    migliore di quella da cui sono nate, si propone la versione automatica.
    if (proposal) {
      if (best.deckId !== proposal.deckId && (rate(proposal) < MIN_WR || dead(proposal) || best.score > proposal.score + EPS)) {
        mark(refillFromCandidate(proposal, best, w));
      }
      continue;
    }
    if (blockedByTomb) continue;
    const knownDecks = new Set(manuals.map((m) => m.origin?.deckId).filter(Boolean));
    const topOrigin = Math.max(...manuals.map((m) => m.origin?.score ?? -1));
    if (knownDecks.has(best.deckId)) continue;
    if (topOrigin >= 0 && !(best.score > topOrigin + EPS)) continue;
    const dismissed = manuals.map((m) => m.dismissed).filter(Boolean);
    const dismissedHere = dismissed.some((d) => (d.deckIds || []).includes(best.deckId) && !(best.score > (d.score || 0) + CLEARLY_BETTER));
    if (dismissedHere) continue;
    const card = cardFromCandidate(best, w, { proposalFor: manuals[0].id });
    mark(card); created.push(card); stat.proposals++;
  }

  if (removed.size) for (const id of removed) { await redis.srem(K.cards, id); await redis.del(K.card(id)); }
  if (dirty.size) {
    const pipe = redis.pipeline();
    for (const card of dirty.values()) {
      pipe.set(K.card(card.id), card);
      pipe.sadd(K.cards, card.id);
    }
    await pipe.exec();
  }
  return { ...stat, siegeCount: w.siegeCount, candidates: cands.length };
}

// ------------------------------ lettura ------------------------------

// Archivio delle difese eliminate in gioco, le più recenti per prime.
export async function listArchive() {
  const ids = await redis.smembers(K.arch);
  const cards = [];
  for (const id of ids) {
    const c = await redis.get(K.archCard(id));
    if (c) cards.push({ ...c, few: c.total < FEW_BATTLES });
  }
  cards.sort((a, b) => (b.archivedAt || 0) - (a.archivedAt || 0));
  return { cards };
}

export async function listCards() {
  const w = await loadWorld();
  const perPlayerTeam = new Map();
  for (const c of w.cards) { const k = `${c.wizardId}|${c.teamKey}`; perPlayerTeam.set(k, (perPlayerTeam.get(k) || 0) + 1); }
  const cards = w.cards.map((c) => ({ ...c, few: c.total < FEW_BATTLES, sharedWR: (perPlayerTeam.get(`${c.wizardId}|${c.teamKey}`) || 0) > 1 }));
  cards.sort((a, b) => (b.score || 0) - (a.score || 0));

  // Chi manca: giocatori con difese già usate di cui non abbiamo la squadra
  // (da aprire in gioco) o le rune (da toccare un mostro).
  const needTeam = new Map(); const needEquip = new Map();
  for (const [deckId, st] of Object.entries(w.stats)) {
    const total = num(st.w) + num(st.d) + num(st.l);
    if (total < MIN_BATTLES) continue;
    const hasTeam = !!w.team[deckId] || !!w.equip[deckId];
    const hasEquip = !!w.equip[deckId];
    const name = w.names[String(st.wiz)] || `#${st.wiz}`;
    if (!hasTeam) needTeam.set(name, (needTeam.get(name) || 0) + 1);
    else if (!hasEquip) needEquip.set(name, (needEquip.get(name) || 0) + 1);
  }
  return {
    cards,
    proposals: cards.filter((c) => c.proposalFor).length,
    siegeCount: w.siegeCount,
    missing: {
      open: [...needTeam].map(([name, decks]) => ({ name, decks })).sort((a, b) => b.decks - a.decks),
      touch: [...needEquip].map(([name, decks]) => ({ name, decks })).sort((a, b) => b.decks - a.decks),
    },
  };
}

export async function getCard(id) {
  return (await redis.get(K.card(id))) || null;
}

// ------------------------------ gestione ------------------------------

const cleanText = (s, n) => (typeof s === "string" ? s.slice(0, n) : "");
const cleanList = (a, n, m) => (Array.isArray(a) ? a.slice(0, n).map((x) => cleanText(x, m)).filter((x) => x.trim()) : []);

// Modifica a mano: da qui la scheda diventa "manuale" e l'automatico non la
// tocca più (proporrà al massimo una versione affiancata).
export async function editCard(id, patch, editorNickname) {
  const card = await getCard(id);
  if (!card) return null;
  const units = card.units.map((u, i) => {
    const p = patch.units?.[i];
    if (!p) return u;
    return {
      ...u,
      runes: cleanText(p.runes, 120),
      stats: cleanText(p.stats, 120),
      artifactLeft: cleanList(p.artifactLeft, 8, 80),
      artifactRight: cleanList(p.artifactRight, 8, 80),
      artifactLeftMainStat: cleanText(p.artifactLeftMainStat, 20) || null,
      artifactRightMainStat: cleanText(p.artifactRightMainStat, 20) || null,
      relicMainStat: cleanText(p.relicMainStat, 20) || null,
      notes: cleanList(p.notes, 6, 200).length ? cleanList(p.notes, 6, 200) : [""],
    };
  });
  const next = {
    ...card, units,
    desc: cleanText(patch.desc ?? card.desc, 400),
    source: "manual",
    proposalFor: null, // una proposta modificata a mano diventa una scheda sua
    editedBy: editorNickname || null, editedAt: Date.now(), updatedAt: Date.now(),
  };
  await redis.set(K.card(id), next);
  return next;
}

// Eliminare una scheda lascia una "lapide": non risorge da sola finché non
// compare una copia chiaramente migliore.
export async function deleteCard(id) {
  const card = await getCard(id);
  if (!card) return false;
  await redis.set(K.tomb(gk(card.teamKey, card.buildSig)), { deckId: card.deckId, score: card.score ?? card.origin?.score ?? 0, at: Date.now() });
  await redis.srem(K.cards, id);
  await redis.del(K.card(id));
  return true;
}

// Decisione dei gestori su una proposta automatica collegata a una scheda manuale.
//   "both"   -> si tengono entrambe (la proposta diventa una scheda automatica normale)
//   "auto"   -> si tiene solo l'automatica (la manuale viene eliminata)
//   "manual" -> si tiene solo la manuale (la proposta viene eliminata e ricordata)
export async function decideProposal(id, choice) {
  const prop = await getCard(id);
  if (!prop || !prop.proposalFor) return { error: "Non è una proposta da decidere." };
  const manual = await getCard(prop.proposalFor);
  if (choice === "both") {
    await redis.set(K.card(id), { ...prop, proposalFor: null, updatedAt: Date.now() });
    return { ok: true };
  }
  if (choice === "auto") {
    if (manual) { await redis.srem(K.cards, manual.id); await redis.del(K.card(manual.id)); }
    await redis.set(K.card(id), { ...prop, proposalFor: null, updatedAt: Date.now() });
    return { ok: true };
  }
  if (choice === "manual") {
    if (manual) {
      const d = manual.dismissed || { deckIds: [], score: 0 };
      await redis.set(K.card(manual.id), {
        ...manual,
        dismissed: { deckIds: [...new Set([...(d.deckIds || []), prop.deckId])], score: Math.max(d.score || 0, prop.score || 0) },
      });
    }
    await redis.srem(K.cards, id);
    await redis.del(K.card(id));
    return { ok: true };
  }
  return { error: "Scelta non valida." };
}
