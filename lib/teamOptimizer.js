// Ottimizzatore di "I miei team" (Flora, 1/1/2027). Diverso da quello dei deck
// pubblici (runeOptimizer.js): qui il giocatore scrive i minimi che gli servono. Prima
// si raggiungono tutti, poi le statistiche scritte si portano più in alto che si può,
// tranne quelle con lo stop ("oltre non serve"); quelle lasciate vuote non contano
// niente. E si possono escludere delle rune.
//
// Come cerca, per ogni mostro:
//  1. partenze: la combinazione migliore per tanti modi diversi di pesare le
//     statistiche (esatta, con i set richiesti già a posto);
//  2. miglioramento: cambia 1, poi 2, poi 3 rune per volta finché non trova più
//     niente di meglio fra TUTTE le rune disponibili.
// I 3 mostri si fanno insieme provando tutte le precedenze (chi sceglie per primo)
// e poi rifinendo a giro: nessuna runa su due mostri, turni nell'ordine scelto.
import { SET_ID, STAT_KEYS, STAT_LABEL_CODE, setPieces } from "./presetReq";
import { runeVec, unitBase, ownedUnit, describeBuild } from "./runeOptimizer";

const TOWER = 15;
const FIELDS = ["fhp", "fatk", "fdef", "fspd", "php", "patk", "pdef", "pres", "cr", "cd", "acc"];
const N = FIELDS.length;

// ------------------------------------------------------------- punteggio
// S = somma delle 6 rune; cnt = pezzi per set. Stesse regole della scheda del
// mostro (sheetFast): ogni fonte di % si arrotonda per eccesso a parte.
const st = new Float64Array(8); // stesso ordine di STAT_KEYS: hp atk def spd cr cd res acc
function sheet(b, S, cnt) {
  const up = (base, p) => Math.ceil((base * p) / 100);
  st[0] = b.hp + up(b.hp, S[4] + b.rhp) + up(b.hp, (cnt[1] >> 1) * 15) + S[0] + b.fhp;
  st[1] = b.atk + up(b.atk, S[5] + b.ratk) + up(b.atk, (cnt[8] >> 2) * 35) + S[1] + b.fatk;
  st[2] = b.def + up(b.def, S[6] + b.rdef) + up(b.def, (cnt[2] >> 1) * 15) + S[2] + b.fdef;
  st[3] = b.spd + up(b.spd, (cnt[3] >> 2) * 25) + S[3];
  st[4] = b.cr + S[8] + (cnt[4] >> 1) * 12;
  st[5] = b.cd + S[9] + (cnt[5] >> 2) * 40;
  st[6] = b.res + S[7] + (cnt[7] >> 1) * 20;
  st[7] = b.acc + S[10] + (cnt[6] >> 1) * 20;
}
const combatSpd = (P, S, cnt) => P.b.spd + Math.ceil((P.b.spd * ((cnt[3] >> 2) * 25 + P.lead + TOWER)) / 100) + S[3];

// Quanto valgono le statistiche da alzare. In scala logaritmica, rispetto alla base:
// +10% di HP vale come +10% di ATK o di SPD. CRI Rate e CRI Dmg contano insieme, come
// nel danno vero, e il CRI Rate oltre 100 non conta; Resistance e Accuracy fino a 100.
// Le statistiche non scelte non contano: solo a parità si preferisce chi ha anche più
// SPD, HP e DEF (mai al prezzo di un punto vero di quelle chieste).
const HP = 0, ATK = 1, DEF = 2, SPD = 3, CR = 4, CD = 5, RES = 6, ACC = 7;
const LN = (v, base) => 100 * Math.log(Math.max(1, v) / Math.max(1, base));
function goalValue(P, combat) {
  const p = P.push, b = P.b;
  let g = 0.002 * (LN(combat, b.spd) + LN(st[0], b.hp) + LN(st[2], b.def));
  if (p[HP]) g += LN(st[0], b.hp);
  if (p[ATK]) g += LN(st[1], b.atk);
  if (p[DEF]) g += LN(st[2], b.def);
  if (p[SPD]) g += LN(combat, b.spd);
  if (p[CR] && p[CD]) g += LN(1 + (Math.min(100, st[4]) * st[5]) / 10000, 1);
  else if (p[CR]) g += 0.5 * Math.min(100, st[4]);
  else if (p[CD]) g += LN(1 + st[5] / 100, 1);
  if (p[RES]) g += 0.5 * Math.min(100, st[6]);
  if (p[ACC]) g += 0.5 * Math.min(100, st[7]);
  return g;
}
// Prima i minimi e l'ordine dei turni, poi l'obiettivo. `beat`: punteggio da battere;
// se con quello che manca ai minimi non ci può arrivare, si evita il resto del conto.
const MAX_GOAL = 2000;
function keyOf(P, S, cnt, lo, hi, beat = -Infinity) {
  sheet(P.b, S, cnt);
  const c = combatSpd(P, S, cnt);
  let pen = 0;
  for (const [i, min] of P.mins) if (st[i] < min) pen += (min - st[i]) / min;
  if (c < lo) pen += (lo - c) / 100;
  if (c > hi) pen += (c - hi) / 100;
  if (pen > 0 && MAX_GOAL - 1e5 * pen <= beat) return -Infinity;
  return goalValue(P, c) - 1e5 * pen;
}

