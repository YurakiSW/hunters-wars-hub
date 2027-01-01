import { NextResponse } from "next/server";
import { flagsFromSkill, mergeFlags } from "../../../../lib/skillFlags";
import { checkMonster } from "../../../../lib/skillCheck";
import { fieldsFromFlags } from "../../../../lib/speedTunerUnit";
import { setDungeonsForSpeedTuner, setEffectIcons, setSkillAudit } from "../../../../lib/speedTunerData";
import { auditSkillFinal, worst, advEventsFromSkill, mergeAdvEvents } from "../../../../lib/skillAudit";
import { setSkillRaw } from "../../../../lib/speedTunerData";
import { redis } from "../../../../lib/redis";
import { artProfile } from "../../../../lib/artProfile";

export const maxDuration = 300;

// Velocità (Flora, 21/12/2026: "dio che lenta"): le liste paginate di
// swarfarm si scaricavano UNA pagina alla volta (le ondate dei dungeon sono
// ~30 pagine). Ora: prima pagina -> si sa quante sono -> le altre in
// parallelo, 6 alla volta. Stesse chiamate di prima, solo non in fila.
// Restituisce i risultati e se è andato tutto bene (ok=false se una pagina
// fallisce: chi chiama decide se tenere il parziale, come prima).
async function fetchAllPages(firstUrl, pageSize, maxPages) {
  const get = async (url) => {
    try {
      const res = await fetch(url, { headers: { Accept: "application/json" } });
      return res.ok ? await res.json() : null;
    } catch { return null; }
  };
  const first = await get(firstUrl);
  if (!first) return { results: [], ok: false };
  const results = [...(first.results || [])];
  const total = typeof first.count === "number" ? first.count : results.length;
  // La grandezza vera della pagina la decide swarfarm (può ignorare
  // page_size): si conta su quante righe ha dato davvero la prima.
  const per = (first.results || []).length || pageSize;
  const pages = Math.min(maxPages, Math.ceil(total / per));
  let ok = true;
  const sep = firstUrl.includes("?") ? "&" : "?";
  const rest = [];
  for (let p = 2; p <= pages; p++) rest.push(`${firstUrl}${sep}page=${p}`);
  for (let i = 0; i < rest.length; i += 6) {
    const got = await Promise.all(rest.slice(i, i + 6).map(get));
    for (const d of got) { if (!d) { ok = false; continue; } results.push(...(d.results || [])); }
  }
  return { results, ok };
}

// Conferme "seconda awakening" già verificate: una 2A resta 2A, quindi non
// si richiede a swarfarm la pagina di dettaglio ogni volta (erano decine di
// chiamate a ogni sync). Si salvano SOLO risposte vere (pagina letta), mai
// i fallimenti di rete: quelli si riprovano alla sync dopo.
const SECOND_AWAKENING_CACHE = "monsters:2a-checked";
import { getSyncedMonsters, setSyncedMonsters, getNeverCleanIds, addNeverCleanId, getTwins, setTwinsBulk, getTwinsRejected, setTwinsAutoLast, getTwinsAutoLast, removeTwinQuiet } from "../../../../lib/monsters";
import { detectTwins, isCandidate } from "../../../../lib/collabDetect";

// Chiamata da cron-job.org (stesso meccanismo usato per SW Auto Redeemer):
// GET /api/monsters/sync?secret=CRON_SECRET
//
// Riscritta il 02/08/2026 dopo aver verificato l'API vera di swarfarm alla
// mano (grazie a Flora):
// - "/api/v2/monsters/" (quello usato da questo file fino a stanotte) non
//   compare nella Api Root ufficiale — l'endpoint vero è "/api/bestiary".
// - "/api/bestiary" (lista) NON ha il campo accuracy, solo la pagina di
//   DETTAGLIO di ogni singolo mostro ce l'ha.
// - Le seconde awakening NON si riconoscono in modo affidabile da "stesso
//   nome+elemento, ID diverso" (falsi positivi su Abellio/Bayek). L'UNICO
//   segnale vero è "awakens_from" nella pagina di dettaglio, che per una
//   vera 2A punta al proprio stesso nome.
//
// STORIA DEL 05/08/2026 (Flora — IMPORTANTE, leggere prima di toccare
// questo file di nuovo): ho provato DUE volte a rendere "intelligente" la
// scelta di chi tiene il nome pulito quando un nome+elemento compare più
// volte (prima con l'ID più basso che vince sempre, poi con un controllo
// "obtainable" rifatto su tutti i membri di ogni gruppo ambiguo). Entrambe
// le volte ho rotto DECINE di mostri normalissimi che non c'entravano
// niente — la seconda volta perché il controllo extra raddoppiava le
// chiamate verso swarfarm e sotto il carico fallivano a raffica, facendo
// perdere il nome pulito a roba a caso ogni volta che una richiesta
// falliva. LEZIONE: qualsiasi logica che dipende dalla RETE per decidere
// se un mostro tiene il suo nome pulito è troppo fragile per girare su
// centinaia di mostri ogni sync — un fallimento di rete isolato non deve
// mai poter degradare un nome che prima funzionava.
// Quindi: si torna alla regola originale, stabile da mesi, zero sorprese
// (il primo/più basso ID di un gruppo tiene il nome pulito, gli altri si
// controllano per la 2A vera) — E gli UNICI casi eccezionali si scrivono
// a mano, uno alla volta, SOLO dopo averli verificati, come per Tesarion.
const SWARFARM_BASE = "https://swarfarm.com";
const ICON_BASE = "https://swarfarm.com/static/herders/images/monsters/";

