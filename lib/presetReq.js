// Requisiti dei deck d'attacco (pagina ATK Deck, brief "Preset Siege",
// Flora 29/12/2026). Tutto qui è puro: lo usano il server (calcolo in
// automatico dalle build vinte in Siege) e il browser (guida, calcolatore,
// runaggio dal JSON).
//
// I valori sono SEMPRE quelli della scheda del mostro in gioco: rune, set,
// artefatti e relic, senza torre di gilda e senza leader skill. È il numero
// che il giocatore legge aprendo il mostro, quindi è l'unico confronto che
// non si presta a malintesi.
//
// deck.req = {
//   units: [{                      // stesso ordine di deck.units
//     setsOpt: ["Violent", "Will"],  // set completi del runaggio ottimale
//     setsAcc: null | [...],         // null = stessi set anche per l'accettabile
//     main: { 2: "SPD", 4: "HP%", 6: "HP%" },  // null = qualsiasi
//     stats: {
//       spd: { lvl: "red", min: 239 },              // fondamentale
//       hp:  { lvl: "range", opt: 30000, acc: 26000 }, // verde / giallo
//     },
//   }],
//   source: "auto" | "manual", builds: 3, updatedAt, updatedBy
// }

export const STAT_KEYS = ["hp", "atk", "def", "spd", "critRate", "critDmg", "resistance", "accuracy"];
export const STAT_GROUP_1 = ["hp", "atk", "def", "spd"];
export const STAT_GROUP_2 = ["critRate", "critDmg", "resistance", "accuracy"];
export const STAT_LABEL = { hp: "HP", atk: "ATK", def: "DEF", spd: "SPD", critRate: "CRI Rate", critDmg: "CRI Dmg", resistance: "Resistance", accuracy: "Accuracy" };
export const STAT_PCT = { critRate: true, critDmg: true, resistance: true, accuracy: true };
// Base fissa di gioco quando il bestiario non ce l'ha.
export const DEFAULT_BASE = { critRate: 15, critDmg: 50, resistance: 15, accuracy: 0 };

// Set da 4 pezzi; tutti gli altri sono da 2.
const FOUR_PIECE = new Set(["Swift", "Fatal", "Despair", "Vampire", "Violent", "Rage"]);
export const SET_NAMES = [
  "Violent", "Swift", "Despair", "Fatal", "Rage", "Vampire",
  "Will", "Shield", "Revenge", "Destroy", "Nemesis", "Blade", "Focus", "Energy", "Guard", "Endure",
  "Fight", "Determination", "Enhance", "Accuracy", "Tolerance", "Seal", "Intangible",
];
export const SET_ID = {
  Energy: 1, Guard: 2, Swift: 3, Blade: 4, Rage: 5, Focus: 6, Endure: 7, Fatal: 8, Despair: 10, Vampire: 11,
  Violent: 13, Nemesis: 14, Will: 15, Shield: 16, Revenge: 17, Destroy: 18, Fight: 19, Determination: 20,
  Enhance: 21, Accuracy: 22, Tolerance: 23, Seal: 24, Intangible: 25,
};
export const SET_BY_ID = Object.fromEntries(Object.entries(SET_ID).map(([k, v]) => [v, k]));
export const setPieces = (name) => (FOUR_PIECE.has(name) ? 4 : 2);