// ------------------------------------------------------------- un mostro
function problem(ru, u, lead, slots) {
  const need = new Uint8Array(32);
  for (const s of ru.setsOpt || []) need[SET_ID[s]] += setPieces(s);
  const needIds = [...need.keys()].filter((i) => need[i]);
  const mine = slots.map((list, i) => {
    const want = ru.main?.[i + 1] ? STAT_LABEL_CODE[ru.main[i + 1]] : null;
    return want ? list.filter((x) => x.main === want) : list;
  });
  const mins = STAT_KEYS.map((k, i) => [i, Number(ru.mins?.[k]) || 0]).filter(([, m]) => m > 0);
  // Niente da alzare = si va di SPD, che non è mai sprecata.
  const push = STAT_KEYS.map((k) => Number(ru.mins?.[k]) > 0 && !ru.stop?.[k]);
  if (!push.some(Boolean)) push[SPD] = true;
  return { b: unitBase(u), lead, need, needIds, needTotal: needIds.reduce((a, i) => a + need[i], 0), slots: mine, mins, push };
}

// Quanto pesa ogni riga di runa: per i minimi (quanto avvicina) e per l'obiettivo.
function baseWeights(P) {
  const { b } = P, min = new Float64Array(N), goal = new Float64Array(N);
  const typ = { hp: b.hp * 2.6, atk: b.atk * 2.6, def: b.def * 2.4 };
  const add = (w, i, x) => {
    if (i === 0) { w[0] += x; w[4] += (x * b.hp) / 100; } else if (i === 1) { w[1] += x; w[5] += (x * b.atk) / 100; }
    else if (i === 2) { w[2] += x; w[6] += (x * b.def) / 100; } else if (i === 3) w[3] += x;
    else if (i === 4) w[8] += x; else if (i === 5) w[9] += x; else if (i === 6) w[7] += x; else w[10] += x;
  };
  const base = [b.hp, b.atk, b.def, b.spd, b.cr, b.cd, b.res, b.acc];
  for (const [i, m] of P.mins) add(min, i, 1 / Math.max(m * 0.08, m - base[i]));
  const p = P.push;
  add(goal, SPD, 0.002 / (2.3 * b.spd)); add(goal, HP, 0.002 / typ.hp); add(goal, DEF, 0.002 / typ.def);
  if (p[HP]) add(goal, HP, 1 / typ.hp);
  if (p[ATK]) add(goal, ATK, 1 / typ.atk);
  if (p[DEF]) add(goal, DEF, 1 / typ.def);
  if (p[SPD]) add(goal, SPD, 1 / (2.3 * b.spd));
  if (p[CR]) add(goal, CR, p[CD] ? 0.0068 : 0.005);
  if (p[CD]) add(goal, CD, p[CR] ? 0.0036 : 0.0045);
  if (p[RES]) add(goal, RES, 0.005);
  if (p[ACC]) add(goal, ACC, 0.005);
  return { min, goal };
}

const dot = (v, w) => { let s = 0; for (let i = 0; i < N; i++) s += v[i] * w[i]; return s; };