// Eccezioni scritte a mano, verificate una per una prima di essere aggiunte —
// MAI un'ipotesi. com2us_id che non devono
// MAI tenere il nome pulito del loro gruppo, anche se hanno l'ID più
// basso. Questo blocco fisso è solo lo "storico" (Ifrit, verificate il
// 05/08/2026):
//   17111 -> "Theomars" vecchio (obtainable:false) — vero: 19211
//   17112 -> "Tesarion" vecchio (obtainable:false) — vero: 19212
//   17113 -> "Akhamamir" vecchio (obtainable:false) — vero: 19213
//   17114 -> "Elsharion" vecchio (obtainable:false) — vero: 19214
//   17115 -> "Veromos" vecchio (obtainable:false) — vero: 19215
// Le eccezioni aggiunte dopo vivono su Redis (getNeverCleanIds): le trova la
// sincronizzazione stessa, solo nei casi certi (vedi "Doppioni invertiti").
const NEVER_CLEAN_NAME_IDS_SEED = [17111, 17112, 17113, 17114, 17115];

// Alcuni nomi su swarfarm arrivano già corrotti da una doppia codifica
// (i byte veri UTF-8 di un carattere accentato come "Ü" letti come
// Windows-1252 e ricodificati — es. "Übel" diventa "Ãœbel"). Verificato
// il 05/08/2026 (Flora, Übel) chiamando direttamente il dettaglio di
// swarfarm: il difetto è già nei LORO dati, non introdotto da noi — quindi
// lo ripariamo in lettura. Si attiva SOLO se compare il carattere spia "Ã"
// (che non fa mai parte di un nome scritto bene), quindi non tocca nessun
// nome normale. Tabella Windows-1252 costruita una volta sola all'avvio
// del modulo (non ad ogni chiamata).
const CP1252_CHAR_TO_BYTE = (() => {
  const dec = new TextDecoder("windows-1252");
  const map = new Map();
  for (let b = 0; b < 256; b++) map.set(dec.decode(new Uint8Array([b])), b);
  return map;
})();
function fixMojibake(name) {
  if (!name || !name.includes("\u00c3")) return name;
  const bytes = [];
  for (const ch of name) {
    const b = CP1252_CHAR_TO_BYTE.get(ch);
    if (b === undefined) return name; // carattere fuori tabella: non è questo tipo di corruzione, non toccare
    bytes.push(b);
  }
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(new Uint8Array(bytes));
  } catch {
    return name; // i byte non formano UTF-8 valido: non era questa la corruzione, non toccare
  }
}

function parseRaw(raw) {
  const name = fixMojibake(raw.name);
  const element = raw.element;
  const imageFilename = raw.image_filename;
  const com2usId = raw.com2us_id;
  const pk = raw.pk;
  if (!name || !imageFilename || !pk) return null;
  // Alcuni elementi del bestiario sono materiali di fusione (es. "Living
  // Armor") senza nome localizzato in inglese: swarfarm restituisce il nome
  // in coreano. Non sono mostri giocabili in una Difesa/Counter, li scartiamo.
  if (/[\u3131-\uD79D\u4E00-\u9FFF]/.test(name)) return null;
  // Verificato il 07/08/2026 (Flora): il bestiario di swarfarm include anche
  // oggetti di gioco che non sono mostri giocabili — torri, cristalli, boss
  // di raid/world boss ecc. (es. "Tower", "Small Crystal", "Twisted
  // Wraithlord", "Legion Commander of..."). Hanno tutti archetype:"none",
  // mentre un mostro vero ha sempre Attack/Defense/HP/Support — MAI potresti
  // giocarli in un Counter/Difesa, quindi li scartiamo qui, stesso punto dei
  // nomi coreani. Anche il campo già presente nella lista, zero chiamate in
  // più.
  if (raw.archetype === "none") return null;
  // Stelle NATURALI (quelle di partenza al summon, es. Tetsuya nasce 4★ —
  // diverse da quelle "attuali/da risvegliata"). Provo a leggerlo dalla
  // stessa lista di massa già scaricata: se swarfarm non lo mette lì,
  // resta vuoto per tutti e lo vediamo subito dopo un resync — MAI
  // aggiungere una richiesta per-mostro solo per questo (vedi lezione
  // del 05/08/2026).
  const naturalStars = typeof raw.natural_stars === "number" ? raw.natural_stars : null;

  return { name, element, iconUrl: `${ICON_BASE}${imageFilename}`, com2usId, pk, naturalStars };
}