// Runa Intangible (1/1/2027): al massimo una per mostro, fa da pezzo mancante di un set. Se
// i set a cui manca un pezzo sono due, non ne completa nessuno (provato in gioco da Flora:
// 3 Violent + 1 Will + Intangible = niente).
export const INTANGIBLE = 25;
const PIECES = Uint8Array.from({ length: 64 }, (_, id) => (SET_BY_ID[id] && id !== INTANGIBLE ? setPieces(SET_BY_ID[id]) : 0));
// count: pezzi per id di set (oggetto o array). -> id del set che completa, 0 = nessuno.
export function wildSet(count) {
  if (!(count[INTANGIBLE] > 0)) return 0;
  let one = 0;
  for (let id = 1; id < 32; id++) {
    const n = count[id], p = PIECES[id];
    if (!n || !p || n % p !== p - 1) continue;
    if (one) return 0;
    one = id;
  }
  return one;
}
// Gli stessi conteggi, con il pezzo della Intangible al suo posto.
export function fullCounts(count) { const w = wildSet(count); return w ? { ...count, [w]: count[w] + 1 } : count; }
export const setIcon = (name) => `/runes/${String(name || "").toLowerCase()}.png`;

// Main stat ammesse negli slot 2/4/6 (stessa dicitura di lib/gameData.js).
export const MAIN_OPTIONS = {
  2: ["SPD", "ATK%", "DEF%", "HP%", "ATK flat", "DEF flat", "HP flat"],
  4: ["CRIT Rate%", "CRIT DMG%", "ATK%", "DEF%", "HP%", "ATK flat", "DEF flat", "HP flat"],
  6: ["ATK%", "DEF%", "HP%", "Resistance%", "Accuracy%", "ATK flat", "DEF flat", "HP flat"],
};
// Codici stat dei log/JSON di gioco <-> dicitura.
export const STAT_CODE_LABEL = { 1: "HP flat", 2: "HP%", 3: "ATK flat", 4: "ATK%", 5: "DEF flat", 6: "DEF%", 8: "SPD", 9: "CRIT Rate%", 10: "CRIT DMG%", 11: "Resistance%", 12: "Accuracy%" };
export const STAT_LABEL_CODE = Object.fromEntries(Object.entries(STAT_CODE_LABEL).map(([k, v]) => [v, Number(k)]));
// Etichetta corta per l'esagono (come in gioco).
export const MAIN_SHORT = { "HP flat": "HP", "HP%": "HP%", "ATK flat": "ATK", "ATK%": "ATK%", "DEF flat": "DEF", "DEF%": "DEF%", SPD: "SPD", "CRIT Rate%": "CRI R", "CRIT DMG%": "CRI D", "Resistance%": "RES", "Accuracy%": "ACC" };

// "Violent / Will", "Violent + Will", "Swift x4 / Will" -> ["Violent", "Will"]
export function parseSets(text) {
  // Formati visti: "Violent / Will" (dai replay: un nome per set, senza
  // conteggi), "Violent + Will", "Will x3", "3x Will", "Swift/Will/Guard".
  // I set da 4 vengono prima, poi quelli da 2, finché si arriva a 6 rune.
  const t = String(text || "");
  const found = [];
  for (const name of SET_NAMES) {
    const re = new RegExp(`(?:(\\d)\\s*[x×*]\\s*)?\\b${name}\\b(?:\\s*[x×*]\\s*(\\d))?`, "gi");
    let m;
    while ((m = re.exec(t))) {
      // il numero può essere di pezzi ("Will x2", "x4", "x6") o di set ("Will x3")
      const raw = Number(m[1] || m[2] || 1);
      const sets = FOUR_PIECE.has(name) ? 1 : raw === 2 ? 1 : raw === 4 ? 2 : raw === 6 ? 3 : Math.max(1, Math.min(3, raw));
      for (let i = 0; i < sets; i++) found.push({ name, at: m.index });
    }
  }
  found.sort((x, y) => setPieces(y.name) - setPieces(x.name) || x.at - y.at);
  const out = [];
  let pieces = 0;
  for (const f of found) {
    if (pieces + setPieces(f.name) > 6) continue;
    out.push(f.name);
    pieces += setPieces(f.name);
  }
  return out;
}
// "SPD / HP% / Accuracy%" -> { 2: "SPD", 4: "HP%", 6: "Accuracy%" }
export function parseMains(text) {
  const parts = String(text || "").split("/").map((s) => s.trim());
  const norm = (s) => {
    if (!s) return null;
    const low = s.toLowerCase().replace(/\s+/g, " ");
    for (const opts of Object.values(MAIN_OPTIONS)) for (const o of opts) if (o.toLowerCase() === low) return o;
    if (/^cri(t)?\s*r/i.test(s)) return "CRIT Rate%";
    if (/^cri(t)?\s*d/i.test(s)) return "CRIT DMG%";
    if (/^res/i.test(s)) return "Resistance%";
    if (/^acc/i.test(s)) return "Accuracy%";
    if (/^spd$/i.test(s)) return "SPD";
    if (/^hp$/i.test(s)) return "HP%";
    if (/^atk$/i.test(s)) return "ATK%";
    if (/^def$/i.test(s)) return "DEF%";
    if (/^cr$/i.test(s)) return "CRIT Rate%";
    if (/^cd$/i.test(s)) return "CRIT DMG%";
    return null;
  };
  const [a, b, c] = parts;
  const main = { 2: norm(a), 4: norm(b), 6: norm(c) };
  return main[2] || main[4] || main[6] ? main : null;
}
export function setsLabel(sets) {
  return (sets || []).length ? sets.join(" + ") : "Set libero";
}
// I set richiesti stanno in 6 rune? (Violent+Will sì, Violent+Will+Will no)
export function setsPieces(sets) {
  return (sets || []).reduce((s, n) => s + setPieces(n), 0);
}

