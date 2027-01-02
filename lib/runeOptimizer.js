// Runaggio migliore dal JSON dell'account (pagina ATK Deck, parte 3 del
// brief Preset Siege, Flora 29/12/2026). Il calcolo gira
// tutto nel browser; mostri e rune ridotti si salvano nell'account (accountStore.js).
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
import { STAT_KEYS, setPieces, SET_ID, SET_BY_ID, STAT_LABEL_CODE, effHp, evaluateUnit, INTANGIBLE, wildSet, fullCounts } from "./presetReq";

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
  const arts = {};
  // Artefatti (1/1/2027): t 1 = attributo, 2 = tipo; k = elemento o tipo; m/v = main; s = effetti.
  const addArt = (a) => { if (a?.rid) arts[a.rid] = { id: a.rid, t: a.type, k: a.type === 1 ? a.attribute : a.unit_style, m: a.pri_effect?.[0], v: a.pri_effect?.[1], s: (a.sec_effects || []).map((e) => [e[0], e[1]]), up: a.level, on: a.occupied_id || null }; };
  const units = [];
  for (const u of arr(d.unit_list)) {
    const ur = arr(u.runes);
    for (const r of ur) addRune(r);
    for (const a of arr(u.artifacts)) addArt(a);
    units.push({
      id: u.unit_id, mid: u.unit_master_id, el: u.attribute, arts: arr(u.artifacts).map((a) => a.rid), lvl: u.unit_level, cls: u.class,
      con: u.con, atk: u.atk, def: u.def, spd: u.spd, res: u.resist, acc: u.accuracy, cr: u.critical_rate, cd: u.critical_damage,
      runes: ur.map((r) => r.rune_id),
      artifacts: arr(u.artifacts).map((a) => ({ pri_effect: a.pri_effect })),
      relics: arr(u.relics).map((a) => ({ pri_effect: a.pri_effect })),
    });
  }
  for (const r of arr(d.runes)) addRune(r);
  for (const a of arr(d.artifacts)) addArt(a);
  const siegeDef = {}, siegeArt = {};
  for (const deck of Object.values(d.guildsiege_defense_deck_equip_list || {})) {
    for (const eq of arr(deck?.equip)) {
      for (const rid of arr(eq.rune_id_list)) siegeDef[rid] = eq.unit_id;
      for (const rid of arr(eq.artifact_id_list)) siegeArt[rid] = eq.unit_id;
    }
  }
  // Team salvati in gioco (1/1/2027): t = contenuto, u = mostri, e = [mostro, rune, artefatti]
  // dei preset. Un mostro senza preset gioca con quello che ha addosso.
  const decks = arr(d.deck_list).map((k) => ({ t: k?.deck_type, u: arr(k?.unit_id_list).filter(Boolean), e: arr(k?.equip).map((q) => [q.unit_id, arr(q.rune_id_list), arr(q.artifact_id_list)]) }));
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
    units, runes, siegeDef, used, arts, siegeArt, decks,
    relics: arr(d.relics).map((r) => r?.pri_effect || []), // main e valore di tutte le relic
  };
}

