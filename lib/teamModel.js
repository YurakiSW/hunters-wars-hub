// "I miei team" (Flora, 1/1/2027): i team che ogni giocatore si costruisce da solo,
// d'attacco o di difesa. Qui la forma dei dati e le conversioni; tutto puro, lo usano
// il browser e il server. Salvataggio in lib/teams.js, calcolo in lib/teamOptimizer.js.
//
// team = {
//   kind: "atk" | "def", notes,
//   turns: [2, 1, 3] | null,  // turno di ogni mostro; null = l'ordine non conta
//   teamSets: ["Shield"],     // set che servono nel team, su chiunque
//   units: [{ name, lead, setsOpt: [], flex, main: {2,4,6}, mins: { spd: 239 }, stop: { spd: true }, then: { hp: true },
//            art: { left: "HP", right: null, fx: [206, 226] } }],  // 3; main e effetti voluti degli artefatti
//   grind: true | false,      // calcolo coi grind al massimo o con le rune come sono
//   ex: { game, farm, t_<id> },  // rune da non toccare: difese in gioco, squadre farming e altri team
//   result: { at, runes: [[6 id] x3], arts: [[id, id] x3], units: [{ sets, main, stats, combat, art }] } | null,
// }
// mins = valori minimi della scheda del mostro in gioco (come nei deck pubblici);
// flex = "o altro": se coi set scritti non si arriva ai minimi, va bene qualsiasi set;
// quelle scritte si portano sempre più in alto che si può, tranne quelle con `stop`
// (oltre quel valore non serve); quelle vuote sono ignorate (Flora, 1/1/2027), tranne
// quelle con `then`: si alzano dopo le altre, con quello che avanza.
import { isChilling, buffSpdOf, chillBuffsOf, allyBuffsOf, CHILLING_PER_BUFF, MAX_ALLY_BUFFS } from "./speedTunerCalc";
import { ART_MAIN, isFx, fxName, fxCode, fxSide, MAX_FX } from "./artifacts";
import { STAT_KEYS, STAT_LABEL, SET_NAMES, MAIN_OPTIONS, parseSets, parseMains, setsPieces } from "./presetReq";

export const KIND_LABEL = { atk: "Attacco", def: "Difesa" };
export const CAPPED = new Set(["critRate", "resistance", "accuracy"]); // tetto vero: 100%
export const newUnit = (name = "") => ({ name, lead: false, setsOpt: [], flex: false, main: { 2: null, 4: null, 6: null }, mins: {}, stop: {}, then: {}, art: { left: null, right: null, fx: [] } });
export const newTeam = (kind = "atk") => ({ kind, notes: "", turns: kind === "atk" ? [1, 2, 3] : null, teamSets: [], units: [{ ...newUnit(), lead: true }, newUnit(), newUnit()], grind: false, ex: {}, result: null });

const cleanTurns = (t) => (Array.isArray(t?.turns) && [...t.turns].sort().join() === "1,2,3" ? [...t.turns] : t?.ordered && t.turns === undefined ? [1, 2, 3] : null);
// Un tocco: questo mostro prende il turno n, chi ce l'aveva prende il suo. Ritoccando
// il turno acceso l'ordine si spegne (Flora, 1/1/2027).
export function setTurn(turns, i, n) {
  if (!turns) { const rest = [1, 2, 3].filter((x) => x !== n); return [0, 1, 2].map((j) => (j === i ? n : rest.shift())); }
  if (turns[i] === n) return null;
  return turns.map((x, j) => (j === i ? n : x === n ? turns[i] : x));
}
// Indici dei mostri dal primo all'ultimo a giocare, o null.
export const orderOf = (t) => (t?.turns ? [1, 2, 3].map((n) => t.turns.indexOf(n)) : null);
// Team salvati prima dei turni a tocco (1/1/2027, ore 19).
export const upgrade = (t) => (t && t.turns === undefined ? { ...t, turns: cleanTurns(t), teamSets: [] } : t);

// Chilling, Elsharion e Miles vanno più veloci per ogni buff in testa (stessi numeri dello
// Speed Tuner): quanti sono si scrive a mano, conta per l'ordine dei turni.
export const countsBuffs = (name) => isChilling(name) || !!buffSpdOf(name);
export const buffsOf = (u) => (isChilling(u.name) ? chillBuffsOf({ chillBuffs: u.buffs }) : buffSpdOf(u.name) ? allyBuffsOf({ allyBuffs: u.buffs }) : 0);
export const maxBuffs = (name) => (isChilling(name) ? 10 : MAX_ALLY_BUFFS);
export function headSpd(u, base) {
  const b = buffSpdOf(u.name);
  return isChilling(u.name) ? CHILLING_PER_BUFF * buffsOf(u) : b ? (b.flat ?? ((base || 0) * b.pct) / 100) * buffsOf(u) : 0;
}

// La SPD che si legge in gioco prima della battaglia: torre e leader sì, buff di partenza no
// (Flora, 1/1/2027: Charon 336 e Chilling 337 identici alla schermata della siege).
export const siegeSpd = (u, combat, base) => Math.round(combat - headSpd(u, base));