// Insiemi di set completi che il giocatore porta, dalle 6 rune.
export function setsFromRunes(runes) {
  const count = {};
  for (const r of runes || []) if (r?.set_id) count[r.set_id] = (count[r.set_id] || 0) + 1;
  const out = [];
  for (const [id, n] of Object.entries(fullCounts(count))) {
    const name = SET_BY_ID[id];
    if (!name) continue;
    for (let i = 0; i < Math.floor(n / setPieces(name)); i++) out.push(name);
  }
  return out.sort((a, b) => setPieces(b) - setPieces(a) || SET_NAMES.indexOf(a) - SET_NAMES.indexOf(b));
}
// Il giocatore ha tutti i set richiesti? (i pezzi in più non contano)
function setsSatisfy(required, have) {
  const left = [...(have || [])];
  for (const s of required || []) {
    const i = left.indexOf(s);
    if (i < 0) return false;
    left.splice(i, 1);
  }
  return true;
}

// HP effettivi: quanto danno assorbe il mostro. Formula della community
// (riduzione danno = 1000 / (1140 + 3,5 × DEF)), verificata sul brief:
// 30.000 HP / 1.200 DEF -> 160.200.
export function effHp(hp, def) {
  if (!(hp > 0) || def == null) return null;
  return (hp * (1140 + 3.5 * def)) / 1000;
}

const r10 = (v) => Math.round(v / 10) * 10;
const r100 = (v) => Math.round(v / 100) * 100;
function roundStat(key, v) {
  if (v == null || !Number.isFinite(v)) return null;
  if (key === "hp") return r100(v);
  if (key === "atk" || key === "def") return r10(v);
  return Math.round(v);
}

// --------------------------------------------------------------------------
// Valutazione di una build
// --------------------------------------------------------------------------
// Punteggio di una statistica a fascia: 60 al giallo, 100 al verde, lineare
// in mezzo; sotto il giallo scende verso 0 (60 × valore / giallo).
function bandScore(v, acc, opt) {
  if (v == null || !Number.isFinite(v)) return 0;
  if (opt <= acc) return v >= opt ? 100 : v >= acc ? 60 : (60 * v) / acc;
  if (v >= opt) return 100;
  if (v >= acc) return 60 + (40 * (v - acc)) / (opt - acc);
  return Math.max(0, (60 * v) / acc);
}

function fmt(key, v) {
  if (v == null) return "—";
  const n = Math.round(v);
  return STAT_PCT[key] ? `${n}%` : n.toLocaleString("it-IT");
}

