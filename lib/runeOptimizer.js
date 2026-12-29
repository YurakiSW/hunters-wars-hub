// Runaggio migliore dal JSON dell'account (pagina ATK Deck, parte 3 del
// brief Preset Siege, Flora 29/12/2026). Gira tutto nel browser: il JSON
// non lascia mai il computer/telefono del giocatore.
//
// Regole del brief:
//  - prima i requisiti (set, main stat, statistiche rosse), poi il punteggio;
//  - i 3 mostri si calcolano insieme: una runa non può stare su due mostri
//    dello stesso team;
//  - le rune usate in altri preset d'attacco restano disponibili, e anche
//    quelle delle difese: in gioco i team d'attacco salvati possono usare
//    qualsiasi runa, l'unico vincolo è non metterla su due mostri dello
//    stesso team (Flora, 29/12/2026).
import { computeCombatStats } from "./runeSets";
import { STAT_KEYS, STAT_PCT, setPieces, SET_ID, SET_BY_ID, STAT_LABEL_CODE, effHp, evaluateUnit } from "./presetReq";

// ---------------------------------------------------------------- account
// Il JSON di SWEX è la risposta HubUserLogin del gioco.
export function compactAccount(json) {
  const d = json?.unit_list ? json : json?.data?.unit_list ? json.data : null;
  if (!d) throw new Error("Questo non sembra il JSON dell'account (manca unit_list). Serve il file .json che crea SWEX.");
  const runes = {};
  const addRune = (r) => {
    if (!r?.rune_id) return;
    runes[r.rune_id] = {
      id: r.rune_id, set: r.set_id, slot: r.slot_no, cls: r.class, up: r.upgrade_curr,
      pri: r.pri_eff, pre: r.prefix_eff, sec: r.sec_eff, on: r.occupied_type === 1 ? r.occupied_id : null,
    };
  };
  const arr = (x) => (Array.isArray(x) ? x : x && typeof x === "object" ? Object.values(x) : []);
  const units = [];
  for (const u of arr(d.unit_list)) {
    const ur = arr(u.runes);
    for (const r of ur) addRune(r);
    units.push({
      id: u.unit_id, mid: u.unit_master_id, lvl: u.unit_level, cls: u.class,
      con: u.con, atk: u.atk, def: u.def, spd: u.spd, res: u.resist, acc: u.accuracy, cr: u.critical_rate, cd: u.critical_damage,
      runes: ur.map((r) => r.rune_id),
      artifacts: arr(u.artifacts).map((a) => ({ pri_effect: a.pri_effect })),
      relics: arr(u.relics).map((a) => ({ pri_effect: a.pri_effect })),
    });
  }
  for (const r of arr(d.runes)) addRune(r);
  const siegeDef = {};
  for (const deck of Object.values(d.guildsiege_defense_deck_equip_list || {})) {
    for (const eq of arr(deck?.equip)) for (const rid of arr(eq.rune_id_list)) siegeDef[rid] = eq.unit_id;
  }
  // Rune usate anche in altri team salvati (preset di ogni contenuto, difese
  // Siege/Arena/World Arena): si segnala soltanto, potenziarle cambia anche quei team.
  const used = {};
  const mark = (equip) => { for (const eq of arr(equip)) for (const rid of arr(eq?.rune_id_list)) used[rid] = (used[rid] || 0) + 1; };
  for (const dk of arr(d.deck_list)) mark(dk?.equip);
  for (const deck of Object.values(d.guildsiege_defense_deck_equip_list || {})) mark(deck?.equip);
  mark(d.defense_deck_info?.equip);
  mark(d.server_arena_defense_deck_info?.equip);
  return {
    v: 1,
    wizard: d.wizard_info?.wizard_name || null,
    at: Date.now(),
    units, runes, siegeDef, used,
  };
}

