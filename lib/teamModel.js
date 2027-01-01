// "I miei team" (Flora, 1/1/2027): i team che ogni giocatore si costruisce da solo,
// d'attacco o di difesa. Qui la forma dei dati e le conversioni; tutto puro, lo usano
// il browser e il server. Salvataggio in lib/teams.js, calcolo in lib/teamOptimizer.js.
//
// team = {
//   kind: "atk" | "def", name, notes,
//   ordered: true,            // l'ordine dei mostri è anche l'ordine dei turni
//   units: [{ name, lead, setsOpt: [], main: {2,4,6}, mins: { spd: 239 }, stop: { spd: true } }],  // 3
//   ex: { game, t_<id> },     // rune da non toccare: difese in gioco e altri team
//   result: { at, runes: [[6 id] x3], units: [{ sets, main, stats, combat }] } | null,
// }
// mins = valori minimi della scheda del mostro in gioco (come nei deck pubblici);
// quelle scritte si portano sempre più in alto che si può, tranne quelle con `stop`
// (oltre quel valore non serve); quelle vuote sono ignorate (Flora, 1/1/2027).
import { STAT_KEYS, SET_NAMES, MAIN_OPTIONS, parseSets, parseMains, setsPieces } from "./presetReq";

export const KIND_LABEL = { atk: "Attacco", def: "Difesa" };
export const CAPPED = new Set(["critRate", "resistance", "accuracy"]); // tetto vero: 100%
export const newUnit = (name = "") => ({ name, lead: false, setsOpt: [], main: { 2: null, 4: null, 6: null }, mins: {}, stop: {} });
export const newTeam = (kind = "atk") => ({ kind, name: "", notes: "", ordered: kind === "atk", units: [{ ...newUnit(), lead: true }, newUnit(), newUnit()], ex: {}, result: null });

const text = (s, n) => (typeof s === "string" ? s.slice(0, n) : "");
const num = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

const cleanMain = (m) => Object.fromEntries([2, 4, 6].map((s) => [s, MAIN_OPTIONS[s].includes(m?.[s]) ? m[s] : null]));

function cleanUnit(u) {
  const mins = {};
  for (const k of STAT_KEYS) { const v = num(u?.mins?.[k]); if (v != null && v > 0) mins[k] = Math.min(CAPPED.has(k) ? 100 : 999999, Math.round(v)); }
  const stop = Object.fromEntries(STAT_KEYS.filter((k) => mins[k] && u?.stop?.[k] === true).map((k) => [k, true]));
  const sets = (Array.isArray(u?.setsOpt) ? u.setsOpt : []).filter((x) => SET_NAMES.includes(x)).slice(0, 3);
  while (setsPieces(sets) > 6) sets.pop();
  return { name: text(u?.name, 80).trim(), lead: !!u?.lead, setsOpt: sets, main: cleanMain(u?.main), mins, stop };
}

function cleanResult(r) {
  if (!r || !Array.isArray(r.runes) || r.runes.length !== 3 || !Array.isArray(r.units) || r.units.length !== 3) return null;
  const runes = r.runes.map((l) => (Array.isArray(l) ? l.map(num).filter((x) => x != null).slice(0, 6) : []));
  if (runes.some((l) => l.length !== 6)) return null;
  return {
    at: num(r.at) || Date.now(), runes,
    units: r.units.map((u) => ({
      sets: (Array.isArray(u?.sets) ? u.sets : []).filter((x) => SET_NAMES.includes(x)).slice(0, 3),
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, num(u?.stats?.[k])]).filter(([, v]) => v != null).map(([k, v]) => [k, Math.round(v)])),
      main: cleanMain(u?.main), combat: num(u?.combat),
    })),
  };
}

// Quello che arriva dal browser, ripulito: solo campi conosciuti e lunghezze limitate.
export function cleanTeam(t) {
  const units = [0, 1, 2].map((i) => cleanUnit(t?.units?.[i]));
  const lead = Math.max(0, units.findIndex((u) => u.lead));
  units.forEach((u, i) => { u.lead = i === lead; });
  const ex = {};
  for (const [k, v] of Object.entries(t?.ex && typeof t.ex === "object" ? t.ex : {}).slice(0, 80)) if (/^(game|t_[\w-]{1,40})$/.test(k) && typeof v === "boolean") ex[k] = v;
  return {
    kind: t?.kind === "def" ? "def" : "atk", name: text(t?.name, 60).trim(), notes: text(t?.notes, 800),
    ordered: !!t?.ordered, units, ex, result: units.every((u) => u.name) ? cleanResult(t?.result) : null,
  };
}

export const teamTitle = (t) => t?.name?.trim() || (t?.units || []).map((u) => u.name).filter(Boolean).join(" / ") || "Team nuovo";