const text = (s, n) => (typeof s === "string" ? s.slice(0, n) : "");
const num = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));

const cleanMain = (m) => Object.fromEntries([2, 4, 6].map((s) => [s, MAIN_OPTIONS[s].includes(m?.[s]) ? m[s] : null]));

const cleanArt = (a) => ({ left: ART_MAIN[a?.left] ? a.left : null, right: ART_MAIN[a?.right] ? a.right : null, fx: [...new Set((Array.isArray(a?.fx) ? a.fx : []).map(Number).filter(isFx))].slice(0, MAX_FX) });

function cleanUnit(u) {
  const mins = {};
  for (const k of STAT_KEYS) { const v = num(u?.mins?.[k]); if (v != null && v > 0) mins[k] = Math.min(CAPPED.has(k) ? 100 : 999999, Math.round(v)); }
  const stop = Object.fromEntries(STAT_KEYS.filter((k) => mins[k] && u?.stop?.[k] === true).map((k) => [k, true]));
  const sets = (Array.isArray(u?.setsOpt) ? u.setsOpt : []).filter((x) => SET_NAMES.includes(x)).slice(0, 3);
  while (setsPieces(sets) > 6) sets.pop();
  const then = Object.fromEntries(STAT_KEYS.filter((k) => !mins[k] && u?.then?.[k] === true).map((k) => [k, true]));
  return { name: text(u?.name, 80).trim(), lead: !!u?.lead, setsOpt: sets, flex: !!u?.flex && sets.length > 0, main: cleanMain(u?.main), mins, stop, then, art: cleanArt(u?.art), ...(num(u?.buffs) != null ? { buffs: Math.max(0, Math.min(20, Math.round(num(u.buffs)))) } : {}) };
}

// Com'è fatto l'artefatto trovato: main ed effetti, senza dire quale è.
const cleanSide = (x) => (x && ART_MAIN[x.main] ? { main: x.main, fx: (Array.isArray(x.fx) ? x.fx : []).map(Number).filter(isFx).slice(0, 4) } : null);
function cleanResult(r) {
  if (!r || !Array.isArray(r.runes) || r.runes.length !== 3 || !Array.isArray(r.units) || r.units.length !== 3) return null;
  const runes = r.runes.map((l) => (Array.isArray(l) ? l.map(num).filter((x) => x != null).slice(0, 6) : []));
  if (runes.some((l) => l.length !== 6)) return null;
  const arts = Array.isArray(r.arts) && r.arts.length === 3 ? r.arts.map((l) => [0, 1].map((k) => num(l?.[k]))) : null;
  return {
    at: num(r.at) || Date.now(), runes, arts, grind: !!r.grind,
    units: r.units.map((u) => ({
      sets: (Array.isArray(u?.sets) ? u.sets : []).filter((x) => SET_NAMES.includes(x)).slice(0, 3),
      stats: Object.fromEntries(STAT_KEYS.map((k) => [k, num(u?.stats?.[k])]).filter(([, v]) => v != null).map(([k, v]) => [k, Math.round(v)])),
      main: cleanMain(u?.main), combat: num(u?.combat), art: u?.art ? { left: cleanSide(u.art.left), right: cleanSide(u.art.right), want: cleanArt({ fx: u.art.want }).fx } : null,
      relic: ART_MAIN[u?.relic?.main] && num(u.relic.v) > 0 ? { main: u.relic.main, v: Math.min(50, num(u.relic.v)) } : null,
    })),
  };
}

// Quello che arriva dal browser, ripulito: solo campi conosciuti e lunghezze limitate.
export function cleanTeam(t) {
  const units = [0, 1, 2].map((i) => cleanUnit(t?.units?.[i]));
  const lead = Math.max(0, units.findIndex((u) => u.lead));
  units.forEach((u, i) => { u.lead = i === lead; });
  const ex = {};
  for (const [k, v] of Object.entries(t?.ex && typeof t.ex === "object" ? t.ex : {}).slice(0, 80)) if (/^(game|farm|t_[\w-]{1,40})$/.test(k) && typeof v === "boolean") ex[k] = v;
  return {
    kind: t?.kind === "def" ? "def" : "atk", notes: text(t?.notes, 800),
    turns: cleanTurns(t), teamSets: (Array.isArray(t?.teamSets) ? t.teamSets : []).filter((x) => SET_NAMES.includes(x)).slice(0, 3), units, grind: !!t?.grind, ex, result: units.every((u) => u.name) ? cleanResult(t?.result) : null,
  };
}

// Niente nome da scrivere: il team sono i suoi tre mostri (Flora, 1/1/2027).
export const thenText = (u) => { const l = STAT_KEYS.filter((k) => u.then?.[k]).map((k) => STAT_LABEL[k]); return l.length ? `Poi più ${l.join(" e ")} possibile.` : ""; };
export const teamTitle = (t) => (t?.units || []).map((u) => u.name).filter(Boolean).join(" / ") || "Team nuovo";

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
  const { id, kind, notes, turns, teamSets, units, ownerNickname, updatedAt } = t;
  return { id, kind, notes, turns, teamSets, units, ownerNickname, updatedAt, result: t.result ? { at: t.result.at, grind: t.result.grind, units: t.result.units } : null };
}