// --------------------------------------------------------- rune -> vettore
const Z = () => ({ fhp: 0, fatk: 0, fdef: 0, fspd: 0, php: 0, patk: 0, pdef: 0, pres: 0, cr: 0, cd: 0, acc: 0 });
function runeVec(r) {
  const v = Z();
  for (const e of [r.pri, r.pre, ...(r.sec || [])]) {
    if (!e || !e[0]) continue;
    const code = e[0], val = (e[1] || 0) + (e[3] || 0);
    if (code === 1) v.fhp += val; else if (code === 2) v.php += val; else if (code === 3) v.fatk += val;
    else if (code === 4) v.patk += val; else if (code === 5) v.fdef += val; else if (code === 6) v.pdef += val;
    else if (code === 8) v.fspd += val; else if (code === 9) v.cr += val; else if (code === 10) v.cd += val;
    else if (code === 11) v.pres += val; else if (code === 12) v.acc += val;
  }
  return v;
}
const SELF_SET = { 1: ["hp", 15, 2], 2: ["def", 15, 2], 3: ["spd", 25, 4], 7: ["res", 20, 2], 8: ["atk", 35, 4], 4: ["cr", 12, 2], 5: ["cd", 40, 4], 6: ["acc", 20, 2] };

// Base del mostro dell'account + artefatti/relic (restano quelli che ha addosso).
function unitBase(u) {
  const b = { hp: u.con * 15, atk: u.atk, def: u.def, spd: u.spd, res: u.res, acc: u.acc ?? 0, cr: u.cr ?? 15, cd: u.cd ?? 50, fhp: 0, fatk: 0, fdef: 0, rhp: 0, ratk: 0, rdef: 0 };
  for (const a of u.artifacts || []) {
    const [code, val] = a.pri_effect || [];
    if (code === 100) b.fhp += val; else if (code === 101) b.fatk += val; else if (code === 102) b.fdef += val;
  }
  const rel = u.relics?.[0]?.pri_effect;
  if (rel) { if (rel[0] === 100) b.rhp += rel[1]; else if (rel[0] === 101) b.ratk += rel[1]; else if (rel[0] === 102) b.rdef += rel[1]; }
  return b;
}

// Statistiche della scheda con 6 rune (stessa regola di arrotondamento di
// computeCombatStats: ogni fonte di % si arrotonda per eccesso a parte).
function sheetFast(b, vecs, sets) {
  let fhp = b.fhp, fatk = b.fatk, fdef = b.fdef, fspd = 0, php = b.rhp, patk = b.ratk, pdef = b.rdef, pres = 0, cr = b.cr, cd = b.cd, acc = b.acc;
  for (const v of vecs) { fhp += v.fhp; fatk += v.fatk; fdef += v.fdef; fspd += v.fspd; php += v.php; patk += v.patk; pdef += v.pdef; pres += v.pres; cr += v.cr; cd += v.cd; acc += v.acc; }
  let shp = 0, satk = 0, sdef = 0, sspd = 0, sres = 0;
  for (const id in sets) {
    const s = SELF_SET[id];
    if (!s) continue;
    const st = Math.floor(sets[id] / s[2]);
    if (!st) continue;
    const add = s[1] * st;
    if (s[0] === "hp") shp += add; else if (s[0] === "def") sdef += add; else if (s[0] === "spd") sspd += add;
    else if (s[0] === "res") sres += add; else if (s[0] === "atk") satk += add; else if (s[0] === "cr") cr += add;
    else if (s[0] === "cd") cd += add; else if (s[0] === "acc") acc += add;
  }
  const w = (base, flat, p, sp) => base + Math.ceil((base * p) / 100) + Math.ceil((base * sp) / 100) + flat;
  return {
    hp: w(b.hp, fhp, php, shp), atk: w(b.atk, fatk, patk, satk), def: w(b.def, fdef, pdef, sdef), spd: w(b.spd, fspd, 0, sspd),
    critRate: cr, critDmg: cd, resistance: b.res + pres + sres, accuracy: acc,
  };
}