// reqUnit: un elemento di deck.req.units. player: { sets: [...] | null, stats: { hp, ... } }
// version: "opt" | "acc" (quale set controllare; i valori si valutano sempre su entrambe le fasce)
export function evaluateUnit(reqUnit, player, name = "") {
  const res = { name, score: 0, status: "no", blocked: false, issues: [], stats: {}, tank: null, setOk: null };
  if (!reqUnit) return { ...res, status: "nd", score: null };
  const stats = reqUnit.stats || {};
  const p = player?.stats || {};
  const tag = name ? `${name}: ` : "";

  // 1. Set
  if (player?.sets) {
    const okOpt = setsSatisfy(reqUnit.setsOpt, player.sets);
    const okAcc = reqUnit.setsAcc ? setsSatisfy(reqUnit.setsAcc, player.sets) : okOpt;
    res.setOk = okOpt ? "opt" : okAcc ? "acc" : false;
    if (!okOpt && !okAcc) {
      res.blocked = true;
      const need = reqUnit.setsAcc ? `${setsLabel(reqUnit.setsOpt)} oppure ${setsLabel(reqUnit.setsAcc)}` : setsLabel(reqUnit.setsOpt);
      res.issues.push({ sev: "grave", stat: "set", text: `${tag}set sbagliato, serve ${need}.`, gain: 100 });
    } else if (!okOpt) {
      res.issues.push({ sev: "improve", stat: "set", text: `${tag}set accettabile; per l'ottimale serve ${setsLabel(reqUnit.setsOpt)}.`, gain: 5 });
    }
  }

  // 2. Rosse
  for (const key of STAT_KEYS) {
    const r = stats[key];
    if (!r || r.lvl !== "red") continue;
    const v = p[key];
    const ok = v != null && v >= r.min;
    res.stats[key] = { v, red: r.min, ok, score: ok ? 100 : 0 };
    if (!ok) {
      res.blocked = true;
      const gap = v == null ? null : r.min - v;
      const why = key === "spd" ? " per essere in tick" : "";
      res.issues.push({ sev: "grave", stat: key, gap, text: v == null ? `${tag}manca il valore di ${STAT_LABEL[key]} (serve almeno ${fmt(key, r.min)}).` : `${tag}mancano ${fmt(key, gap)} ${STAT_LABEL[key]}${why}. Senza, il deck non è utilizzabile.`, gain: 100 });
    } else if (r.sug != null && v < r.sug) {
      res.issues.push({ sev: "improve", stat: key, gap: r.sug - v, text: `${tag}${STAT_LABEL[key]} accettabile; per l'ottimale mancano ${fmt(key, r.sug - v)}.`, gain: 10 });
    } else {
      res.issues.push({ sev: "ok", stat: key, text: `${tag}${STAT_LABEL[key]} ${fmt(key, v)}: obbligatoria raggiunta.` });
    }
  }

  // 3. Tankyness: HP e DEF insieme, se entrambe hanno la fascia verde/gialla.
  const scores = [];
  // SPD suggerita: per l'ottimale serve arrivarci (minimo = 60, suggerita = 100)
  for (const key of STAT_KEYS) {
    const r = stats[key];
    if (r?.lvl === "red" && r.sug != null && p[key] != null && p[key] >= r.min) scores.push({ key, score: bandScore(p[key], r.min, r.sug) });
  }
  const hpR = stats.hp?.lvl === "range" ? stats.hp : null;
  const defR = stats.def?.lvl === "range" ? stats.def : null;
  let tankDone = false;
  if (hpR && defR && p.hp != null && p.def != null) {
    const eOpt = effHp(hpR.opt, defR.opt), eAcc = effHp(hpR.acc, defR.acc), eMe = effHp(p.hp, p.def);
    const sc = bandScore(eMe, eAcc, eOpt);
    res.tank = { me: eMe, opt: eOpt, acc: eAcc, score: sc };
    scores.push({ key: "tank", score: sc });
    tankDone = true;
    for (const key of ["hp", "def"]) {
      const r = stats[key];
      res.stats[key] = { v: p[key], opt: r.opt, acc: r.acc, ok: p[key] >= r.acc, score: bandScore(p[key], r.acc, r.opt), viaTank: true };
    }
    if (sc < 60) {
      res.issues.push({ sev: "grave", stat: "tank", text: `${tag}troppo fragile: HP effettivi ${fmt("hp", eMe)}, minimo ${fmt("hp", eAcc)}. Servono più HP o più DEF (per esempio +${fmt("hp", Math.max(0, hpR.acc - p.hp) || Math.ceil((eAcc - eMe) / ((1140 + 3.5 * p.def) / 1000)))} HP).`, gain: 60 - sc });
    } else if (sc < 100) {
      const lowHp = p.hp < hpR.acc, lowDef = p.def < defR.acc;
      const comp = lowHp ? " La DEF alta compensa gli HP bassi." : lowDef ? " Gli HP alti compensano la DEF bassa." : "";
      const missHp = Math.max(0, hpR.opt - p.hp), missDef = Math.max(0, defR.opt - p.def);
      const miss = [missHp ? `${fmt("hp", missHp)} HP` : null, missDef ? `${fmt("def", missDef)} DEF` : null].filter(Boolean).join(" e ");
      res.issues.push({ sev: "improve", stat: "tank", text: `${tag}resistenza accettabile.${comp}${miss ? ` Per l'ottimale mancano ${miss}.` : ""}`, gain: 100 - sc });
    } else {
      res.issues.push({ sev: "ok", stat: "tank", text: `${tag}HP e DEF ottimali.` });
    }
  }

  // 4. Le altre statistiche a fascia
  for (const key of STAT_KEYS) {
    const r = stats[key];
    if (!r || r.lvl !== "range") continue;
    if (tankDone && (key === "hp" || key === "def")) continue;
    const v = p[key];
    const sc = bandScore(v, r.acc, r.opt);
    res.stats[key] = { v, opt: r.opt, acc: r.acc, ok: v != null && v >= r.acc, score: sc };
    scores.push({ key, score: sc });
    if (v == null) {
      res.issues.push({ sev: "grave", stat: key, text: `${tag}manca il valore di ${STAT_LABEL[key]} (minimo ${fmt(key, r.acc)}).`, gain: 60 });
    } else if (v < r.acc) {
      res.issues.push({ sev: "grave", stat: key, gap: r.acc - v, text: `${tag}${STAT_LABEL[key]} sotto il minimo: mancano ${fmt(key, r.acc - v)} per l'accettabile.`, gain: 60 - sc });
    } else if (v < r.opt) {
      res.issues.push({ sev: "improve", stat: key, gap: r.opt - v, text: `${tag}${STAT_LABEL[key]} accettabile, mancano ${fmt(key, r.opt - v)} per l'ottimale.`, gain: 100 - sc });
    } else {
      res.issues.push({ sev: "ok", stat: key, text: `${tag}${STAT_LABEL[key]} ottimale.` });
    }
  }

  // Punteggio del mostro: con una statistica sotto il minimo vale quella
  // (sotto 60), altrimenti la media. Set o rossa mancanti bloccano a 0.
  if (res.blocked) res.score = 0;
  else if (!scores.length) res.score = 100;
  else {
    const min = Math.min(...scores.map((s) => s.score));
    res.score = min < 60 ? min : scores.reduce((s, x) => s + x.score, 0) / scores.length;
  }
  if (res.setOk === "acc" && res.score > 99) res.score = 99;
  res.score = Math.round(res.score);
  res.status = res.blocked || res.score < 60 ? "no" : res.score >= 100 ? "opt" : "acc";
  return res;
}

// Il team vale quanto il suo mostro più debole.
export function evaluateTeam(req, players, names) {
  const units = (req?.units || []).slice(0, 3).map((ru, i) => evaluateUnit(ru, players?.[i], names?.[i] || ""));
  const valid = units.filter((u) => u.status !== "nd");
  const score = valid.length ? Math.min(...valid.map((u) => u.score)) : null;
  const blocked = valid.some((u) => u.blocked || u.status === "no");
  const status = score == null ? "nd" : blocked ? "no" : score >= 100 ? "opt" : "acc";
  const issues = units.flatMap((u) => u.issues);
  const order = { grave: 0, improve: 1, ok: 2 };
  issues.sort((a, b) => order[a.sev] - order[b.sev] || (b.gain || 0) - (a.gain || 0));
  return { score, status, units, issues, weakest: valid.length ? units.indexOf(valid.find((u) => u.score === score)) : -1 };
}

export const STATUS_LABEL = { opt: "Ottimale", acc: "Utilizzabile", no: "Non utilizzabile", nd: "Senza requisiti" };

// --------------------------------------------------------------------------
// Requisiti in automatico dalle build che hanno VINTO in Siege
// (regola approvata da Flora il 29/12/2026):
//   verde  = la build migliore che ha vinto
//   giallo = la più bassa che ha vinto lo stesso
//   rosso  = la SPD minima vista nelle vittorie
// builds: per ogni mostro, lista di { sets, main, stats, wins } (stats = scheda)
// base: per ogni mostro, stat a 6★ lv40 (può mancare)
// --------------------------------------------------------------------------
export function autoReqFromBuilds(buildsPerUnit, basePerUnit = []) {
  const units = buildsPerUnit.map((builds, i) => {
    const list = (builds || []).filter((b) => b?.stats);
    if (!list.length) return null;
    const base = basePerUnit[i] || {};
    // build migliore: più vittorie, poi più stat investite in totale
    const invest = (b) => STAT_KEYS.reduce((s, k) => {
      const v = b.stats[k];
      const bb = base[k] ?? (k === "hp" ? 10000 : k === "atk" || k === "def" ? 700 : k === "spd" ? 100 : DEFAULT_BASE[k] || 0);
      if (v == null) return s;
      return s + (STAT_PCT[k] ? (v - bb) / 100 : (v - bb) / Math.max(1, bb));
    }, 0);
    const best = [...list].sort((a, b) => (b.wins || 0) - (a.wins || 0) || invest(b) - invest(a))[0];
    const stats = {};
    let estimated = false;
    const minOf = (k) => Math.min(...list.map((b) => b.stats[k]).filter((v) => v != null));
    // SPD: sempre fondamentale
    // SPD: minimo = la più bassa che ha vinto; suggerita = quella della build migliore
    if (best.stats.spd != null) {
      const min = Math.floor(minOf("spd"));
      stats.spd = { lvl: "red", min, ...(best.stats.spd > min ? { sug: Math.round(best.stats.spd) } : {}) };
    }
    const keep = (k, v) => {
      const b = base[k];
      if (v == null) return false;
      if (k === "hp") return b ? v >= b * 1.4 : true;
      if (k === "def") return b ? v >= b * 1.4 : true;
      if (k === "atk") return b ? v >= b * 1.6 : v >= 1500;
      if (k === "critRate") return v >= 50;
      if (k === "critDmg") return v >= (b ?? 50) + 60;
      if (k === "accuracy") return v >= (b ?? 0) + 25;
      if (k === "resistance") return v >= (b ?? 15) + 35;
      return false;
    };
    for (const k of STAT_KEYS) {
      if (k === "spd") continue;
      const opt = best.stats[k];
      if (!keep(k, opt)) continue;
      let o = k === "critRate" ? Math.min(100, opt) : opt;
      let a = minOf(k);
      if (k === "critRate") a = Math.min(100, a);
      if (list.length < 2 || a >= o * 0.97) {
        estimated = true;
        // una sola build (o tutte uguali): il giallo è un 10% sotto
        a = STAT_PCT[k] ? Math.max(base[k] ?? DEFAULT_BASE[k] ?? 0, o - 10) : o * 0.9;
      }
      // chi ha vinto anche senza: il minimo è la base (nessun investimento)
      const b0 = base[k] ?? DEFAULT_BASE[k];
      if (b0 != null && a < b0) a = b0;
      o = roundStat(k, o); a = roundStat(k, Math.min(a, o));
      if (STAT_PCT[k] === undefined && k !== "hp") { /* atk/def già arrotondati */ }
      stats[k] = { lvl: "range", opt: o, acc: a };
    }
    // set accettabile: un'altra combinazione completa (6 rune) che ha vinto almeno 2 volte
    const combos = new Map();
    for (const b of list) {
      const s = b.sets || [];
      if (setsPieces(s) !== 6 || setsLabel(s) === setsLabel(best.sets || [])) continue;
      const k = setsLabel(s);
      combos.set(k, { s, n: (combos.get(k)?.n || 0) + (b.wins || 1) });
    }
    const otherSets = [...combos.values()].sort((a, b) => b.n - a.n).find((c) => c.n >= 2)?.s || null;
    return {
      setsOpt: best.sets || [],
      setsAcc: otherSets || null,
      main: best.main || null,
      stats,
      // su cosa si basa l'accettabile: la build più bassa che ha vinto, o una
      // stima (10% sotto l'ottimale) quando di build vinte ce n'è una sola
      accBasis: estimated ? "estimate" : "builds",
      wins: list.length,
      // la build migliore vera, da mostrare come "Build vinta in Siege" anche
      // quando il deck non ha rune sue (es. creato a mano)
      best: { stats: best.stats, sets: best.sets || [], main: best.main || null },
    };
  });
  return { units, source: "auto", builds: Math.max(0, ...buildsPerUnit.map((b) => (b || []).length)) };
}

// Soglie messe a mano hanno sempre la precedenza (Flora, 29/12/2026): quando
// si ricalcola dalla Siege, i valori bloccati (locked) restano quelli della
// gilda, il resto si aggiorna. Vale anche per set e main stat bloccati e per
// le statistiche tolte a mano (offLocks).
export function mergeReq(oldReq, autoReq) {
  if (!oldReq) return autoReq;
  if (!autoReq) return oldReq;
  // requisiti scritti a mano prima che esistessero i blocchi: tutto bloccato
  const legacy = oldReq.source === "manual" && !oldReq.locks;
  const n = Math.max(oldReq.units?.length || 0, autoReq.units?.length || 0);
  const units = [];
  for (let i = 0; i < n; i++) {
    const o = oldReq.units?.[i], a = autoReq.units?.[i];
    if (!o) { units.push(a || null); continue; }
    if (!a || legacy) {
      const u = JSON.parse(JSON.stringify(o));
      if (legacy) { for (const k in u.stats || {}) u.stats[k].locked = true; u.lockSets = true; u.lockMain = true; }
      units.push(u); continue;
    }
    const u = JSON.parse(JSON.stringify(a));
    u.stats = u.stats || {};
    for (const [k, r] of Object.entries(o.stats || {})) if (r?.locked) u.stats[k] = { ...r };
    for (const k of o.offLocks || []) delete u.stats[k];
    if (o.offLocks?.length) u.offLocks = [...o.offLocks];
    if (o.lockSets) { u.setsOpt = o.setsOpt; u.setsAcc = o.setsAcc; u.lockSets = true; }
    if (o.lockMain) { u.main = o.main; u.lockMain = true; }
    units.push(u);
  }
  const anyLock = units.some((u) => u && (u.lockSets || u.lockMain || u.offLocks?.length || Object.values(u.stats || {}).some((r) => r?.locked)));
  return { ...autoReq, units, locks: anyLock || undefined };
}