// ------------------------------------------------------------- conversioni
// Team -> scheda pubblica (stessa forma dei deck di ATK Deck). Minimo = accettabile,
// quello che ha raggiunto l'autore (set, main stat e statistiche) = ottimale.
//
// Artefatti per la scheda pubblica: main ed effetti scritti (o scelti a logica, se l'autore
// li ha trovati), sul lato dove li ha lui.
function artText(u, got) {
  const mine = u.art?.fx || [], auto = !mine.length && got?.want?.length > 0, fx = mine.length ? mine : (got?.want || []).filter((c) => got.left?.fx.includes(c) || got.right?.fx.includes(c)), put = (key, t) => {
    const has = (c) => got?.left?.fx.includes(c) || got?.right?.fx.includes(c);
    const on = fx.filter((c) => (has(c) ? got[key]?.fx.includes(c) : !fxSide(c) || fxSide(c) === t));
    return { list: on.map(fxName), main: u.art?.[key] || (on.length || auto || u.art?.left || u.art?.right ? got?.[key]?.main : null) || null };
  };
  const l = put("left", 1), r = put("right", 2);
  return { artifactLeft: l.list, artifactRight: r.list, artifactLeftMainStat: l.main, artifactRightMainStat: r.main };
}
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
      ...artText(u, t.result?.units?.[i]?.art), relicMainStat: t.result?.units?.[i]?.relic?.main || null,
      combatStats: Object.fromEntries(STAT_KEYS.map((k) => [k, got?.[k] == null ? null : CAPPED.has(k) ? Math.min(100, got[k]) : got[k]])), notes: [thenText(u)],
    };
  });
  const req = {
    source: "manual", locks: true, updatedAt: Date.now(), updatedBy: t.ownerNickname || null,
    units: t.units.map((u, i) => {
      const got = t.result?.units?.[i]?.stats || {}, stats = {};
      for (const k of STAT_KEYS) {
        const v = got[k], min = k === "critRate" && v && u.mins[k] > v ? Math.round(v) : u.mins[k]; // coi buff ne bastava meno
        if (k === "spd") {
          if (min) stats.spd = { lvl: "red", min, ...(v > min && !u.stop?.spd ? { sug: Math.round(v) } : {}), locked: true };
        } else if (min) stats[k] = { lvl: "range", acc: min, opt: v && !u.stop?.[k] ? Math.max(min, CAPPED.has(k) ? Math.min(100, round(k, v)) : round(k, v)) : min, locked: true };
      }
      const same = looks[i].sets.join() === u.setsOpt.join();
      return { setsOpt: looks[i].sets, setsAcc: same ? null : u.setsOpt, main: looks[i].main, stats, lockSets: true, lockMain: true };
    }),
  };
  const strategy = [t.teamSets?.length ? `Nel team serve: ${t.teamSets.join(" + ")}, su chiunque.` : "", t.result?.grind ? "Statistiche con i grind al massimo." : "", t.notes || ""].filter(Boolean).join("\n");
  return { units, turnOrder: orderOf(t)?.map((i) => t.units[i].name) || [], strategy, warning: "", req };
}

// Deck pubblico -> team personale da cambiare come si vuole.
export function fromDeck(deck, kind = "atk") {
  const order = (deck.turnOrder || []).filter((n) => deck.units.slice(0, 3).some((u) => u.name === n));
  const three = deck.units.slice(0, 3).map((u, i) => ({ u, ru: deck.req?.units?.[i] }));
  const turns = new Set(order).size === 3 ? three.map(({ u }) => order.indexOf(u.name) + 1) : null;
  const units = three.map(({ u, ru }) => {
    const mins = {}, s = ru?.stats || {};
    for (const k of STAT_KEYS) { const v = s[k]?.lvl === "red" ? s[k].min : s[k]?.acc; if (num(v) > 0) mins[k] = Number(v); }
    const sets = ru?.setsOpt?.length ? ru.setsOpt : parseSets(u.runes);
    return {
      ...newUnit(u.name), lead: !!u.lead, setsOpt: [...sets], main: { 2: null, 4: null, 6: null, ...(ru?.main || parseMains(u.stats) || {}) },
      mins, art: { left: u.artifactLeftMainStat || null, right: u.artifactRightMainStat || null, fx: [...(u.artifactLeft || []), ...(u.artifactRight || [])].map(fxCode).filter(Boolean) },
    };
  });
  while (units.length < 3) units.push(newUnit());
  return cleanTeam({ ...newTeam(kind), turns, units, notes: deck.strategy || "" });
}
// Team condiviso da un altro -> copia mia (niente rune né esclusioni dell'altro).
export const copyOf = (t) => cleanTeam({ ...t, grind: false, ex: {}, result: null });