// --------------------------------------------------------- rune -> vettore
const Z = () => ({ fhp: 0, fatk: 0, fdef: 0, fspd: 0, php: 0, patk: 0, pdef: 0, pres: 0, cr: 0, cd: 0, acc: 0 });
export function runeVec(r) {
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
export function unitBase(u) {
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
export function sheetFast(b, vecs, sets) {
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
function quickScore(ru, s, mainOnly = false) {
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
  if (mainOnly) return Math.round(main * 100) / 100;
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
// cap: SPD massima in battaglia (per accordare i turni); lead: % SPD della leader.
function searchUnit({ ru, sets, b, pool, top = 40, budget = 400000, cap = null, lead = 0, fast = false }) {
  const needSet = {};
  for (const s of sets || []) { const id = SET_ID[s]; needSet[id] = (needSet[id] || 0) + setPieces(s); }
  const needTotal = Object.values(needSet).reduce((a, c) => a + c, 0);
  if (needTotal > 6) return [];
  const free = 6 - needTotal;
  const w = weightsFor(ru, b);
  const mainReq = ru.main || {};
  // candidati per slot
  let K = free > 0 ? 4 : 5;
  const wilds = new Array(6).fill(null); // la Intangible migliore di ogni slot
  const build = (k) => {
    const perSlot = [];
    for (let slot = 1; slot <= 6; slot++) {
      const want = mainReq[slot] ? STAT_LABEL_CODE[mainReq[slot]] : null;
      const list = pool.filter((r) => r.slot === slot && (!want || r.pri?.[0] === want));
      const scored = list.map((r) => ({ r, v: r.vec, s: dot(r.vec, w) })).sort((a, c) => c.s - a.s);
      const chosen = new Map();
      for (const id of Object.keys(needSet)) for (const x of scored.filter((x) => String(x.r.set) === id).slice(0, k)) chosen.set(x.r.id, x);
      if (free > 0) for (const x of scored.slice(0, k)) chosen.set(x.r.id, x);
      if (cap != null) {
        // per scendere di SPD servono anche rune forti ma meno veloci
        const ns = list.map((r) => ({ r, v: r.vec, s: dot(r.vec, w) - r.vec.fspd * w.fspd })).sort((a, c) => c.s - a.s);
        for (const id of Object.keys(needSet)) for (const x of ns.filter((x) => String(x.r.set) === id).slice(0, 3)) chosen.set(x.r.id, x);
        if (free > 0) for (const x of ns.slice(0, 3)) chosen.set(x.r.id, x);
      }
      if (fast) {
        // per attaccarsi a chi gioca prima servono anche le più veloci
        const fs = [...scored].filter((x) => x.r.set !== INTANGIBLE).sort((a, c) => c.v.fspd - a.v.fspd || c.s - a.s);
        for (const id of Object.keys(needSet)) for (const x of fs.filter((x) => String(x.r.set) === id).slice(0, 2)) chosen.set(x.r.id, x);
        if (free > 0) for (const x of fs.slice(0, 2)) chosen.set(x.r.id, x);
      }
      for (const [id, x] of chosen) if (x.r.set === INTANGIBLE) chosen.delete(id);
      perSlot.push([...chosen.values()].sort((a, c) => c.s - a.s));
      // entra solo se, contata come runa di un set richiesto (o libera), sarebbe fra le k migliori
      const wild = scored.find((x) => x.r.set === INTANGIBLE);
      const enters = (fits) => { const l = scored.filter((x) => x.r.set !== INTANGIBLE && fits(x)); return l.length < k || wild.s > l[k - 1].s; };
      wilds[slot - 1] = wild && (Object.keys(needSet).some((id) => enters((x) => String(x.r.set) === id)) || (free > 0 && enters(() => true))) ? wild : null;
    }
    return perSlot;
  };
  let perSlot = build(K);
  while (K > 2 && perSlot.reduce((p, l) => p * Math.max(1, l.length), 1) > budget * 3) { K--; perSlot = build(K); }
  if (perSlot.some((l, i) => !l.length && !wilds[i])) return [];

  const best = [];
  const bySpd = new Map();
  let worst = -Infinity;
  const pick = new Array(6);
  const count = {};
  let evals = 0;
  const needIds = Object.keys(needSet).map(Number);
  // wild: -1 = giro senza Intangible, 0 = ancora da mettere, 1 = messa (una sola per mostro).
  const rec = (i, missing, wild) => {
    if (evals > budget) return;
    if (missing - (wild < 0 ? 0 : 1) > 6 - i) return; // non si arriva più ai set richiesti
    if (i === 6) {
      if (wild === 0) return;
      evals++;
      const cnt = wild > 0 ? fullCounts(count) : count;
      if (wild > 0 && needIds.some((id) => (cnt[id] || 0) < needSet[id])) return;
      const vecs = pick.map((x) => x.v);
      const flat = vecs.reduce((a, v) => a + v.fspd, 0);
      const swift = 25 * Math.floor((cnt[3] || 0) / 4);
      if (cap != null && b.spd + Math.ceil((b.spd * (swift + lead + 15)) / 100) + flat > cap) return;
      const s = sheetFast(b, vecs, cnt);
      const q = quickScore(ru, s);
      if (best.length < top || q > worst) {
        best.push({ q, runes: pick.map((x) => x.r), s, flat, swift });
        if (best.length > top * 2) { best.sort((a, c) => c.q - a.q); best.length = top; worst = best[top - 1].q; }
      }
      // la migliore combinazione per OGNI valore di SPD: serve per accordare
      // l'ordine dei turni del team (1 di SPD di differenza fra uno e l'altro)
      const key = s.spd;
      const prev = bySpd.get(key);
      if (!prev || q > prev.q) bySpd.set(key, { q, runes: pick.map((x) => x.r), s, flat, swift });
      return;
    }
    for (const x of perSlot[i]) {
      const id = x.r.set;
      const before = count[id] || 0;
      count[id] = before + 1;
      const helps = needSet[id] && before < needSet[id] ? 1 : 0;
      pick[i] = x;
      rec(i + 1, missing - helps, wild);
      count[id] = before;
    }
    if (wild === 0 && wilds[i]) { count[INTANGIBLE] = 1; pick[i] = wilds[i]; rec(i + 1, missing, 1); count[INTANGIBLE] = 0; }
  };
  rec(0, needTotal, -1);
  if (wilds.some(Boolean)) { evals = 0; rec(0, needTotal, 0); }
  best.sort((a, c) => c.q - a.q);
  const out = best.slice(0, top);
  const seen = new Set(out.map((c) => c.runes.map((r) => r.id).join(",")));
  for (const c of [...bySpd.values()].sort((a, c2) => c2.q - a.q).slice(0, 120)) {
    const k = c.runes.map((r) => r.id).join(",");
    if (!seen.has(k)) { seen.add(k); out.push(c); }
  }
  for (const c of out) c.main = quickScore(ru, c.s, true);
  return out;
}

// --------------------------------------------------------------- team
// deckUnits: [{ name }] (3); req: deck.req; acct: compactAccount();
// idsByName: nome normalizzato -> [com2us_id...] (doppioni collab compresi)
// turnOrder: indici dei 3 mostri nell'ordine dei turni (opzionale);
// leadSpd: % di SPD della leader per ogni mostro (0 se non vale per lui).
// turns: i turni veri, con buff e barre (makeTurns di lib/teamTurns.js) + head: SPD dei buff di
// partenza. Senza, ognuno sta 1 di SPD sotto a chi gioca prima.
// Rune e artefatti delle squadre farming: tutti i team salvati in gioco tranne quelli contro
// altri giocatori (1 Arena, 2 e 22 gilda e Siege). null = account salvato senza i team.
const PVP_DECKS = new Set([1, 2, 22]);
export function farmGear(acct) {
  if (!acct?.decks) return null;
  const units = new Map(acct.units.map((u) => [u.id, u])), runes = new Set(), arts = new Set();
  for (const k of acct.decks) {
    if (PVP_DECKS.has(k.t)) continue;
    const own = new Map(k.e.map(([id, r, a]) => [id, { r, a }]));
    for (const id of new Set([...k.u, ...own.keys()])) {
      const p = own.get(id), u = units.get(id);
      for (const r of p?.r.length ? p.r : u?.runes || []) if (acct.runes[r]) runes.add(r);
      for (const a of p?.r.length || p?.a.length ? p.a : u?.arts || []) arts.add(a);
    }
  }
  return { ids: [...runes], arts: [...arts] };
}
// Il mostro dell'account per un nome: fra i doppioni il più potenziato.
export function ownedUnit(acct, ids) {
  const mine = acct.units.filter((x) => ids.includes(x.mid));
  mine.sort((a, c) => (c.cls - a.cls) || (c.lvl - a.lvl) || (c.runes.length - a.runes.length));
  return mine[0] || null;
}
// Runaggio leggibile, con le stat esatte (stessa funzione del resto del sito).
export function describeBuild(u, runes, acct) {
  const raw = runes.map((r) => ({ set_id: r.set, slot_no: r.slot, pri_eff: r.pri, prefix_eff: r.pre, sec_eff: r.sec }));
  const cs = computeCombatStats(raw, { hp: u.con, atk: u.atk, def: u.def, spd: u.spd, resistance: u.res }, u.artifacts, u.relics, { accuracy: u.acc, critRate: u.cr, critDamage: u.cd }, null);
  const midOf = (id) => acct.units.find((x) => x.id === id)?.mid ?? null;
  const cnt = {};
  for (const r of runes) cnt[r.set] = (cnt[r.set] || 0) + 1;
  const sets = [], wild = SET_BY_ID[wildSet(cnt)] || null;
  for (const [id, n] of Object.entries(fullCounts(cnt))) { const nm = SET_BY_ID[id]; if (nm) for (let k = 0; k < Math.floor(n / setPieces(nm)); k++) sets.push(nm); }
  return {
    sets,
    stats: { hp: cs.hp, atk: cs.atk, def: cs.def, spd: cs.spd, critRate: cs.critRate, critDmg: cs.critDmg, resistance: cs.resistance, accuracy: cs.accuracy },
    base: { hp: u.con * 15, atk: u.atk, def: u.def, spd: u.spd, critRate: u.cr, critDmg: u.cd, resistance: u.res, accuracy: u.acc },
    runes: [...runes].sort((a, c) => a.slot - c.slot).map((r) => ({
      id: r.id, slot: r.slot, set: SET_BY_ID[r.set] || "?", as: r.set === INTANGIBLE ? wild : null, pri: r.pri, pre: r.pre, sec: r.sec, cls: r.cls, up: r.up,
      on: r.on, onMid: r.on ? midOf(r.on) : null, already: r.on === u.id, siegeDef: !!acct.siegeDef?.[r.id], usedElsewhere: !!acct.used?.[r.id],
    })),
  };
}

export function optimizeDeck({ deckUnits, req, acct, idsByName, normalize, onProgress, turnOrder = null, leadSpd = [0, 0, 0], turns = null }) {
  const units = deckUnits.slice(0, 3);
  const allRunes = Object.values(acct.runes).filter((r) => r.slot >= 1 && r.slot <= 6);
  for (const r of allRunes) r.vec = runeVec(r);
  const pool = allRunes;

  const owned = units.map((u) => {
    const ids = idsByName.get(normalize(u.name)) || [];
    return ownedUnit(acct, ids);
  });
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
      lists.push(...searchUnit({ ru, sets: ru.setsAcc, b, pool }).map((c) => ({ ...c, version: "acc", q: Math.min(c.q, 99), main: Math.min(c.main, 99) })));
    }
    lists.sort((a, c) => c.q - a.q);
    // SPD in battaglia: base + ceil(base × (Swift + leader + torre 15%) / 100) + rune
    for (const c of lists) c.combat = b.spd + Math.ceil((b.spd * (c.swift + (leadSpd[i] || 0) + 15)) / 100) + c.flat;
    return { unit: owned[i], b, list: lists.slice(0, 170) };
  });

  // i 3 mostri insieme: nessuna runa in comune; prima il punteggio del più
  // debole, poi l'ordine dei turni accordato con 1 di SPD di differenza
  // (come si tunano i team, Flora 29/12/2026), poi più SPD possibile.
  const ord = Array.isArray(turnOrder) && turnOrder.length === 3 && new Set(turnOrder).size === 3 ? turnOrder : null;
  const ids = results.map((r) => r.list.map((c) => new Set(c.runes.map((x) => x.id))));
  const clash = (i, x, j, y) => { for (const r of results[i].list[x].runes) if (ids[j][y].has(r.id)) return true; return false; };
  // Stessa regola di "I miei team" (Flora, 2/1/2027): prima i minimi scritti, poi i turni
  // attaccati, poi il resto. Un punto di SPD che serve ai turni vale TURN punti di punteggio
  // (fra accettabile e ottimale ce ne sono 40): si cede solo per un guadagno più grande. tier: 0 = manca un minimo, 1 = sotto l'accettabile, 2 = a posto.
  const TURN = 5, tier = (q) => (q < 0 ? 0 : q < 60 ? 1 : 2), head = (k) => turns?.head?.[k] || 0;
  const evalKey = (combo, ordered, short = 0) => {
    const qs = combo.map((c) => c.main);
    const minQ = Math.min(...qs);
    let gap = 0, fast = 0;
    if (ordered) {
      const sp = ord.map((k) => combo[k].combat);
      gap = (sp[0] - sp[1] - 1) + (sp[1] - sp[2] - 1);
      fast = sp[0];
    } else fast = combo.reduce((a, c) => a + c.combat, 0);
    return tier(minQ) * 1e12 + (minQ - TURN * short) * 1e7 + qs.reduce((a, q) => a + q, 0) * 1e4 - gap * 10 + fast * 0.01;
  };
  let bestCombo = null, bestKey = -Infinity, ordered = false;
  const L = results.map((r) => r.list);
  // Turni: il primo prende la build migliore (più veloce a parità), il
  // secondo si cerca con SPD massima = primo − 1, il terzo = secondo − 1, senza
  // riusare le rune già prese. Si provano le 3 build migliori del primo.
  if (ord && L[ord[0]].length) {
    const first = [...L[ord[0]]].sort((a, c) => c.main - a.main || c.combat - a.combat);
    const tries = [];
    for (const c of first) { if (!tries.some((t) => t.combat === c.combat)) tries.push(c); if (tries.length >= 3) break; }
    for (const c1 of tries) {
      const used = new Set(c1.runes.map((r) => r.id));
      const pick = { [ord[0]]: c1 };
      const spd = [null, null, null];
      spd[ord[0]] = c1.combat + head(ord[0]);
      let ok = true, capNext = c1.combat - 1, short = 0;
      for (const k of [ord[1], ord[2]]) {
        const ru = req?.units?.[k] || { setsOpt: [], stats: {} };
        const poolK = pool.filter((r) => !used.has(r.id));
        const bK = results[k].b, w = turns?.window(k, spd, true), near = w ? w.near - head(k) : 0;
        if (w) capNext = Math.min(w.hi, w.far) - head(k);
        const miss = (c) => Math.max(0, Math.ceil(near - c.combat - 0.5));
        let cands = searchUnit({ ru, sets: ru.setsOpt, b: bK, pool: poolK, cap: capNext, lead: leadSpd[k] || 0, budget: 200000, top: 30, fast: near > 0 });
        if (ru.setsAcc?.length) cands = cands.concat(searchUnit({ ru, sets: ru.setsAcc, b: bK, pool: poolK, cap: capNext, lead: leadSpd[k] || 0, budget: 200000, top: 30, fast: near > 0 }).map((c) => ({ ...c, version: "acc", main: Math.min(c.main, 99) })));
        for (const c of cands) c.combat = bK.spd + Math.ceil((bK.spd * (c.swift + (leadSpd[k] || 0) + 15)) / 100) + c.flat;
        cands.sort((a, c) => tier(c.main) - tier(a.main) || c.main - TURN * miss(c) - (a.main - TURN * miss(a)) || c.combat - a.combat);
        const best = cands[0];
        if (!best) { ok = false; break; }
        pick[k] = { ...best, version: best.version || "opt" };
        for (const r of best.runes) used.add(r.id);
        capNext = best.combat - 1;
        spd[k] = best.combat + head(k);
        short += miss(best);
      }
      if (!ok) continue;
      const combo = [pick[0], pick[1], pick[2]];
      const key = evalKey(combo, true, short);
      if (key > bestKey) { bestKey = key; bestCombo = combo; ordered = true; }
    }
  }
  if (!bestCombo) {
  if (L.every((l) => l.length)) {
    for (const tryOrder of [false]) {
      for (let x = 0; x < L[0].length; x++) for (let y = 0; y < L[1].length; y++) {
        if (clash(0, x, 1, y)) continue;
        const a = L[0][x], bb = L[1][y];
        if (tryOrder) {
          const pa = { 0: a.combat, 1: bb.combat };
          const i0 = ord.indexOf(0), i1 = ord.indexOf(1);
          if ((i0 < i1 && pa[0] <= pa[1]) || (i1 < i0 && pa[1] <= pa[0])) continue;
        }
        for (let z = 0; z < L[2].length; z++) {
          const c = L[2][z];
          if (tryOrder) {
            const sp = [a.combat, bb.combat, c.combat];
            if (!(sp[ord[0]] > sp[ord[1]] && sp[ord[1]] > sp[ord[2]])) continue;
          }
          if (clash(0, x, 2, z) || clash(1, y, 2, z)) continue;
          const key = evalKey([a, bb, c], tryOrder);
          if (key > bestKey) { bestKey = key; bestCombo = [a, bb, c]; ordered = tryOrder; }
        }
      }
      if (bestCombo) break;
    }
  }
  }
  if (!bestCombo) bestCombo = results.map((r) => r.list[0] || null);
  const orderInfo = ord && bestCombo.every(Boolean) ? { order: ord, combat: bestCombo.map((c) => c.combat), ok: turns ? turns.report(bestCombo.map((c, k) => c.combat + head(k))).ok : ordered } : null;

  // risultato leggibile, con le stat esatte (stessa funzione del resto del sito)
  const out = bestCombo.map((combo, i) => {
    const u = owned[i];
    if (!combo) return { name: units[i].name, runes: [], stats: null, eval: null, version: null };
    const d = describeBuild(u, combo.runes, acct);
    const ev = evaluateUnit(req?.units?.[i], { sets: d.sets, stats: d.stats }, units[i].name);
    return { name: units[i].name, version: combo.version, eval: ev, combat: combo.combat, ...d };
  });
  return { status: "ok", units: out, orderInfo };
}

export function statLine(e) {
  if (!e || !e[0]) return null;
  const code = e[0], val = (e[1] || 0) + (e[3] || 0);
  const lab = { 1: "HP", 2: "HP", 3: "ATK", 4: "ATK", 5: "DEF", 6: "DEF", 8: "SPD", 9: "CRI Rate", 10: "CRI Dmg", 11: "Resistance", 12: "Accuracy" }[code] || "?";
  const pct = [2, 4, 6, 9, 10, 11, 12].includes(code);
  return { label: lab, value: val, pct, grind: e[3] || 0, gem: e[2] === 1 };
}