// Verifica VERA (non un indovinello) se un mostro è una seconda awakening:
// la sua pagina di dettaglio ha "awakens_from" che punta al proprio stesso
// nome (risveglia da se stesso già risvegliato una volta), non a un nome
// diverso (che sarebbe la normale prima awakening, che risveglia dalla
// forma base non awakened).
async function isConfirmedSecondAwakening(pk, ownName) {
  try {
    const res = await fetch(`${SWARFARM_BASE}/api/bestiary/${pk}?format=json`, { headers: { Accept: "application/json" } });
    if (!res.ok) return null; // non verificato (rete): come prima vale "non confermato", ma non si salva
    const data = await res.json();
    const fromName = data?.awakens_from?.name;
    return !!fromName && fromName.trim().toLowerCase() === ownName.trim().toLowerCase();
  } catch {
    return null;
  }
}

// Scarica da swarfarm le stat base che il replay NON contiene (accuracy,
// crit rate, crit damage) e la leader skill di ogni mostro.
//
// Perché serve (14/08/2026, Flora): erano fisse a 0/15/50 per tutti, ma
// variano per mostro — Camilla parte da 30% di crit rate, Tesarion da 25%
// di accuracy, e il sito li mostrava sbagliati. La leader skill non è
// proprio nel replay ed è quella che, in Siege, alza le stat di tutta la
// squadra (es. Feng Yan +44% DEF in guild content).
//
// Si usa l'API v2 perché la lista v1 (quella già scaricata sopra) espone
// solo nome/icona/elemento/stelle. La v2 è paginata ma con page_size alto
// bastano poche chiamate — MAI una richiesta per mostro (lezione 05/08/2026).
// id interno di swarfarm -> com2us_id: i nemici dei dungeon puntano all'id interno.
const pkToComId = new Map();
const comInfo = new Map(); // com2us_id -> { n, e, i } di TUTTI i mostri v2, boss compresi

async function fetchBaseStatsAndLeaderSkills() {
  const byComId = new Map();
  // se la v2 non risponde si tiene quello che si ha già (pagine mancanti = valori vecchi)
  const { results: v2 } = await fetchAllPages(`${SWARFARM_BASE}/api/v2/monsters/?format=json&page_size=500`, 500, 40);
  {
    for (const m of v2) {
      if (m?.com2us_id == null) continue;
      if (m.id != null) pkToComId.set(m.id, m.com2us_id); // serve ai nemici dei dungeon (Speed Tuner)
      // Nome e icona anche dei mostri NON giocabili (boss dei dungeon), che la
      // lista del bestiario scarta: servono solo allo Speed Tuner.
      comInfo.set(m.com2us_id, { n: fixMojibake(m.name || ""), e: m.element || null, i: m.image_filename ? `${ICON_BASE}${m.image_filename}` : null });
      const ls = m.leader_skill;
      byComId.set(m.com2us_id, {
        baseAccuracy: typeof m.accuracy === "number" ? m.accuracy : null,
        baseCritRate: typeof m.crit_rate === "number" ? m.crit_rate : null,
        baseCritDamage: typeof m.crit_damage === "number" ? m.crit_damage : null,
        element: m.element || null,
        archetype: m.archetype || null, // tipo: decide gli artefatti che può portare (1/1/2027)
        // Speed tuner (21/12/2026): speed base e id delle skill.
        baseSpeed: typeof m.speed === "number" ? m.speed : null,
        // Ottenibile in gioco: serve a capire quale doppione deve avere il nome pulito.
        obtainable: typeof m.obtainable === "boolean" ? m.obtainable : null,
        // Stat base per riconoscere i collab dal kit identico (26/12/2026).
        // Stat a 6★ lv40 (pagina ATK Deck: "valore base + bonus rune", 29/12/2026).
        maxStats: { hp: m.max_lvl_hp ?? null, atk: m.max_lvl_attack ?? null, def: m.max_lvl_defense ?? null, spd: m.speed ?? null, critRate: m.crit_rate ?? null, critDmg: m.crit_damage ?? null, resistance: m.resistance ?? null, accuracy: m.accuracy ?? null },
        sig: { hp: m.base_hp ?? m.raw_hp ?? null, atk: m.base_attack ?? m.raw_attack ?? null, def: m.base_defense ?? m.raw_defense ?? null, spd: m.speed ?? null, cr: m.crit_rate ?? null, cd: m.crit_damage ?? null, res: m.resistance ?? null, acc: m.accuracy ?? null, stars: m.natural_stars ?? null },
        // Famiglia e livello di awakening (Flora, 22/12/2026): nello Speed
        // Tuner cercando "Werewolf" si vedono anche Eshir ed Eshir 2A.
        family: m.family_id ?? null,
        awaken: typeof m.awaken_level === "number" ? m.awaken_level : null,
        skillIds: Array.isArray(m.skills) ? m.skills.map((x) => (typeof x === "object" ? x?.id : x)).filter((x) => x != null) : [],
        leaderSkill: ls
          ? { attribute: ls.attribute ?? null, amount: ls.amount ?? null, area: ls.area ?? null, element: ls.element ?? null }
          : null,
      });
    }
  }
  return byComId;
}