// ------------------------------------------------------------- punteggio
function band(v, acc, opt) {
  if (opt <= acc) return v >= opt ? 100 : v >= acc ? 60 : (60 * v) / acc;
  if (v >= opt) return 100;
  if (v >= acc) return 60 + (40 * (v - acc)) / (opt - acc);
  return Math.max(0, (60 * v) / acc);
}
// Numero solo per ordinare le combinazioni: rosse mancanti = negativo
// (più vicino a 0 = più vicino al minimo), poi il punteggio del brief.
function quickScore(ru, s) {
  const st = ru.stats || {};
  let pen = 0;
  for (const k of STAT_KEYS) {
    const r = st[k];
    if (r?.lvl === "red" && s[k] < r.min) pen += (r.min - s[k]) / Math.max(1, r.min);
  }
  if (pen > 0) return -100 * pen;
  const scores = [];
  const hpR = st.hp?.lvl === "range" ? st.hp : null, defR = st.def?.lvl === "range" ? st.def : null;
  const tank = hpR && defR;
  if (tank) scores.push(band(effHp(s.hp, s.def), effHp(hpR.acc, defR.acc), effHp(hpR.opt, defR.opt)));
  for (const k of STAT_KEYS) {
    const r = st[k];
    if (r?.lvl !== "range" || (tank && (k === "hp" || k === "def"))) continue;
    scores.push(band(s[k], r.acc, r.opt));
  }
  // SPD: prima la suggerita (ottimale), poi il minimo
  for (const k of STAT_KEYS) {
    const r = st[k];
    if (r?.lvl === "red" && r.sug != null) scores.push(band(s[k], r.min, r.sug));
  }
  let main = 100;
  if (scores.length) {
    const min = Math.min(...scores);
    main = min < 60 ? min : scores.reduce((a, b) => a + b, 0) / scores.length;
  }
  // A parità (tutto all'ottimale, o stesso punteggio), vince chi ha più SPD:
  // in questi team più speed è sempre meglio (Flora, 29/12/2026). Pesa
  // pochissimo, quindi non sacrifica mai una statistica richiesta.
  const spdTie = Math.min(0.9, Math.max(0, (s.spd || 0) / 1000));
  let extra = 0;
  for (const k of STAT_KEYS) {
    const r = st[k];
    if (!r || k === "spd") continue;
    const ref = r.lvl === "red" ? r.min : r.opt;
    extra += Math.min(0.02, Math.max(0, (s[k] - ref) / Math.max(1, ref)) * 0.02);
  }
  return Math.round(main * 100) / 100 + spdTie + extra;
}

// Peso di ogni componente della runa per il pre-filtro (quanto avvicina ai requisiti).
function weightsFor(ru, b) {
  const st = ru.stats || {};
  const w = Z();
  const need = (k, base) => {
    const r = st[k];
    if (!r) return 0;
    const target = r.lvl === "red" ? r.sug ?? r.min : r.opt;
    const gap = Math.max(1, target - base);
    return (r.lvl === "red" ? 2 : 1) / gap;
  };
  const hpW = need("hp", b.hp), atkW = need("atk", b.atk), defW = need("def", b.def), spdW = need("spd", b.spd);
  w.fhp = hpW; w.php = (hpW * b.hp) / 100; w.fatk = atkW; w.patk = (atkW * b.atk) / 100;
  w.fdef = defW; w.pdef = (defW * b.def) / 100; w.fspd = spdW;
  w.cr = need("critRate", b.cr); w.cd = need("critDmg", b.cd); w.pres = need("resistance", b.res); w.acc = need("accuracy", b.acc);
  // un minimo di valore anche alle stat senza requisiti, per gli spareggi
  for (const k in w) w[k] = w[k] || 0;
  return w;
}
const dot = (v, w) => v.fhp * w.fhp + v.php * w.php + v.fatk * w.fatk + v.patk * w.patk + v.fdef * w.fdef + v.pdef * w.pdef + v.fspd * w.fspd + v.cr * w.cr + v.cd * w.cd + v.pres * w.pres + v.acc * w.acc;

