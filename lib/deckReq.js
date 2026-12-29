// Requisiti dei deck calcolati in automatico dalle build che hanno vinto in
// Siege (Flora, 29/12/2026). Le build vengono da due posti:
//   1. le rune del deck stesso (combatStats salvate quando è nato da un counter);
//   2. tutte le varianti vincenti registrate dal sistema cross-player per la
//      stessa squadra (stessi 3 mostri, stesso leader), contro qualsiasi difesa.
import { redis, scanKeys } from "./redis";
import { getFullMonsterList, getCanonicalNameMap, getMonsterBaseStatsByName } from "./monsters";
import { normalizeMonsterName, canonicalMonsterName } from "./textUtils";
import { orderedTeamKey } from "./siegeLogParser";
import { listDefs } from "./defs";
import { computeCombatStats } from "./runeSets";
import { autoReqFromBuilds, parseSets, parseMains, setsFromRunes, STAT_CODE_LABEL } from "./presetReq";

const VARIANT_PREFIX = "siege_variant";

export function sheet(cs) {
  if (!cs) return null;
  // Formati vecchi senza il blocco "scheda": si ripiega sui valori di battaglia.
  const out = {
    hp: cs.hp ?? cs.hpCombat ?? null, atk: cs.atk ?? cs.atkCombat ?? null, def: cs.def ?? cs.defCombat ?? null, spd: cs.spd ?? cs.spdCombat ?? null,
    critRate: cs.critRate ?? cs.critRateCombat ?? null, critDmg: cs.critDmg ?? cs.critDmgCombat ?? null,
    resistance: cs.resistance ?? cs.resistanceCombat ?? null, accuracy: cs.accuracy ?? cs.accuracyCombat ?? null,
  };
  return out.spd != null || out.hp != null ? out : null;
}

function mainsFromRunes(runes) {
  const main = { 2: null, 4: null, 6: null };
  for (const r of runes || []) if ([2, 4, 6].includes(r?.slot_no)) main[r.slot_no] = STAT_CODE_LABEL[r.pri_eff?.[0]] || null;
  return main[2] || main[4] || main[6] ? main : null;
}

const globEscape = (s) => s.replace(/[*?[\]\\]/g, (c) => `\\${c}`);

// Tutte le varianti vincenti per questa squadra, mostro per mostro.
// Tutte le chiavi delle varianti in UNA scansione (per il calcolo di massa:
// una scansione per deck sforava il tempo massimo con tanti deck).
export async function allVariantKeys() {
  try { return (await scanKeys(`${VARIANT_PREFIX}:*`)).filter((k) => !k.endsWith(":index")); } catch { return null; }
}

async function winningVariantBuilds(deck, canon, baseStatsByName, keysCache) {
  const names = deck.units.slice(0, 3).map((u) => u.name);
  const leadIdx = Math.max(0, deck.units.slice(0, 3).findIndex((u) => u.lead));
  const ordered = [names[leadIdx], ...names.filter((_, i) => i !== leadIdx)].map(canon);
  const counterK = orderedTeamKey(ordered);
  let keys = [];
  if (keysCache) {
    const mid = `::${counterK}::`;
    keys = keysCache.filter((k) => k.includes(mid));
  } else {
    try {
      keys = (await scanKeys(`${VARIANT_PREFIX}:*::${globEscape(counterK)}::*`)).filter((k) => !k.endsWith(":index"));
    } catch {
      return names.map(() => []);
    }
  }
  const out = names.map(() => []);
  for (let i = 0; i < keys.length; i += 200) {
    const vals = await redis.mget(...keys.slice(i, i + 200));
    for (const v of vals) {
      if (!v || !(v.wins > 0) || !Array.isArray(v.units)) continue;
      v.units.forEach((vu) => {
        const idx = names.findIndex((n) => normalizeMonsterName(canon(n)) === normalizeMonsterName(canon(vu.name)));
        if (idx < 0 || !vu.rawRunes || !vu.rawCombatBase) return;
        const cs = computeCombatStats(vu.rawRunes, vu.rawCombatBase, vu.rawArtifacts, vu.rawRelics, baseStatsByName.get(normalizeMonsterName(vu.name)), null);
        const st = sheet(cs);
        if (!st) return;
        out[idx].push({ sets: setsFromRunes(vu.rawRunes), main: mainsFromRunes(vu.rawRunes), stats: st, wins: v.wins });
      });
    }
  }
  return out;
}

// Build dai Counter approvati con la stessa squadra (stessi 3 mostri, contro
// qualsiasi difesa). Restano anche dopo l'archiviazione della stagione, che
// invece cancella le varianti live: per questo sono la fonte principale.
function counterBuilds(deck, canon, defs) {
  const key = (units) => (units || []).slice(0, 3).map((u) => normalizeMonsterName(canon(u.name))).sort().join("|");
  const mine = key(deck.units);
  const names = deck.units.slice(0, 3).map((u) => normalizeMonsterName(canon(u.name)));
  const out = names.map(() => []);
  for (const def of defs || []) {
    for (const c of def.counters || []) {
      if (c.status !== "approved" || key(c.units) !== mine) continue;
      for (const cu of (c.units || []).slice(0, 3)) {
        const i = names.indexOf(normalizeMonsterName(canon(cu.name)));
        const st = sheet(cu.combatStats);
        if (i < 0 || !st) continue;
        if (out[i].some((b) => b.stats.spd === st.spd && b.stats.hp === st.hp && b.stats.def === st.def)) continue;
        out[i].push({ sets: parseSets(cu.runes), main: parseMains(cu.stats), stats: st, wins: Math.max(1, c.siegeWins ?? c.wins ?? 1) });
      }
    }
  }
  return out;
}

export async function computeAutoReq(deck, { keysCache = null, defsCache = null } = {}) {
  const [canonicalMap, list, baseStatsByName] = await Promise.all([getCanonicalNameMap(), getFullMonsterList(), getMonsterBaseStatsByName()]);
  const canon = (n) => canonicalMonsterName(n, canonicalMap);
  const units = deck.units.slice(0, 3);
  const builds = await winningVariantBuilds(deck, canon, baseStatsByName, keysCache);
  const fromCounters = counterBuilds(deck, canon, defsCache || (await listDefs()));
  fromCounters.forEach((list, i) => {
    for (const b of list) if (!builds[i].some((x) => x.stats.spd === b.stats.spd && x.stats.hp === b.stats.hp && x.stats.def === b.stats.def)) builds[i].push(b);
  });
  units.forEach((u, i) => {
    const st = sheet(u.combatStats);
    if (!st) return;
    // la build del deck conta come vittoria (è nata da un counter vinto)
    const dup = builds[i].some((b) => b.stats.spd === st.spd && b.stats.hp === st.hp);
    if (!dup) builds[i].push({ sets: parseSets(u.runes), main: parseMains(u.stats), stats: st, wins: 1 });
  });
  if (!builds.some((b) => b.length)) return null;
  const byName = new Map(list.map((m) => [normalizeMonsterName(m.name), m]));
  const base = units.map((u) => {
    const m = byName.get(normalizeMonsterName(u.name)) || byName.get(normalizeMonsterName(canon(u.name)));
    return m?.maxStats || null;
  });
  const req = autoReqFromBuilds(builds, base);
  return { ...req, updatedAt: Date.now(), updatedBy: "Siege" };
}

// Il deck ha build vere da cui partire?
export function deckHasSiegeBuild(deck) {
  return (deck.units || []).slice(0, 3).some((u) => sheet(u.combatStats));
}