// La combinazione che vale di più con pesi fissi e i set richiesti (esatta).
function linearBest(P, w, used) {
  const ids = P.needIds;
  let states = new Map([["0,0,0", { s: 0, pick: [], c: [0, 0, 0] }]]);
  for (let slot = 0; slot < 6; slot++) {
    const top = new Map(); // set richiesto -> migliore; -1 = qualsiasi
    for (const x of P.slots[slot]) {
      if (used[x.i]) continue;
      const s = dot(x.v, w), g = ids.indexOf(x.set);
      if (g >= 0 && !(top.get(g)?.s >= s)) top.set(g, { s, x });
      if (!(top.get(-1)?.s >= s)) top.set(-1, { s, x });
    }
    const next = new Map();
    for (const a of states.values()) for (const { s, x } of top.values()) {
      const c = [...a.c], g = ids.indexOf(x.set);
      if (g >= 0) c[g] = Math.min(P.need[ids[g]], c[g] + 1);
      const k = c.join();
      if (!(next.get(k)?.s >= a.s + s)) next.set(k, { s: a.s + s, pick: [...a.pick, x], c });
    }
    states = next;
  }
  return states.get([0, 1, 2].map((g) => (ids[g] != null ? P.need[ids[g]] : 0)).join())?.pick || null;
}

// Cambia 1, 2 o 3 rune per volta finché migliora.
const SWAP2 = 26, SWAP3 = 7;
function improve(P, start, used, lo, hi) {
  const cur = [...start], S = new Float64Array(N), T = new Float64Array(N), cnt = new Uint8Array(32);
  for (const x of cur) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; }
  let key = keyOf(P, S, cnt, lo, hi);
  const okSets = () => { for (const id of P.needIds) if (cnt[id] < P.need[id]) return false; return true; };
  const take = (slot, x) => { const o = cur[slot]; for (let f = 0; f < N; f++) S[f] += x.v[f] - o.v[f]; cnt[o.set]--; cnt[x.set]++; cur[slot] = x; };
  const one = () => {
    let best = null, bk = key + 1e-9;
    for (let slot = 0; slot < 6; slot++) {
      const o = cur[slot];
      cnt[o.set]--;
      for (const x of P.slots[slot]) {
        if (x === o || used[x.i]) continue;
        cnt[x.set]++;
        if (okSets()) {
          for (let f = 0; f < N; f++) T[f] = S[f] - o.v[f] + x.v[f];
          const k = keyOf(P, T, cnt, lo, hi, bk);
          if (k > bk) { bk = k; best = [[slot, x]]; }
        }
        cnt[x.set]--;
      }
      cnt[o.set]++;
    }
    return best && { best, bk };
  };
  // Le rune più promettenti da qui: pendenza del punteggio nel punto attuale, più
  // quelle che aiutano i minimi (che cambiando una runa possono saltare).
  const shortlist = (m) => {
    const w = new Float64Array(N);
    for (let f = 0; f < N; f++) { const d = f < 3 ? 60 : 6; T.set(S); T[f] += d; w[f] = (keyOf(P, T, cnt, lo, hi) - key) / d; }
    const ws = [w, P.w.min, P.w.goal, P.w.mix];
    return P.slots.map((list, slot) => {
      const free = list.filter((x) => !used[x.i] && x !== cur[slot]), out = new Set();
      const per = Math.ceil(m / ws.length);
      for (const ww of ws) {
        const sc = free.map((x) => [dot(x.v, ww), x]).sort((a, c) => c[0] - a[0]);
        let n = 0;
        for (const [, x] of sc) { if (n >= per) break; if (!out.has(x)) { out.add(x); n++; } }
        for (const id of P.needIds) { n = 0; for (const [, x] of sc) { if (n >= Math.ceil(per / 2)) break; if (x.set === id) { out.add(x); n++; } } }
      }
      return [...out];
    });
  };
  const two = (L) => {
    let best = null, bk = key + 1e-9;
    for (let a = 0; a < 5; a++) for (let c = a + 1; c < 6; c++) {
      const oa = cur[a], oc = cur[c];
      cnt[oa.set]--; cnt[oc.set]--;
      for (const x of L[a]) {
        cnt[x.set]++;
        for (const y of L[c]) {
          cnt[y.set]++;
          if (okSets()) {
            for (let f = 0; f < N; f++) T[f] = S[f] - oa.v[f] - oc.v[f] + x.v[f] + y.v[f];
            const k = keyOf(P, T, cnt, lo, hi, bk);
            if (k > bk) { bk = k; best = [[a, x], [c, y]]; }
          }
          cnt[y.set]--;
        }
        cnt[x.set]--;
      }
      cnt[oa.set]++; cnt[oc.set]++;
    }
    return best && { best, bk };
  };
  const three = (L) => {
    let best = null, bk = key + 1e-9;
    for (let a = 0; a < 4; a++) for (let c = a + 1; c < 5; c++) for (let d = c + 1; d < 6; d++) {
      const oa = cur[a], oc = cur[c], od = cur[d];
      cnt[oa.set]--; cnt[oc.set]--; cnt[od.set]--;
      for (const x of L[a]) for (const y of L[c]) for (const z of L[d]) {
        cnt[x.set]++; cnt[y.set]++; cnt[z.set]++;
        if (okSets()) {
          for (let f = 0; f < N; f++) T[f] = S[f] - oa.v[f] - oc.v[f] - od.v[f] + x.v[f] + y.v[f] + z.v[f];
          const k = keyOf(P, T, cnt, lo, hi, bk);
          if (k > bk) { bk = k; best = [[a, x], [c, y], [d, z]]; }
        }
        cnt[x.set]--; cnt[y.set]--; cnt[z.set]--;
      }
      cnt[oa.set]++; cnt[oc.set]++; cnt[od.set]++;
    }
    return best && { best, bk };
  };
  for (let guard = 0; guard < 60; guard++) {
    const m = one() || two(shortlist(SWAP2)) || three(shortlist(SWAP3));
    if (!m) break;
    for (const [slot, x] of m.best) take(slot, x);
    key = m.bk;
  }
  return { cur, key, combat: combatSpd(P, S, cnt) };
}