// Le migliori combinazioni di 6 rune per UN mostro, con un certo gruppo di set.
function searchUnit({ ru, sets, b, pool, top = 40, budget = 400000 }) {
  const needSet = {};
  for (const s of sets || []) { const id = SET_ID[s]; needSet[id] = (needSet[id] || 0) + setPieces(s); }
  const needTotal = Object.values(needSet).reduce((a, c) => a + c, 0);
  if (needTotal > 6) return [];
  const free = 6 - needTotal;
  const w = weightsFor(ru, b);
  const mainReq = ru.main || {};
  // candidati per slot
  let K = free > 0 ? 4 : 5;
  const build = (k) => {
    const perSlot = [];
    for (let slot = 1; slot <= 6; slot++) {
      const want = mainReq[slot] ? STAT_LABEL_CODE[mainReq[slot]] : null;
      const list = pool.filter((r) => r.slot === slot && (!want || r.pri?.[0] === want));
      const scored = list.map((r) => ({ r, v: r.vec, s: dot(r.vec, w) })).sort((a, c) => c.s - a.s);
      const chosen = new Map();
      for (const id of Object.keys(needSet)) for (const x of scored.filter((x) => String(x.r.set) === id).slice(0, k)) chosen.set(x.r.id, x);
      if (free > 0) for (const x of scored.slice(0, k)) chosen.set(x.r.id, x);
      perSlot.push([...chosen.values()].sort((a, c) => c.s - a.s));
    }
    return perSlot;
  };
  let perSlot = build(K);
  while (K > 2 && perSlot.reduce((p, l) => p * Math.max(1, l.length), 1) > budget * 3) { K--; perSlot = build(K); }
  if (perSlot.some((l) => !l.length)) return [];

  const best = [];
  let worst = -Infinity;
  const pick = new Array(6);
  const cnt = {};
  let evals = 0;
  const rec = (i, missing) => {
    if (evals > budget) return;
    if (missing > 6 - i) return; // non si arriva più ai set richiesti
    if (i === 6) {
      evals++;
      const s = sheetFast(b, pick.map((x) => x.v), cnt);
      const q = quickScore(ru, s);
      if (best.length < top || q > worst) {
        best.push({ q, runes: pick.map((x) => x.r), s });
        if (best.length > top * 2) { best.sort((a, c) => c.q - a.q); best.length = top; worst = best[top - 1].q; }
      }
      return;
    }
    for (const x of perSlot[i]) {
      const id = x.r.set;
      const before = cnt[id] || 0;
      cnt[id] = before + 1;
      const helps = needSet[id] && before < needSet[id] ? 1 : 0;
      pick[i] = x;
      rec(i + 1, missing - helps);
      cnt[id] = before;
    }
  };
  rec(0, needTotal);
  best.sort((a, c) => c.q - a.q);
  return best.slice(0, top);
}