// Speed tuner (21/12/2026): effetti di tutte le skill (speed buff agli
// alleati, avanzamento barra, ignora DEF per differenza di speed). Lista
// paginata, poche chiamate, MAI una per mostro (lezione 05/08/2026). Se
// fallisce la mappa resta vuota e si tengono i valori della sync precedente.
// Skill che possono cambiare i turni (barra, speed, stun, immunità, turno extra).
const RELEVANT = /Attack Bar|Attack Speed|ATB|ATK SPD|Additional Turn|\bstun|immun|\bturn\s+(?:instantly|immediately)|\b(?:gain|get|recover|acquire|grant)\w*\s+(?:you\s+)?(?:an?\s+|another\s+)(?:extra\s+|additional\s+)?turn\b/i;
async function fetchSkillFlags() {
  const bySkillId = new Map();
  const { results } = await fetchAllPages(`${SWARFARM_BASE}/api/v2/skills/?format=json&page_size=500`, 500, 60);
  // Controllo skill (26/12/2026): cosa ha capito il tool, frase per frase.
  bySkillId.audit = new Map();
  bySkillId.desc = new Map();
  bySkillId.adv = new Map();
  bySkillId.art = new Map(); // quello che serve agli artefatti automatici
  bySkillId.full = new Map(); // la skill intera (con gli effetti del bestiario), per il controllo
  for (const sk of results) if (sk?.id != null) {
    bySkillId.set(sk.id, flagsFromSkill(sk));
    bySkillId.art.set(sk.id, { slot: sk.slot, description: sk.description, effects: sk.effects, multiplier_formula: sk.multiplier_formula, hits: sk.hits, aoe: !!sk.aoe, passive: !!sk.passive });
    bySkillId.desc.set(sk.id, `${sk.cooltime ?? ""} ${sk.passive ? "P" : ""} ${sk.description || ""}`);
    bySkillId.full.set(sk.id, {
      cooltime: sk.cooltime ?? null, passive: !!sk.passive, aoe: sk.aoe ?? null, hits: sk.hits ?? null, description: sk.description || "",
      level_progress_description: sk.level_progress_description ?? null,
      effects: (Array.isArray(sk.effects) ? sk.effects : []).map((x) => ({ name: x?.effect?.name || x?.name || "", self_effect: !!x?.self_effect, aoe: x?.aoe ?? null, chance: x?.chance ?? null })),
    });
    const a = auditSkillFinal(sk);
    if (a.length) bySkillId.audit.set(sk.id, a);
    const ev = advEventsFromSkill(sk);
    if (ev) bySkillId.adv.set(sk.id, ev);
  }
  return bySkillId;
}

// Speed Tuner (21/12/2026): nemici fissi dei dungeon, con la loro speed, da
// /api/v2/dungeons e /api/v2/levels (ondate -> nemici). Salvati a parte:
// se qualcosa va storto qui, i mostri sono già salvati e non si toccano.
async function syncDungeonsForSpeedTuner(knownComIds) {
  // Come prima: se manca anche una sola pagina non si salva niente (si
  // tengono i dungeon della sync precedente).
  const getAll = async (first, size, max) => { const r = await fetchAllPages(first, size, max); return r.ok ? r.results : null; };
  const [dungeons, levels] = await Promise.all([
    getAll(`${SWARFARM_BASE}/api/v2/dungeons/?format=json&page_size=500`, 500, 10),
    getAll(`${SWARFARM_BASE}/api/v2/levels/?format=json&page_size=200`, 200, 30),
  ]);
  if (!dungeons || !levels) return { ok: false };
  const levelById = new Map(levels.map((l) => [l.id, l]));
  const out = [];
  const extra = {}; // nemici che non sono nel bestiario giocabile (boss): nome + icona
  for (const d of dungeons) {
    // Lo scenario (storia) non serve a nessuno per il tuning.
    if (!d?.enabled || d.category === "Scenario") continue;
    const lv = [];
    for (const id of d.levels || []) {
      const l = levelById.get(id);
      const waves = (l?.waves || [])
        .map((w) => (w?.enemies || []).map((e) => {
          const com = pkToComId.get(e.monster) ?? null;
          if (com != null && !knownComIds.has(com) && !extra[com] && comInfo.has(com)) {
            const ci = comInfo.get(com);
            extra[com] = [ci.e && ci.n ? `${ci.e} ${ci.n}` : ci.n, ci.i];
          }
          return [com, typeof e.speed === "number" ? e.speed : null];
        }))
        .filter((w) => w.length);
      if (waves.length) lv.push({ f: l.floor, d: l.difficulty || null, w: waves });
    }
    if (lv.length) out.push({ id: d.id, n: d.name, c: d.category || "", l: lv });
  }
  await setDungeonsForSpeedTuner({ list: out, extra });
  return { ok: true, dungeons: out.length };
}