// Numeri "a caso" sempre uguali: stesse rune, stesso risultato.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

function searchUnit(P, used, lo, hi, tries, from = null) {
  const seen = new Set(), rnd = rng(7);
  let best = from ? improve(P, from, used, lo, hi) : null;
  for (let t = 0; t < tries; t++) {
    const w = new Float64Array(N);
    const mix = t % 5 === 0 ? 0.5 : t % 5 === 1 ? 0 : t % 5 === 2 ? 0.8 : t % 5 === 3 ? 0.25 : 1;
    for (let f = 0; f < N; f++) w[f] = (mix * P.w.min[f] + (1 - mix) * P.w.goal[f]) * (t < 5 ? 1 : Math.exp((rnd() - 0.5) * 2.4));
    const s = linearBest(P, w, used);
    if (!s) return best;
    const id = s.map((x) => x.i).join();
    if (seen.has(id)) continue;
    seen.add(id);
    const r = improve(P, s, used, lo, hi);
    if (!best || r.key > best.key) best = r;
  }
  return best;
}

// ------------------------------------------------------------- il team
// units: [{ name, setsOpt, main, mins, stop }] (3); owned: mostro dell'account o null;
// order: indici nell'ordine dei turni, o null; banned: Set di id di rune da non usare.
// pause: funzione attesa tra un passo e l'altro (lascia respirare la pagina).
export async function optimizeTeam({ units, owned, acct, order = null, leadSpd = [0, 0, 0], banned = null, pause = null }) {
  const missing = units.filter((_, i) => !owned[i]).map((u) => u.name);
  if (missing.length) return { status: "missing", missing };
  const slots = [[], [], [], [], [], []];
  const all = Object.values(acct.runes).filter((r) => r.slot >= 1 && r.slot <= 6 && !banned?.has(r.id));
  all.forEach((r, i) => { const v = runeVec(r); slots[r.slot - 1].push({ i, r, set: r.set, main: r.pri?.[0], v: Float64Array.from(FIELDS, (f) => v[f]) }); });

  const Ps = units.map((u, i) => {
    const P = problem(u, owned[i], leadSpd[i] || 0, slots);
    P.w = baseWeights(P);
    P.w.mix = P.w.min.map((x, f) => x + P.w.goal[f]);
    return P;
  });
  const used = new Uint8Array(all.length);
  const bad = Ps.findIndex((P) => P.needTotal > 6 || !linearBest(P, P.w.mix, used));
  if (bad >= 0) return { status: "norunes", name: units[bad].name, sets: units[bad].setsOpt || [], tooMany: Ps[bad].needTotal > 6 };

  const ord = order && order.length === units.length ? order : null;
  // SPD in battaglia minima di ogni mostro: chi gioca prima deve lasciargli posto.
  const floor = Ps.map((P) => {
    const m = P.mins.find(([i]) => i === 3)?.[1];
    if (!m) return 0;
    const sw = P.need[3] ? 25 : 0;
    return m - Math.ceil((P.b.spd * sw) / 100) + Math.ceil((P.b.spd * (sw + P.lead + TOWER)) / 100);
  });
  const windowOf = (i, team) => {
    let lo = 0, hi = Infinity;
    if (!ord) return [lo, hi];
    const p = ord.indexOf(i);
    ord.forEach((j, q) => {
      if (j === i) return;
      const c = team[j]?.combat;
      if (q > p) lo = Math.max(lo, (c ?? floor[j]) + (c == null && !floor[j] ? 0 : q - p));
      else if (c != null) hi = Math.min(hi, c - (p - q));
    });
    return [lo, hi];
  };
  const flag = (team, skip) => { used.fill(0); team.forEach((t, j) => { if (t && j !== skip) for (const x of t.cur) used[x.i] = 1; }); };
  const total = (team) => team.reduce((a, t, i) => {
    const [lo, hi] = windowOf(i, team), S = new Float64Array(N), cnt = new Uint8Array(32);
    for (const x of t.cur) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; }
    return a + keyOf(Ps[i], S, cnt, lo, hi);
  }, 0);
  const round = async (team, tries) => {
    for (const i of ord || team.map((_, k) => k)) {
      flag(team, i);
      const [lo, hi] = windowOf(i, team);
      team[i] = searchUnit(Ps[i], used, lo, hi, tries, team[i].cur) || team[i];
      if (pause) await pause();
    }
    return total(team);
  };

  const idx = units.map((_, i) => i);
  const perms = idx.length === 3 ? [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] : [idx];
  const found = [];
  for (const perm of perms) {
    const team = idx.map(() => null);
    for (const i of perm) {
      flag(team, i);
      const [lo, hi] = windowOf(i, team);
      team[i] = searchUnit(Ps[i], used, lo, hi, 4);
      if (pause) await pause();
      if (!team[i]) break;
    }
    if (team.some((t) => !t)) continue;
    found.push({ team, k: await round(team, 1) });
  }
  if (!found.length) return { status: "norunes", name: null, sets: [] };
  found.sort((a, c) => c.k - a.k);
  for (const f of found.slice(0, 3)) {
    for (let g = 0; g < 4; g++) { const k = await round(f.team, g ? 8 : 24); if (k <= f.k + 1e-6) break; f.k = k; }
  }
  found.sort((a, c) => c.k - a.k);
  const team = found[0].team;
  const out = team.map((t, i) => {
    const d = describeBuild(owned[i], t.cur.map((x) => x.r), acct);
    return { name: units[i].name, combat: t.combat, short: shortOf(units[i], d.stats), ...d };
  });
  return { status: "ok", units: out, orderOk: orderOk(ord, out), key: found[0].k };
}