// --------------------------------------------------------------- team
// deckUnits: [{ name }] (3); req: deck.req; acct: compactAccount();
// idsByName: nome normalizzato -> [com2us_id...] (doppioni collab compresi)
export function optimizeDeck({ deckUnits, req, acct, idsByName, normalize, excludeSiegeDef = false, onProgress }) {
  const units = deckUnits.slice(0, 3);
  const unitNameById = {};
  const allRunes = Object.values(acct.runes).filter((r) => r.slot >= 1 && r.slot <= 6);
  for (const r of allRunes) r.vec = runeVec(r);
  const pool = excludeSiegeDef ? allRunes.filter((r) => !acct.siegeDef[r.id]) : allRunes;

  const owned = units.map((u) => {
    const ids = idsByName.get(normalize(u.name)) || [];
    const mine = acct.units.filter((x) => ids.includes(x.mid));
    mine.sort((a, c) => (c.cls - a.cls) || (c.lvl - a.lvl) || (c.runes.length - a.runes.length));
    return mine[0] || null;
  });
  for (const x of acct.units) unitNameById[x.id] = x.mid;
  const missing = units.map((u, i) => (owned[i] ? null : u.name)).filter(Boolean);
  if (missing.length) return { status: "missing", missing };

  const results = units.map((u, i) => {
    onProgress?.(i);
    const ru = req?.units?.[i] || { setsOpt: [], stats: {} };
    const b = unitBase(owned[i]);
    const lists = [];
    const optList = searchUnit({ ru, sets: ru.setsOpt, b, pool }).map((c) => ({ ...c, version: "opt" }));
    lists.push(...optList);
    if (ru.setsAcc?.length) {
      lists.push(...searchUnit({ ru, sets: ru.setsAcc, b, pool }).map((c) => ({ ...c, version: "acc", q: Math.min(c.q, 99) })));
    }
    lists.sort((a, c) => c.q - a.q);
    return { unit: owned[i], b, list: lists.slice(0, 40) };
  });

  // i 3 mostri insieme: nessuna runa in comune, si massimizza il più debole
  let bestCombo = null, bestKey = -Infinity;
  const [A, B, C] = results.map((r) => r.list.length ? r.list : [null]);
  for (const a of A) for (const bb of B) {
    if (a && bb && a.runes.some((r) => bb.runes.includes(r))) continue;
    for (const c of C) {
      if (c && ((a && a.runes.some((r) => c.runes.includes(r))) || (bb && bb.runes.some((r) => c.runes.includes(r))))) continue;
      const qs = [a, bb, c].map((x) => (x ? x.q : -1000));
      const key = Math.min(...qs) * 1000 + qs.reduce((s, q) => s + q, 0);
      if (key > bestKey) { bestKey = key; bestCombo = [a, bb, c]; }
    }
  }
  if (!bestCombo) bestCombo = results.map((r) => r.list[0] || null);

  // risultato leggibile, con le stat esatte (stessa funzione del resto del sito)
  const out = bestCombo.map((combo, i) => {
    const u = owned[i];
    if (!combo) return { name: units[i].name, runes: [], stats: null, eval: null, version: null };
    const raw = combo.runes.map((r) => ({ set_id: r.set, slot_no: r.slot, pri_eff: r.pri, prefix_eff: r.pre, sec_eff: r.sec }));
    const cs = computeCombatStats(raw, { hp: u.con, atk: u.atk, def: u.def, spd: u.spd, resistance: u.res }, u.artifacts, u.relics, { accuracy: u.acc, critRate: u.cr, critDamage: u.cd }, null);
    const stats = { hp: cs.hp, atk: cs.atk, def: cs.def, spd: cs.spd, critRate: cs.critRate, critDmg: cs.critDmg, resistance: cs.resistance, accuracy: cs.accuracy };
    const setsHave = (() => {
      const cnt = {};
      for (const r of combo.runes) cnt[r.set] = (cnt[r.set] || 0) + 1;
      const s = [];
      for (const [id, n] of Object.entries(cnt)) { const nm = SET_BY_ID[id]; if (nm) for (let k = 0; k < Math.floor(n / setPieces(nm)); k++) s.push(nm); }
      return s;
    })();
    const ev = evaluateUnit(req?.units?.[i], { sets: setsHave, stats }, units[i].name);
    return {
      name: units[i].name, version: combo.version, sets: setsHave, stats, eval: ev,
      base: { hp: u.con * 15, atk: u.atk, def: u.def, spd: u.spd, critRate: u.cr, critDmg: u.cd, resistance: u.res, accuracy: u.acc },
      runes: combo.runes.sort((a, c) => a.slot - c.slot).map((r) => ({
        id: r.id, slot: r.slot, set: SET_BY_ID[r.set] || "?", pri: r.pri, pre: r.pre, sec: r.sec, cls: r.cls, up: r.up,
        on: r.on, onMid: r.on ? unitNameById[r.on] : null, already: r.on === u.id, siegeDef: !!acct.siegeDef?.[r.id], usedElsewhere: !!acct.used?.[r.id],
      })),
    };
  });
  return { status: "ok", units: out };
}

export function statLine(e) {
  if (!e || !e[0]) return null;
  const code = e[0], val = (e[1] || 0) + (e[3] || 0);
  const lab = { 1: "HP", 2: "HP", 3: "ATK", 4: "ATK", 5: "DEF", 6: "DEF", 8: "SPD", 9: "CRI Rate", 10: "CRI Dmg", 11: "Resistance", 12: "Accuracy" }[code] || "?";
  const pct = [2, 4, 6, 9, 10, 11, 12].includes(code);
  return { label: lab, value: val, pct, grind: e[3] || 0, gem: e[2] === 1 };
}
export { STAT_PCT };