// Logica vera della sincronizzazione, separata dalla route: la usano sia il link
// con il segreto (per il cron) sia il pulsante in Admin → Mostri, così non esistono
// due copie della stessa cosa che possono divergere.
export async function syncMonstersFromSwarfarm() {
  const res = await fetch(`${SWARFARM_BASE}/api/bestiary?format=json`, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error(`swarfarm risposta ${res.status}`);
  const items = await res.json(); // niente paginazione su questo endpoint: tutto in un colpo solo
  const raws = (Array.isArray(items) ? items : []).map(parseRaw).filter(Boolean);

  const neverCleanIds = new Set([...NEVER_CLEAN_NAME_IDS_SEED, ...(await getNeverCleanIds())]);

  // Stat base + leader skill dalla v2 (poche chiamate, vedi sopra). Se la
  // chiamata fallisce la mappa resta vuota e si ricade sui valori vecchi,
  // esattamente come prima: mai peggio di adesso.
  const [extraByComId, skillFlags] = await Promise.all([fetchBaseStatsAndLeaderSkills(), fetchSkillFlags()]);
  // Doppioni "invertiti" sistemati da soli (Flora, 26/12/2026): se per lo
  // stesso nome+elemento la scheda che prenderebbe il nome pulito NON è
  // ottenibile e un'altra SÌ, la prima si esclude dal nome pulito. Solo i casi
  // chiari: se "obtainable" manca, non si tocca niente.
  const autoExcluded = [];
  {
    const groups = new Map();
    for (const m of raws) {
      const k = `${m.name}|${m.element}`;
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(m);
    }
    for (const list of groups.values()) {
      if (list.length < 2) continue;
      const sorted = [...list].sort((a, b) => a.com2usId - b.com2usId);
      const clean = sorted.find((v) => !neverCleanIds.has(v.com2usId));
      if (!clean) continue;
      const ob = (v) => extraByComId.get(v.com2usId)?.obtainable;
      if (ob(clean) !== false) continue;
      if (!sorted.some((v) => v !== clean && ob(v) === true)) continue;
      neverCleanIds.add(clean.com2usId);
      autoExcluded.push({ name: clean.name, element: clean.element, com2usId: clean.com2usId });
      try { await addNeverCleanId(clean.com2usId); } catch { /* vale comunque per questa sync */ }
    }
  }
  // Dungeon dello Speed Tuner in parallelo alle verifiche 2A (servono solo
  // gli id dei mostri, già noti qui); il risultato si aspetta alla fine.
  const dungeonsPromise = syncDungeonsForSpeedTuner(new Set(raws.map((m) => m.com2usId))).catch(() => ({ ok: false }));
  // Icone degli effetti (speed buff, Immunity, Shield) per lo Speed Tuner.
  // Se swarfarm non risponde si tengono quelle di prima.
  const effectsPromise = (async () => {
    const { results, ok } = await fetchAllPages(`${SWARFARM_BASE}/api/v2/skill-effects/?format=json&page_size=500`, 500, 10);
    if (!ok || !results.length) return { ok: false };
    const raw = results.filter((e) => e?.icon_filename).map((e) => [e.name, e.icon_filename, e.is_buff ? 1 : 0]);
    const pick = (re, not) => (raw.find(([n, , b]) => b && re.test(n) && !(not && not.test(n))) || [])[1] || null;
    const icons = {
      raw,
      speed: pick(/attack\s*speed|atk\s*spd/i, /decrease|slow/i),
      immunity: pick(/immunity/i),
      shield: pick(/shield/i, /break|reflect/i),
    };
    await setEffectIcons(icons);
    return { ok: true, effects: raw.length, speed: !!icons.speed, immunity: !!icons.immunity, shield: !!icons.shield };
  })().catch(() => ({ ok: false }));

  // Valori già salvati da una sincronizzazione precedente: si usano come
  // ripiego per i mostri che la v2 non dovesse restituire.
  const oldByComId = new Map();
  const oldIds = new Set();
  const oldTuner = new Map(); // dati speed tuner della sync precedente (ripiego)
  for (const m of await getSyncedMonsters()) {
    oldIds.add(m.com2usId);
    if (m.com2usId != null) oldTuner.set(m.com2usId, { baseSpeed: m.baseSpeed ?? null, maxStats: m.maxStats ?? null, spdBuff: m.spdBuff ?? null, atbBoost: m.atbBoost ?? null, defIgnoreSpd: m.defIgnoreSpd ?? null, spdCap: m.spdCap ?? null, atbOneBuff: m.atbOneBuff ?? null, immGrant: m.immGrant ?? null, spdDmgMax: m.spdDmgMax ?? null, selfAtb: m.selfAtb ?? null, spdEvent: m.spdEvent ?? null, advEv: m.advEv ?? null, spdBuffCd: m.spdBuffCd ?? null, atbBoostCd: m.atbBoostCd ?? null, selfSpd: m.selfSpd ?? null, atbOne: m.atbOne ?? null, atbOneCd: m.atbOneCd ?? null, supText: m.supText ?? null, selfBuff: m.selfBuff ?? null, spdStack: m.spdStack ?? null, atbBoostCond: m.atbBoostCond ?? null, atbOneCond: m.atbOneCond ?? null, spdBuffTurns: m.spdBuffTurns ?? null, atbOneRule: m.atbOneRule ?? null, arts: m.arts ?? null, family: m.family ?? null, awaken: m.awaken ?? null, hostile: m.hostile ?? null, barUps: m.barUps ?? null });
    if (m.com2usId != null && m.baseAccuracy != null) oldByComId.set(m.com2usId, m.baseAccuracy);
  }

  // Mette insieme i campi extra di un mostro, preferendo sempre il dato
  // fresco della v2 e cadendo su quello vecchio solo se manca.
  const extraFields = (comId) => {
    const e = extraByComId.get(comId);
    return {
      baseAccuracy: e?.baseAccuracy ?? oldByComId.get(comId) ?? null,
      baseCritRate: e?.baseCritRate ?? null,
      baseCritDamage: e?.baseCritDamage ?? null,
      // Serve per le leader skill ristrette a un elemento (es. "+33% SPD ai
      // mostri Acqua"): senza, non si potrebbe sapere a chi applicarle.
      element: e?.element ?? null,
      leaderSkill: e?.leaderSkill ?? null,
      ...tunerFields(comId, e),
    };
  };

  // Speed tuner: speed base + chi dà speed buff / avanzamento barra / ignora
  // DEF per speed. Dati freschi se ci sono, altrimenti quelli della sync prima.
  function tunerFields(comId, e) {
    const old = oldTuner.get(comId) || {};
    const haveSkills = skillFlags.size > 0 && e?.skillIds?.length;
    const f = haveSkills ? mergeFlags(e.skillIds.map((id) => skillFlags.get(id))) : null;
    const adv = haveSkills ? mergeAdvEvents(e.skillIds.map((id) => skillFlags.adv?.get(id))) : old.advEv ?? null;
    const keys = ["spdBuff", "atbBoost", "defIgnoreSpd", "spdCap", "immGrant", "spdDmgMax", "selfAtb", "spdEvent", "advEv", "selfSpd", "supText", "selfBuff", "spdStack", "atbOne", "atbOneCd", "spdBuffCd", "atbBoostCd", "atbBoostCond", "atbOneCond", "spdBuffTurns", "atbOneRule", "atbOneBuff", "atbOneAlt", "oneExtra", "atbPassive", "atbBoostNoSelf", "supSk", "selfAtbMore", "allZero", "immMore", "immune", "barUps", "spdBuffNoSelf", "hostile"];
    // Stessa strada del controllo skill (lib/speedTunerUnit.js); senza skill si tengono i valori di prima.
    const ff = f ? fieldsFromFlags(f, adv) : Object.fromEntries(keys.map((k) => [k, k === "advEv" ? adv : old[k] ?? null]));
    return {
      baseSpeed: e?.baseSpeed ?? old.baseSpeed ?? null,
      maxStats: e?.maxStats?.hp ? e.maxStats : old.maxStats ?? null,
      ...ff,
      // Per gli artefatti automatici di "I miei team" (lib/artProfile.js).
      arts: haveSkills && e.archetype && e.archetype !== "none" && e.skillIds.every((id) => skillFlags.art?.has(id)) ? artProfile(e.archetype, e.skillIds.map((id) => skillFlags.art.get(id))) : old.arts ?? null,
      family: e?.family ?? old.family ?? null,
      awaken: e?.awaken ?? old.awaken ?? null,
    };
  }

  const byBareName = new Map();
  for (const m of raws) {
    if (!byBareName.has(m.name)) byBareName.set(m.name, []);
    byBareName.get(m.name).push(m);
  }

  // Prima passata: separo subito i "sicuri" (una sola variante per
  // nome+elemento, o il primo/più-basso ID di ogni gruppo — quello resta
  // sempre col nome semplice, SALVO l'eccezione scritta a mano sopra) dai
  // "candidati da verificare" (ogni ID extra oltre al primo, per cui serve
  // la chiamata di dettaglio). Le verifiche si fanno poi TUTTE INSIEME a
  // lotti paralleli, non una alla volta.
  const safeEntries = [];
  const candidates = []; // { displayName, bareName, extra }
  for (const [name, variants] of byBareName) {
    const uniqueElements = new Set(variants.map((v) => v.element));
    for (const element of uniqueElements) {
      const sameElement = variants.filter((v) => v.element === element);
      const sorted = [...sameElement].sort((a, b) => a.com2usId - b.com2usId);
      const elementPrefix = uniqueElements.size > 1 ? element : null;
      const displayName = elementPrefix ? `${elementPrefix} ${name}` : name;
      // Il primo/più basso ID tiene il nome pulito, a meno che non sia
      // nella lista di esclusione scritta a mano: in quel caso si passa
      // al successivo (che se non è a sua volta escluso, vince lui).
      const baseIndex = sorted.findIndex((v) => !neverCleanIds.has(v.com2usId));
      const base = baseIndex === -1 ? sorted[0] : sorted[baseIndex];
      safeEntries.push({ name: displayName, iconUrl: base.iconUrl, com2usId: base.com2usId, naturalStars: base.naturalStars, ...extraFields(base.com2usId) });
      for (let i = 0; i < sorted.length; i++) {
        if (i === baseIndex || (baseIndex === -1 && i === 0)) continue;
        candidates.push({ displayName, bareName: name, extra: sorted[i] });
      }
    }
  }

  // Verifica a lotti paralleli (10 alla volta): abbastanza per essere
  // veloci, non tanti da rischiare i rate limit di swarfarm.
  const confirmed = [];
  const BATCH = 10;
  let known = {};
  try { known = (await redis.get(SECOND_AWAKENING_CACHE)) || {}; } catch { known = {}; }
  const ck = (c) => `${c.extra.pk}|${c.bareName}`;
  const toCheck = candidates.filter((c) => typeof known[ck(c)] !== "boolean");
  for (let i = 0; i < toCheck.length; i += BATCH) {
    const batch = toCheck.slice(i, i + BATCH);
    const results = await Promise.all(batch.map((c) => isConfirmedSecondAwakening(c.extra.pk, c.bareName)));
    batch.forEach((c, j) => { if (typeof results[j] === "boolean") known[ck(c)] = results[j]; });
  }
  for (const c of candidates) if (known[ck(c)] === true) confirmed.push(c);
  try { await redis.set(SECOND_AWAKENING_CACHE, known); } catch { /* solo cache */ }
  const confirmedIds = new Set(confirmed.map((c) => c.extra.com2usId));

  const finalList = [...safeEntries];
  // Doppioni identici (Flora, 29/12/2026: "ancora sti mob con id a vista"):
  // stesse skill e stesse stat base del mostro col nome pulito = è lo stesso
  // mostro con un altro ID (collab/versione vecchia). Si tiene per riconoscere
  // i log, ma con dupOf = nome pulito: nei log diventa quello, e nelle liste non si vede.
  const sameKit = (a, b) => {
    const ea = extraByComId.get(a), eb = extraByComId.get(b);
    if (!ea || !eb || !ea.skillIds?.length || !eb.skillIds?.length) return false;
    const da = ea.skillIds.map((id) => skillFlags.desc?.get(id) || "").join("|");
    const db = eb.skillIds.map((id) => skillFlags.desc?.get(id) || "").join("|");
    return da === db && JSON.stringify(ea.sig || {}) === JSON.stringify(eb.sig || {});
  };
  const baseByDisplay = new Map(safeEntries.map((m) => [m.name, m.com2usId]));
  for (const c of candidates) {
    // Confermata seconda awakening -> "Nome 2A". NON confermata (perché è
    // davvero qualcos'altro, O perché la verifica è fallita per un motivo
    // di rete) -> si tiene COMUNQUE, mai scartata, solo disambiguata con il
    // proprio ID. Scartare i non confermati faceva sparire mostri VERI dal
    // sito ogni volta che due entry condividevano nome+elemento per un
    // motivo diverso dalla seconda awakening (es. Abellio/Bayek).
    const isConfirmed = confirmedIds.has(c.extra.com2usId);
    finalList.push({
      name: isConfirmed ? `${c.displayName} 2A` : `${c.displayName} (ID ${c.extra.com2usId})`,
      ...(!isConfirmed && baseByDisplay.has(c.displayName) && sameKit(c.extra.com2usId, baseByDisplay.get(c.displayName)) ? { dupOf: c.displayName } : {}),
      iconUrl: c.extra.iconUrl,
      com2usId: c.extra.com2usId,
      ...extraFields(c.extra.com2usId),
      naturalStars: c.extra.naturalStars,
    });
  }

  await setSyncedMonsters(finalList);
  // Collab nuovi riconosciuti da soli (kit identico): salvati come coppie.
  // Quelli tolti a mano in Admin non si riaggiungono.
  let collabResult = { ok: false };
  try {
    if (skillFlags.desc?.size) {
      const entries = finalList.map((m) => {
        const e = extraByComId.get(m.com2usId);
        return e ? { name: m.name, com2usId: m.com2usId, element: e.element, awaken: e.awaken, stats: Object.fromEntries(Object.entries(e.sig || {}).filter(([, v]) => v != null)), descs: (e.skillIds || []).map((id) => skillFlags.desc.get(id)).filter(Boolean) } : null;
      }).filter(Boolean);
      // Pulizia: le coppie aggiunte da sole che con le regole nuove non valgono
      // più (Imperfect, doppioni "(ID ...)") si tolgono.
      const prevAuto = (await getTwinsAutoLast())?.pairs || [];
      const keepPrev = [];
      for (const p of prevAuto) {
        if (!isCandidate(p.altName) || !isCandidate(p.canonicalName)) await removeTwinQuiet(p.altName);
        else keepPrev.push(p);
      }
      const found = detectTwins(entries, await getTwins(), new Set(await getTwinsRejected()));
      if (found.length) await setTwinsBulk(found);
      // Elenco in Admin: quelle valide di prima + le nuove.
      await setTwinsAutoLast({ at: Date.now(), pairs: [...keepPrev, ...found] });
      collabResult = { ok: true, added: found.length };
    }
  } catch { /* le coppie si possono sempre fare a mano */ }
  // Controllo skill dello Speed Tuner: salvato a parte, se fallisce i mostri sono
  // già salvati. `list` = solo i mostri con frasi che il lettore non ha capito.
  let auditResult = { ok: false };
  try {
    if (skillFlags.audit?.size) {
      const counts = { ok: 0, cond: 0, nosim: 0, warn: 0 };
      const list = [];
      for (const m of finalList) {
        if (/ \(ID \d+\)$/.test(m.name)) continue; // doppioni con ID: non si mostrano
        const e = extraByComId.get(m.com2usId);
        const sents = (e?.skillIds || []).flatMap((id) => skillFlags.audit.get(id) || []);
        if (!sents.length) continue;
        const w = worst(sents);
        counts[w]++;
        if (w === "warn") list.push({ n: m.name, i: m.iconUrl || null, s: sents.filter((x) => x.s === "warn").map((x) => x.t) });
      }
      await setSkillAudit({ at: Date.now(), counts, list });
      // Testi interi di tutti i mostri (solo skill con barra/speed), per il ricontrollo completo.
      try {
        const raw = [];
        const toFix = [];
        let checked = 0;
        for (const m of finalList) {
          if (/ \(ID \d+\)$/.test(m.name)) continue;
          const e = extraByComId.get(m.com2usId);
          const d = (e?.skillIds || []).map((id) => skillFlags.full?.get(id)).filter((x) => x && RELEVANT.test(x.description + x.effects.map((y) => y.name).join()));
          if (!d.length) continue;
          raw.push({ n: m.name, c: m.com2usId ?? null, sk: d });
          // Controllo vero (31/12/2026): cosa dice la skill contro cosa fa la timeline.
          checked++;
          try {
            const r = checkMonster(m.name, d, m);
            if (r.issues.length) toFix.push({ n: m.name, i: m.iconUrl || null, x: r.issues.slice(0, 12) });
          } catch (err) { toFix.push({ n: m.name, i: m.iconUrl || null, x: [{ t: "errore", c: "controllo non riuscito", x: String(err?.message || err).slice(0, 120) }] }); }
        }
        await setSkillRaw({ at: Date.now(), monsters: raw, toFix });
        await setSkillAudit({ at: Date.now(), counts, list, check: { checked, toFix } });
        auditResult.toFix = toFix.length;
      } catch { /* solo controllo */ }
      auditResult = { ...auditResult, ok: true, ...counts };
    }
  } catch { /* solo controllo */ }
  let dungeonsResult = { ok: false };
  try { dungeonsResult = await dungeonsPromise; } catch { /* i mostri sono già salvati */ }
  let effectsResult = { ok: false };
  try { effectsResult = await effectsPromise; } catch { /* solo icone */ }
  const newSinceLastSync = finalList.filter((m) => !oldIds.has(m.com2usId)).map((m) => ({ name: m.name, com2usId: m.com2usId }));
  return { count: finalList.length, doppioniSistemati: autoExcluded, collabAuto: collabResult, skillAudit: auditResult, dungeonsForSpeedTuner: dungeonsResult, effectIcons: effectsResult, secondAwakeningsFound: confirmed.length, candidatesChecked: candidates.length, candidatesFetched: toCheck.length, newSinceLastSync };
}

export async function GET(request) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get("secret") !== process.env.CRON_SECRET) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  try {
    const result = await syncMonstersFromSwarfarm();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json({ ok: false, error: String(err) }, { status: 500 });
  }
}