// Cosa manca per proporlo come pubblico (null = pronto).
export function notReady(t) {
  const names = t.units.map((u) => u.name.trim().toLowerCase());
  if (names.some((n) => !n)) return "Mancano dei mostri: servono tutti e 3.";
  if (new Set(names).size !== 3) return "C'è due volte lo stesso mostro.";
  const empty = t.units.find((u) => !u.setsOpt.length && !Object.keys(u.mins).length);
  if (empty) return `Scrivi almeno il set o un minimo per ${empty.name}.`;
  return null;
}

// Quanto si vede di un team altrui: niente rune singole, niente esclusioni.
export function publicView(t) {
  const { id, kind, name, notes, ordered, units, ownerNickname, updatedAt } = t;
  return { id, kind, name, notes, ordered, units, ownerNickname, updatedAt, result: t.result ? { at: t.result.at, units: t.result.units } : null };
}

// ------------------------------------------------------------- conversioni
// Team -> scheda pubblica (stessa forma dei deck di ATK Deck). Minimo = accettabile,
// quello che ha raggiunto l'autore (set, main stat e statistiche) = ottimale.
export function toDeck(t) {
  const round = (k, v) => (k === "hp" ? Math.floor(v / 100) * 100 : k === "atk" || k === "def" ? Math.floor(v / 10) * 10 : Math.round(v));
  const looks = t.units.map((u, i) => {
    const r = t.result?.units?.[i];
    return { sets: r?.sets?.length ? r.sets : u.setsOpt, main: Object.fromEntries([2, 4, 6].map((s) => [s, u.main[s] || r?.main?.[s] || null])) };
  });
  const units = t.units.map((u, i) => {
    const got = t.result?.units?.[i]?.stats || null, { sets, main } = looks[i];
    return {
      name: u.name, lead: !!u.lead, runes: sets.join(" / "),
      stats: [2, 4, 6].some((s) => main[s]) ? [2, 4, 6].map((s) => main[s] || "").join(" / ") : "",
      statsFlexible: !sets.length, statsMinText: "",
      artifactLeft: [], artifactRight: [], artifactLeftMainStat: null, artifactRightMainStat: null, relicMainStat: null,
      combatStats: Object.fromEntries(STAT_KEYS.map((k) => [k, got?.[k] == null ? null : CAPPED.has(k) ? Math.min(100, got[k]) : got[k]])), notes: [""],
    };
  });
  const req = {
    source: "manual", locks: true, updatedAt: Date.now(), updatedBy: t.ownerNickname || null,
    units: t.units.map((u, i) => {
      const got = t.result?.units?.[i]?.stats || {}, stats = {};
      for (const k of STAT_KEYS) {
        const min = u.mins[k], v = got[k];
        if (k === "spd") {
          if (min) stats.spd = { lvl: "red", min, ...(v > min && !u.stop?.spd ? { sug: Math.round(v) } : {}), locked: true };
        } else if (min) stats[k] = { lvl: "range", acc: min, opt: v && !u.stop?.[k] ? Math.max(min, CAPPED.has(k) ? Math.min(100, round(k, v)) : round(k, v)) : min, locked: true };
      }
      const same = looks[i].sets.join() === u.setsOpt.join();
      return { setsOpt: looks[i].sets, setsAcc: same ? null : u.setsOpt, main: looks[i].main, stats, lockSets: true, lockMain: true };
    }),
  };
  return { units, turnOrder: t.ordered ? t.units.map((u) => u.name) : [], strategy: t.notes || "", warning: "", req };
}

// Deck pubblico -> team personale da cambiare come si vuole.
export function fromDeck(deck, kind = "atk") {
  const order = (deck.turnOrder || []).filter((n) => deck.units.slice(0, 3).some((u) => u.name === n));
  const three = deck.units.slice(0, 3).map((u, i) => ({ u, ru: deck.req?.units?.[i] }));
  const ordered = new Set(order).size === 3;
  if (ordered) three.sort((a, b) => order.indexOf(a.u.name) - order.indexOf(b.u.name));
  const units = three.map(({ u, ru }) => {
    const mins = {}, s = ru?.stats || {};
    for (const k of STAT_KEYS) { const v = s[k]?.lvl === "red" ? s[k].min : s[k]?.acc; if (num(v) > 0) mins[k] = Number(v); }
    const sets = ru?.setsOpt?.length ? ru.setsOpt : parseSets(u.runes);
    return {
      ...newUnit(u.name), lead: !!u.lead, setsOpt: [...sets], main: { 2: null, 4: null, 6: null, ...(ru?.main || parseMains(u.stats) || {}) },
      mins,
    };
  });
  while (units.length < 3) units.push(newUnit());
  return cleanTeam({ ...newTeam(kind), ordered, units, notes: deck.strategy || "" });
}
// Team condiviso da un altro -> copia mia (niente rune né esclusioni dell'altro).
export const copyOf = (t) => cleanTeam({ ...t, ex: {}, result: null });