// Minimi non raggiunti: [{ k, min, v }]
export function shortOf(unit, stats) {
  return STAT_KEYS.map((k) => ({ k, min: Number(unit.mins?.[k]) || 0, v: stats[k] })).filter((x) => x.min > 0 && x.v < x.min);
}
export function orderOk(ord, out) {
  return !ord || ord.every((i, p) => p === 0 || out[ord[p - 1]].combat > out[i].combat);
}

// Un runaggio già salvato (id delle rune) riletto sull'account di adesso.
// null se qualche runa non c'è più (venduta, o account di un'altra data).
export function readSaved({ units, owned, acct, runeIds, leadSpd = [0, 0, 0] }) {
  const out = [];
  for (let i = 0; i < units.length; i++) {
    const runes = (runeIds?.[i] || []).map((id) => acct.runes[id]).filter(Boolean);
    if (!owned[i] || runes.length !== 6) return null;
    const d = describeBuild(owned[i], runes, acct), u = owned[i];
    const swift = d.sets.includes("Swift") ? 25 : 0;
    const flat = d.stats.spd - u.spd - Math.ceil((u.spd * swift) / 100);
    out.push({ name: units[i].name, combat: u.spd + Math.ceil((u.spd * (swift + (leadSpd[i] || 0) + TOWER)) / 100) + flat, short: shortOf(units[i], d.stats), ...d });
  }
  return out;
}
export { ownedUnit };
