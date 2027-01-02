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
import { SET_ID, STAT_KEYS, STAT_LABEL_CODE, setPieces, INTANGIBLE, wildSet } from "./presetReq";
import { runeVec, unitBase, ownedUnit, describeBuild } from "./runeOptimizer";
import { headSpd } from "./teamModel";
import { ground, grindCodes } from "./grinds";
import { pickArtifacts, wearing, fxTotals, ART_MAIN_NAME, ART_MAIN, mainsWanted, bestRelics, relicFlat } from "./artifacts";
import { makeTurns, critBonus, trueMins } from "./teamTurns";

const TOWER = 15;
const FIELDS = ["fhp", "fatk", "fdef", "fspd", "php", "patk", "pdef", "pres", "cr", "cd", "acc", "old"];
const N = FIELDS.length, OLD = N - 1;
// Una runa che aveva già nel calcolo di prima vale un pelo in più: si cambia solo se ci si
// guadagna davvero, circa mezzo punto per cento di una stat (Flora, 1/1/2027).
const STAY = 0.5;

// ------------------------------------------------------------- punteggio
// S = somma delle 6 rune; cnt = pezzi per set. Stesse regole della scheda del
// mostro (sheetFast): ogni fonte di % si arrotonda per eccesso a parte.
const st = new Float64Array(8); // stesso ordine di STAT_KEYS: hp atk def spd cr cd res acc
function sheet(b, S, cnt) {
  st[0] = b.hp + Math.ceil((b.hp * (S[4] + b.rhp)) / 100) + Math.ceil((b.hp * (cnt[1] >> 1) * 15) / 100) + S[0] + b.fhp;
  st[1] = b.atk + Math.ceil((b.atk * (S[5] + b.ratk)) / 100) + Math.ceil((b.atk * (cnt[8] >> 2) * 35) / 100) + S[1] + b.fatk;
  st[2] = b.def + Math.ceil((b.def * (S[6] + b.rdef)) / 100) + Math.ceil((b.def * (cnt[2] >> 1) * 15) / 100) + S[2] + b.fdef;
  st[3] = b.spd + Math.ceil((b.spd * (cnt[3] >> 2) * 25) / 100) + S[3];
  st[4] = b.cr + S[8] + (cnt[4] >> 1) * 12;
  st[5] = b.cd + S[9] + (cnt[5] >> 2) * 40;
  st[6] = b.res + S[7] + (cnt[7] >> 1) * 20;
  st[7] = b.acc + S[10] + (cnt[6] >> 1) * 20;
}
const combatSpd = (P, S, cnt) => P.b.spd + Math.ceil((P.b.spd * ((cnt[3] >> 2) * 25 + P.lead + TOWER)) / 100) + S[3] + P.head;

// Quanto valgono le statistiche da alzare. In scala logaritmica, rispetto alla base:
// +10% di HP vale come +10% di ATK o di SPD. CRI Rate e CRI Dmg contano insieme, come
// nel danno vero, e il CRI Rate oltre 100 non conta; Resistance e Accuracy fino a 100.
// Le statistiche non scelte non contano: solo a parità si preferisce chi ha anche più
// SPD, HP e DEF (mai al prezzo di un punto vero di quelle chieste).
const HP = 0, ATK = 1, DEF = 2, SPD = 3, CR = 4, CD = 5, RES = 6, ACC = 7;
function thenValue(P, hp, def) {
  const t = P.then;
  let m = 1, add = 0;
  if (t[HP]) m *= hp;
  if (t[ATK]) m *= st[1] / P.b.atk;
  if (t[DEF]) m *= def;
  if (t[SPD]) m *= st[3] / P.b.spd;
  const cr = Math.min(100, st[4] + P.crit);
  if (t[CR] && (t[CD] || P.push[CD])) m *= 1 + (cr * st[5]) / 10000;
  else if (t[CR]) add += 0.005 * cr;
  else if (t[CD]) m *= 1 + st[5] / 100;
  if (t[RES]) add += 0.005 * Math.min(100, st[6]);
  if (t[ACC]) add += 0.005 * Math.min(100, st[7]);
  return Math.log(m) + add;
}
// Un solo logaritmo sul prodotto: è la riga più usata di tutta la ricerca.
function goalValue(P, combat) {
  const p = P.push, b = P.b, hp = st[0] / b.hp, def = st[2] / b.def, spd = combat / b.spd;
  // `then`: statistiche da alzare dopo le altre. Pesano cento volte meno: raddoppiare gli
  // HP vale al massimo un paio di punti di SPD.
  let m = 1, add = (P.then ? 0.005 : 0.05) * (hp + def + spd) + (P.then ? thenValue(P, hp, def) : 0);
  if (p[HP]) m *= hp;
  if (p[ATK]) m *= st[1] / b.atk;
  if (p[DEF]) m *= def;
  if (p[SPD]) m *= spd;
  const cr = st[4] + P.crit; // con buff e passive: oltre 100 non serve
  if (p[CR] && p[CD]) m *= 1 + (Math.min(100, cr) * (st[5] + (P.over && cr > 100 ? cr - 100 : 0))) / 10000;
  else if (p[CR]) add += 0.5 * Math.min(100, cr);
  else if (p[CD]) m *= 1 + st[5] / 100;
  if (p[RES]) add += 0.5 * Math.min(100, st[6]);
  if (p[ACC]) add += 0.5 * Math.min(100, st[7]);
  return 100 * Math.log(m) + add;
}
// Prima i minimi e l'ordine dei turni, poi l'obiettivo. `beat`: punteggio da battere;
// se con quello che manca ai minimi non ci può arrivare, si evita il resto del conto.
// Ordine fisso (Flora, 2/1/2027): minimi scritti, poi turni attaccati, poi il resto. Un punto di
// SPD che serve ai turni vale più di qualsiasi guadagno; uno che non serve non vale niente.
const MAX_GOAL = 2000, MISS = 1e6, NEAR = 24000;
// Con una runa Intangible si conta il set che completa; due sullo stesso mostro non si può.
function keyOf(P, S, cnt, lo, hi, beat = -Infinity) {
  if (!cnt[INTANGIBLE]) return plainKey(P, S, cnt, lo, hi, beat);
  if (cnt[INTANGIBLE] > 1) return -Infinity;
  const w = wildSet(cnt);
  if (!w) return plainKey(P, S, cnt, lo, hi, beat);
  cnt[w]++;
  const k = plainKey(P, S, cnt, lo, hi, beat);
  cnt[w]--;
  return k;
}
const closed = (cnt) => { const c = Uint8Array.from(cnt), w = wildSet(c); if (w) c[w]++; return c; };
function setsOk(P, cnt) {
  const g = cnt[INTANGIBLE];
  if (g > 1) return false;
  const w = g ? wildSet(cnt) : 0;
  for (const id of P.needIds) if (cnt[id] + (id === w ? 1 : 0) < P.need[id]) return false;
  return true;
}
function plainKey(P, S, cnt, lo, hi, beat) {
  sheet(P.b, S, cnt);
  const c = combatSpd(P, S, cnt);
  let pen = 0;
  for (const [i, min] of P.mins) if (st[i] < min) pen += (min - st[i]) / min;
  if (c < lo) pen += (lo - c) / 100;
  if (c > hi) pen += (c - hi) / 100;
  if (pen > 0 && MAX_GOAL - MISS * pen <= beat) return -Infinity;
  // SPD non scritta: più è lontano da chi gioca prima, peggio è (dopo i minimi, prima del resto).
  const far = c < P.near ? (P.nearW * (P.near - c)) / P.near : 0;
  return goalValue(P, c) + STAY * S[OLD] - MISS * pen - far;
}

// ------------------------------------------------------------- un mostro
function needOf(sets) {
  const need = new Uint8Array(32);
  for (const s of sets || []) need[SET_ID[s]] += setPieces(s);
  const needIds = [...need.keys()].filter((i) => need[i]);
  return { need, needIds, needTotal: needIds.reduce((a, i) => a + need[i], 0) };
}
function problem(ru, u, lead, slots) {
  const mine = slots.map((list, i) => {
    const want = ru.main?.[i + 1] ? STAT_LABEL_CODE[ru.main[i + 1]] : null;
    return want ? list.filter((x) => x.main === want) : list;
  });
  const mins = STAT_KEYS.map((k, i) => [i, Number(ru.mins?.[k]) || 0]).filter(([, m]) => m > 0);
  // Niente da alzare = HP, come per artefatti e relic: la SPD non scritta non si insegue.
  const push = STAT_KEYS.map((k) => Number(ru.mins?.[k]) > 0 && !ru.stop?.[k]);
  let then = STAT_KEYS.map((k) => !(Number(ru.mins?.[k]) > 0) && !!ru.then?.[k]);
  if (!push.some(Boolean) && then.some(Boolean)) { then.forEach((x, i) => { push[i] = x; }); then = null; } // solo ↑: sono loro le principali
  if (!push.some(Boolean)) push[HP] = true;
  return { b: unitBase(u), lead, head: headSpd(ru, u.spd), slots: mine, mins, push, near: 0, nearW: NEAR, ease: Infinity, tight: false, crit: 0, over: false, then: then?.some(Boolean) ? then : null, ...needOf(ru.setsOpt) };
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
  if (P.tight) add(min, SPD, 1 / (1.4 * b.spd));
  goal[OLD] = STAY / 100;
  const p = P.push, t = P.then, soft = new Float64Array(N);
  add(goal, SPD, 0.002 / (2.3 * b.spd)); add(goal, HP, 0.002 / typ.hp); add(goal, DEF, 0.002 / typ.def);
  if (p[HP]) add(goal, HP, 1 / typ.hp);
  if (p[ATK]) add(goal, ATK, 1 / typ.atk);
  if (p[DEF]) add(goal, DEF, 1 / typ.def);
  if (p[SPD]) add(goal, SPD, 1 / (2.3 * b.spd));
  if (p[CR]) add(goal, CR, p[CD] ? 0.0068 : 0.005);
  if (p[CD]) add(goal, CD, p[CR] ? 0.0036 : 0.0045);
  if (p[RES]) add(goal, RES, 0.005);
  if (p[ACC]) add(goal, ACC, 0.005);
  // quelle con ↑ a peso pieno, in una classifica a parte: servono a trovare le rune giuste
  if (t) { const per = { [HP]: 1 / typ.hp, [ATK]: 1 / typ.atk, [DEF]: 1 / typ.def, [SPD]: 1 / (2.3 * b.spd), [CR]: 0.005, [CD]: 0.0045, [RES]: 0.005, [ACC]: 0.005 }; t.forEach((on, i) => { if (on) add(soft, i, per[i]); }); }
  return { min, goal, soft };
}

const dot = (v, w) => { let s = 0; for (let i = 0; i < N; i++) s += v[i] * w[i]; return s; };

// Tiene le n migliori, in ordine (niente ordinamento di tutta la lista: era metà del tempo).
function keepTop(l, x, sc, n) {
  if (l.length >= n) { if (sc <= l[n - 1][0]) return; l.pop(); }
  let i = l.length;
  while (i > 0 && l[i - 1][0] < sc) i--;
  l.splice(i, 0, [sc, x]);
}

// La combinazione che vale di più con pesi fissi e i set richiesti (esatta).
function linearBest(P, w, used) {
  const ids = P.needIds;
  let states = new Map([["0,0,0", { s: 0, pick: [], c: [0, 0, 0] }]]);
  for (let slot = 0; slot < 6; slot++) {
    const top = new Map(); // set richiesto -> migliore; -1 = qualsiasi
    for (const x of P.slots[slot]) {
      if (used[x.i] || (P.only ? !P.only[x.set] && P.slots[slot].length > 1 : x.set === INTANGIBLE)) continue;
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

// Partenze con una Intangible al posto di un pezzo di un set richiesto: in ogni slot la
// migliore che ho. I posti liberi prendono rune di set da 4, che da sole non lasciano un
// altro set a un pezzo dalla fine (due set a metà = la Intangible non completa niente).
const FOURS = ["Swift", "Fatal", "Despair", "Vampire", "Violent", "Rage"].map((s) => SET_ID[s]);
function wildStarts(P, w, used) {
  const out = [], cnt = new Uint8Array(32);
  P.slots.forEach((list, slot) => {
    let best = null, top = -Infinity;
    for (const x of list) if (x.set === INTANGIBLE && !used[x.i]) { const s = dot(x.v, w); if (s > top) { top = s; best = x; } }
    if (!best) return;
    for (const g of P.needIds) {
      const need = Uint8Array.from(P.need), only = new Uint8Array(32);
      need[g]--;
      for (const id of [...FOURS, ...P.needIds]) only[id] = 1;
      const s = linearBest({ slots: P.slots.map((l, k) => (k === slot ? [best] : l)), need, needIds: P.needIds.filter((id) => need[id]), only }, w, used);
      if (!s) continue;
      cnt.fill(0);
      for (const x of s) cnt[x.set]++;
      if (setsOk(P, cnt)) out.push(s);
    }
  });
  return out;
}
const startOf = (P, w, used) => linearBest(P, w, used) || wildStarts(P, w, used)[0] || null;

// Classifiche delle rune che non cambiano durante la ricerca: per i minimi, per
// l'obiettivo e per i due insieme; generali e set per set.
function rankRunes(P) {
  return P.slots.map((list) => [P.w.min, P.w.goal, P.w.mix, ...(P.then ? [P.w.goal.map((x, f) => x + 0.4 * P.w.soft[f]), P.w.soft] : [])].map((w) => {
    const all = list.map((x) => [dot(x.v, w), x]).sort((a, c) => c[0] - a[0]).map((e) => e[1]), by = new Map();
    for (const x of all) { if (!by.has(x.set)) by.set(x.set, []); by.get(x.set).push(x); }
    return { all, by };
  }));
}

// Cambia 1, 2 o 3 rune per volta finché migliora.
const SWAP2 = 26, SWAP3 = 7;
function improve(P, start, used, lo, hi) {
  const cur = [...start], S = new Float64Array(N), T = new Float64Array(N), cnt = new Uint8Array(32);
  for (const x of cur) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; }
  let key = keyOf(P, S, cnt, lo, hi);
  const okSets = () => setsOk(P, cnt);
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
  const shortlist = (sizes) => {
    const w = new Float64Array(N);
    for (let f = 0; f < N; f++) { const d = f < 3 ? 60 : 6; T.set(S); T[f] += d; w[f] = (keyOf(P, T, cnt, lo, hi) - key) / d; }
    return P.slots.map((list, slot) => {
      // pendenza: si guarda tutta la lista una volta; le altre classifiche sono già pronte
      const free = (x) => !used[x.i] && x !== cur[slot], most = Math.max(...sizes.map((m) => Math.ceil(m / 4)));
      const any = [], of = P.needIds.map(() => []), wild = [];
      for (const x of list) {
        if (!free(x)) continue;
        const sc = dot(x.v, w), g = P.needIds.indexOf(x.set);
        keepTop(any, x, sc, most);
        if (g >= 0) keepTop(of[g], x, sc, most);
        else if (x.set === INTANGIBLE) keepTop(wild, x, sc, 1);
      }
      return sizes.map((m) => {
        const per = Math.ceil(m / 4), half = Math.ceil(per / 2), out = new Set();
        const add = (l, n, get) => { let k = 0; for (const e of l) { if (k >= n) break; const x = get(e); if (free(x) && !out.has(x)) { out.add(x); k++; } } };
        const addSet = (l, n, get) => { let k = 0; for (const e of l) { if (k >= n) break; const x = get(e); if (free(x)) { out.add(x); k++; } } };
        add(any, per, (e) => e[1]);
        for (const l of of) addSet(l, half, (e) => e[1]);
        for (const e of wild) out.add(e[1]);
        for (const rank of P.ranks[slot]) {
          add(rank.all, per, (x) => x);
          for (const id of P.needIds) addSet(rank.by.get(id) || [], half, (x) => x);
          if (m === SWAP2) addSet(rank.by.get(INTANGIBLE) || [], 1, (x) => x);
        }
        return [...out];
      });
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
    let m = one();
    if (!m) { const L = shortlist([SWAP2, SWAP3]); m = two(L.map((l) => l[0])) || three(L.map((l) => l[1])); }
    if (!m) break;
    for (const [slot, x] of m.best) take(slot, x);
    key = m.bk;
  }
  return { cur, key, combat: combatSpd(P, S, closed(cnt)) };
}

// Numeri "a caso" sempre uguali: stesse rune, stesso risultato.
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }

// Set da completare coi posti liberi: cambiando poche rune per volta un set da 4 non
// salterebbe mai fuori da solo (col set libero Swift dava 319 di SPD, senza 301).
function seedSets(P) {
  const wants = (i) => (i === SPD && P.tight) || P.push[i] || P.then?.[i] || P.mins.some(([k]) => k === i), free = 6 - P.needTotal;
  const four = [[SPD, "Swift"], [ATK, "Fatal"], [CD, "Rage"]].filter(([i]) => wants(i)).map(([, x]) => x);
  const two = [[HP, "Energy"], [DEF, "Guard"], [CR, "Blade"], [ACC, "Focus"], [RES, "Endure"]].filter(([i]) => wants(i)).map(([, x]) => x);
  const out = [];
  if (free >= 4) for (const x of four) { out.push([x]); if (free >= 6) for (const y of two) out.push([x, y]); }
  if (free >= 2) for (const x of two) { out.push([x]); if (free >= 4) for (const y of two) if (y >= x) { out.push([x, y]); if (free >= 6 && x === y) out.push([x, x, x]); } }
  return out.map((l) => {
    const need = new Uint8Array(P.need);
    for (const x of l) need[SET_ID[x]] += setPieces(x);
    const needIds = [...need.keys()].filter((i) => need[i]);
    return needIds.length <= 3 ? { slots: P.slots, need, needIds } : null;
  }).filter(Boolean);
}

function searchUnit(P, used, lo, hi, tries, from = null) {
  const seen = new Set(), rnd = rng(7);
  let best = from ? improve(P, from, used, lo, hi) : null;
  const go = (s) => {
    const id = s.map((x) => x.i).join();
    if (seen.has(id)) return;
    seen.add(id);
    const r = improve(P, s, used, lo, hi);
    if (!best || r.key > best.key) best = r;
  };
  const weigh = (mix, soft, shake) => P.w.min.map((x, f) => (mix * x + (1 - mix) * P.w.goal[f] + soft * P.w.soft[f]) * (shake ? Math.exp((rnd() - 0.5) * 2.4) : 1));
  for (let t = 0; t < tries; t++) {
    const s = linearBest(P, weigh([0.5, 0, 0.8, 0.25, 1][t % 5], P.then ? [0.02, 0.15, 0.4][t % 3] : 0, t >= 5), used);
    if (!s) break;
    go(s);
  }
  // le partenze coi set completati: si rifiniscono solo le più promettenti
  const more = [], S = new Float64Array(N), cnt = new Uint8Array(32);
  for (const seed of P.seeds) for (const mix of [0.5, 0]) {
    const s = linearBest(seed, weigh(mix, P.then ? 0.15 : 0, false), used);
    if (!s) continue;
    S.fill(0); cnt.fill(0);
    for (const x of s) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; }
    more.push({ s, k: keyOf(P, S, cnt, lo, hi) });
  }
  more.sort((a, c) => c.k - a.k);
  for (const m of more.slice(0, from ? (tries > 8 ? 2 : 0) : 1)) go(m.s);
  // e quelle con la Intangible, se ne ha
  if (P.hasWild && (!from || tries > 8)) {
    const wild = [];
    const worth = (s) => { S.fill(0); cnt.fill(0); for (const x of s) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; } return keyOf(P, S, cnt, lo, hi); };
    for (const seed of [P, ...P.seeds.filter((x) => x.needIds.some((id) => FOURS.includes(id)))]) {
      const w = weigh(0.5, P.then ? 0.15 : 0, false), plain = linearBest(seed, w, used), min = plain ? worth(plain) : -Infinity;
      for (const s of wildStarts(seed, w, used)) { const k = worth(s); if (k > min) wild.push({ s, k }); } // solo se parte meglio che senza
    }
    wild.sort((a, c) => c.k - a.k);
    for (const m of wild.slice(0, from ? 2 : 1)) go(m.s);
  }
  return best;
}

// ------------------------------------------------------------- il team
// units: [{ name, setsOpt, flex, main, mins, stop }] (3); owned: mostro dell'account o null;
// order: indici nell'ordine dei turni, o null; banned: Set di id di rune da non usare.
// teamSets: set che servono nel team su chiunque (es. Shield): si prova su ogni mostro
// che ha posto e si tiene la scelta che costa meno alle statistiche.
// prev: id delle rune del calcolo di prima: si parte anche da quelle.
// shapes: dati dello Speed Tuner dei 3 mostri, per turni e buff (lib/teamTurns.js).
// grind: true = rune coi grind al massimo sulle stats che servono.
// profiles: carta d'identità di ogni mostro, per gli artefatti e il CRI Rate coi buff; bannedArts: id di artefatti da non usare.
// pause(quota fatta): attesa tra un passo e l'altro, lascia respirare la pagina.
export async function optimizeTeam({ units, owned, acct, profiles = [], bannedArts = null, pause = null, ...rest }) {
  const missing = units.filter((_, i) => !owned[i]).map((u) => u.name);
  if (missing.length) return { status: "missing", missing };
  // Prima gli artefatti (effetti utili e main giusto per le statistiche chieste), poi le
  // rune, calcolate con quegli artefatti addosso.
  const pick = (list) => pickArtifacts({ units: list, owned, profiles, acct, banned: bannedArts, gain: (i, m, v) => mainGain(units[i], owned[i], m, v) });
  // Relic: la più alta che ha col main giusto, stessa regola degli artefatti.
  const relics = bestRelics(acct), relicOf = (i, main) => {
    const have = Object.keys(relics), want = main ? [main] : mainsWanted(units[i]).filter((m) => relics[m]), gain = (m) => mainGain(units[i], owned[i], ART_MAIN[m], relicFlat(owned[i], m, relics[m]));
    const best = (want.length ? want : have).sort((a, b) => gain(b) - gain(a))[0];
    return best ? { main: best, v: relics[best] } : null;
  };
  const run = async (arts, rel, from, to) => {
    const on = owned.map((u, i) => wearing(u, arts?.[i], rel[i]));
    const fx = (c) => (arts ? arts.map((l) => fxTotals([c], l)[0][1]) : []);
    const res = await searchRunes({ units, owned: on, acct, profiles, spdUp: fx(206), critUp: fx(207), pause: pause && ((x) => pause(from + x * (to - from))), ...rest });
    if (res.status === "ok") res.units.forEach((u, i) => { u.relic = describeRelic(rel[i], owned[i], acct); if (arts) u.arts = arts[i].map((a) => describeArt(a, owned[i], acct)); });
    return res;
  };
  const arts = acct.arts ? pick : () => null;
  const first = await run(arts(units), units.map((_, i) => relicOf(i)), 0, 0.6);
  // Manca HP, ATK o DEF a un minimo: si riprova con i main di artefatti e relic che lo colmano.
  const forced = first.status === "ok" ? units.map((u, i) => mainsFor(u, first.units[i], owned[i], relics)) : null;
  if (!forced?.some(Boolean)) return first;
  const second = await run(arts(units.map((u, i) => (forced[i] ? { ...u, art: { ...u.art, ...forced[i].art } } : u))), units.map((_, i) => relicOf(i, forced[i]?.relic || first.units[i].relic?.main)), 0.6, 1);
  return second.status === "ok" && second.key > first.key ? second : first;
}
// I main che avvicinano di più ai minimi mancanti, senza toccare quelli scelti dal giocatore.
// null se non manca niente o se quelli di adesso sono già i migliori.
const MAIN_KEY = { HP: "hp", ATK: "atk", DEF: "def" }, FULL = { HP: 1500, ATK: 100, DEF: 100 };
function mainsFor(unit, got, u, relics) {
  if (!got.short.some((s) => s.k === "hp" || s.k === "atk" || s.k === "def")) return null;
  const have = got.arts || [], now = [0, 1].map((k) => (have[k] ? ART_MAIN_NAME[have[k].m] : null)), worn = got.relic?.main || null;
  const lack = (l, r, x) => Object.entries(MAIN_KEY).reduce((sum, [m, k]) => {
    const min = Number(unit.mins?.[k]) || 0;
    if (!min) return sum;
    const less = have.reduce((t, a) => t + (a && ART_MAIN_NAME[a.m] === m ? a.v : 0), 0) + (worn === m ? relicFlat(u, m, relics[m]) : 0), more = (l === m ? FULL[m] : 0) + (r === m ? FULL[m] : 0) + (x === m ? relicFlat(u, m, relics[m]) : 0);
    return sum + Math.max(0, min - (got.stats[k] - less + more)) / min;
  }, 0);
  let best = { l: now[0], r: now[1], relic: worn, x: lack(now[0], now[1], worn) - 1e-6 };
  const opts = (fixed) => (!got.arts ? [null] : fixed ? [fixed] : Object.keys(FULL)), rel = Object.keys(relics);
  for (const l of opts(unit.art?.left)) for (const r of opts(unit.art?.right)) for (const relic of rel.length ? rel : [null]) { const x = lack(l, r, relic); if (x < best.x) best = { l, r, relic, x }; }
  return best.l === now[0] && best.r === now[1] && best.relic === worn ? null : { art: { left: best.l, right: best.r }, relic: best.relic };
}

async function searchRunes({ units, owned, acct, order = null, leadSpd = [0, 0, 0], banned = null, teamSets = [], pause = null, profiles = [], shapes = [], spdUp = [], critUp = [], grind = false, prev = null }) {
  const ord = order && order.length === units.length ? order : null;
  const turns = makeTurns({ units, shapes, ord, profiles, effs: spdUp, bases: owned.map((u) => u.spd) });
  const all = Object.values(acct.runes).filter((r) => r.slot >= 1 && r.slot <= 6 && !banned?.has(r.id));
  // Coi grind ogni mostro vede le rune a modo suo: si grinda solo quello che gli serve.
  const packs = new Map();
  const slotsOf = (u, had) => {
    const codes = grind ? grindCodes(u, !!ord) : new Set(), id = `${[...codes].join()}|${[...had].join()}`;
    if (!packs.has(id)) {
      const slots = [[], [], [], [], [], []];
      all.forEach((x, i) => { const r = ground(x, codes), v = runeVec(r); slots[r.slot - 1].push({ i, r, set: r.set, main: r.pri?.[0], v: Float64Array.from(FIELDS, (f) => (f === "old" ? Number(had.has(x.id)) : v[f])) }); });
      packs.set(id, slots);
    }
    return packs.get(id);
  };

  const Ps = units.map((u, i) => {
    const crit = critBonus(i, { profiles, ord, eff: critUp[i] || 0 });
    const P = problem({ ...u, mins: trueMins(u, crit) }, owned[i], leadSpd[i] || 0, slotsOf(u, new Set(prev?.[i] || [])));
    P.tight = !!ord && !(Number(u.mins?.spd) > 0);
    P.crit = crit.pct;
    P.over = !!profiles[i]?.critOver;
    P.w = baseWeights(P);
    P.hasWild = P.slots.some((l) => l.some((x) => x.set === INTANGIBLE));
    P.w.mix = P.w.min.map((x, f) => x + P.w.goal[f]);
    P.ranks = rankRunes(P);
    return P;
  });
  const used = new Uint8Array(all.length);
  // I set "o altro" non sono un vincolo: se mancano le rune si passa oltre.
  const bad = Ps.findIndex((P, i) => !units[i].flex && (P.needTotal > 6 || !startOf(P, P.w.mix, used)));
  if (bad >= 0) return { status: "norunes", name: units[bad].name, sets: units[bad].setsOpt || [], tooMany: Ps[bad].needTotal > 6 };

  const first = spreadSets(units, units.map((u) => u.setsOpt || []), teamSets);
  if (!first.length && !units.some((u) => u.flex && u.setsOpt?.length)) return { status: "nospace", sets: teamSets };
  const full = ord ? 66 : 48;
  let done = 0, steps = first.length > 1 ? first.length * 12 + 2 * full : full;
  const breathe = pause && (() => pause(Math.min(0.97, ++done / steps)));

  // SPD in battaglia minima di ogni mostro: chi gioca prima deve lasciargli posto.
  const floorOf = () => Ps.map((P) => {
    const m = P.mins.find(([i]) => i === 3)?.[1];
    if (!m) return 0;
    const sw = P.need[3] ? 25 : 0;
    return m - Math.ceil((P.b.spd * sw) / 100) + Math.ceil((P.b.spd * (sw + P.lead + TOWER)) / 100) + P.head;
  });
  let floor = floorOf();
  // whole: confronto fra team interi. Il secondo pesa di più: se rallenta lui, al terzo basta
  // meno SPD, e senza questo i due conti si pareggerebbero.
  const windowOf = (i, team, whole = false) => {
    if (!ord) return [0, Infinity];
    const p = ord.indexOf(i), w = turns.window(i, team.map((t) => t?.combat ?? null), Ps[i].tight);
    Ps[i].near = Ps[i].tight ? Math.min(w.near, Ps[i].ease) : 0;
    Ps[i].nearW = whole && p === 1 && ord.length > 2 ? 1.5 * NEAR : NEAR;
    let { lo } = w;
    // chi non è ancora stato scelto chiede almeno il suo minimo
    ord.forEach((j, q) => { if (q > p && !team[j] && floor[j]) lo = Math.max(lo, floor[j] + q - p); });
    return [lo, Ps[i].tight ? Math.max(lo, w.far) : w.hi];
  };
  const flag = (team, skip) => { used.fill(0); team.forEach((t, j) => { if (t && j !== skip) for (const x of t.cur) used[x.i] = 1; }); };
  const total = (team) => team.reduce((a, t, i) => {
    const [lo, hi] = windowOf(i, team, true), S = new Float64Array(N), cnt = new Uint8Array(32);
    for (const x of t.cur) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; }
    return a + keyOf(Ps[i], S, cnt, lo, hi);
  }, 0);
  // Manca qualcosa? Anche un solo punto sotto un minimo, o i turni fuori ordine.
  const fails = (team) => team.some((t, i) => {
    const [lo, hi] = windowOf(i, team), S = new Float64Array(N), cnt = new Uint8Array(32);
    for (const x of t.cur) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; }
    sheet(Ps[i].b, S, closed(cnt));
    return t.combat < lo || t.combat > hi || Ps[i].mins.some(([k, min]) => st[k] < min);
  });
  const round = async (team, tries) => {
    for (const i of ord || team.map((_, k) => k)) {
      flag(team, i);
      const [lo, hi] = windowOf(i, team);
      team[i] = searchUnit(Ps[i], used, lo, hi, tries, team[i].cur) || team[i];
      if (breathe) await breathe();
    }
    return total(team);
  };

  const idx = units.map((_, i) => i);
  const perms = idx.length === 3 ? [[0, 1, 2], [0, 2, 1], [1, 0, 2], [1, 2, 0], [2, 0, 1], [2, 1, 0]] : [idx];
  // Chi gioca prima fa da tetto alla SPD di chi viene dopo: se lo frena, si prova a farlo
  // correre di più (o a rallentare chi segue) e si tiene solo se il team ci guadagna.
  const lift = async (f) => {
    if (!ord) return;
    for (let p = 0; p < ord.length - 1; p++) {
      for (const d of [6, 20, -10]) {
        const a = ord[p], n = ord[p + 1];
        if (d > 0 && (f.team[n].combat < f.team[a].combat - 4 || !Ps[n].push[SPD])) continue;
        if (d < 0 && f.team[n].combat < f.team[a].combat - 4) continue;
        const team = [...f.team];
        if (d > 0) {
          flag(team, a);
          const hi = p ? team[ord[p - 1]].combat - 1 : Infinity, lo = Math.min(hi, team[a].combat + d);
          team[a] = searchUnit(Ps[a], used, lo, hi, 2, team[a].cur) || team[a];
        } else {
          flag(team, n);
          const lo = p + 2 < ord.length ? team[ord[p + 2]].combat + 1 : 0;
          team[n] = searchUnit(Ps[n], used, lo, Math.max(lo, team[n].combat + d), 2, team[n].cur) || team[n];
        }
        // prima ne approfittano gli altri, poi si rifinisce tutto: al contrario il primo
        // tornerebbe subito al suo passo.
        for (const j of d > 0 ? ord.slice(p + 1) : [a]) {
          flag(team, j);
          const [lo, hi] = windowOf(j, team);
          team[j] = searchUnit(Ps[j], used, lo, hi, 3, team[j].cur) || team[j];
        }
        if (breathe) await breathe();
        let k = await round(team, 1);
        for (let g = 0; g < 2 && k > f.k - 8; g++) { const k2 = await round(team, 3); if (k2 <= k + 1e-6) break; k = k2; }
        if (k > f.k + 1e-6) { f.team = team; f.k = k; }
      }
    }
  };
  // `quick`: un assaggio, per scegliere a chi dare il set di squadra.
  const solve = async (plan, quick) => {
    Ps.forEach((P, i) => Object.assign(P, needOf(plan[i])));
    if (Ps.some((P) => P.needTotal > 6)) return null;
    for (const P of Ps) P.seeds = seedSets(P);
    floor = floorOf();
    used.fill(0);
    if (Ps.some((P) => !startOf(P, P.w.mix, used))) return null;
    const found = [];
    for (const perm of quick && perms.length > 1 ? [perms[0], perms[5]] : perms) {
      const team = idx.map(() => null);
      for (const i of perm) {
        flag(team, i);
        const [lo, hi] = windowOf(i, team);
        team[i] = searchUnit(Ps[i], used, lo, hi, quick ? 2 : 4);
        if (breathe) await breathe();
        if (!team[i]) break;
      }
      if (team.some((t) => !t)) continue;
      found.push({ team, k: await round(team, 1) });
    }
    // Le rune di prima, se sono ancora tutte libere e i set tornano.
    const had = prev && Ps.map((P, i) => [1, 2, 3, 4, 5, 6].map((s) => P.slots[s - 1].find((x) => x.r.id === prev[i]?.find((id) => acct.runes[id]?.slot === s))));
    if (had && had.every((l, i) => l.every(Boolean) && setsOk(Ps[i], l.reduce((c, x) => { c[x.set]++; return c; }, new Uint8Array(32)))) && new Set(had.flat().map((x) => x.i)).size === 6 * units.length) {
      const team = had.map((l, i) => { const S = new Float64Array(N), cnt = new Uint8Array(32); for (const x of l) { for (let f = 0; f < N; f++) S[f] += x.v[f]; cnt[x.set]++; } return { cur: l, key: 0, combat: combatSpd(Ps[i], S, closed(cnt)) }; });
      found.push({ team, k: await round(team, 1) });
    }
    found.sort((a, c) => c.k - a.k);
    if (!quick) {
      for (const f of found.slice(0, 2)) {
        for (let g = 0; g < 4; g++) { const k = await round(f.team, g ? 6 : 16); if (k <= f.k + 1e-6) break; f.k = k; }
      }
      found.sort((a, c) => c.k - a.k);
      if (found[0]) await lift(found[0]);
    }
    return found[0] ? Object.assign(found[0], { plan }) : null;
  };
  // Chi non arriva ad attaccarsi del tutto può cedere UN punto di SPD, alla pari nei turni, se
  // in cambio guadagna davvero (Charon: 322 di SPD = 25.500 HP, 321 = 33.600). Mai di più.
  const WORTH = 8;
  const relax = async (f) => {
    if (!ord) return f.team;
    Ps.forEach((P, i) => Object.assign(P, needOf(f.plan[i])));
    for (const P of Ps) P.seeds = seedSets(P);
    floor = floorOf();
    let team = [...f.team];
    for (let p = 1; p < ord.length; p++) {
      const i = ord[p], now = team[i].combat;
      windowOf(i, team);
      if (!Ps[i].tight || now >= Ps[i].near) continue;
      Ps[i].ease = now - 1;
      const k = total(team), next = [...team];
      for (const j of ord.slice(p)) {
        flag(next, j);
        const [lo, hi] = windowOf(j, next);
        next[j] = searchUnit(Ps[j], used, lo, hi, 12, next[j].cur) || next[j];
        if (breathe) await breathe();
      }
      if (total(next) > k + WORTH) team = next; else Ps[i].ease = now;
    }
    return team;
  };
  // Il team con questi set per ogni mostro, più quelli di squadra dati a chi conviene.
  const attempt = async (wish) => {
    let list = spreadSets(units, wish, teamSets);
    if (list.length > 1) {
      const tasted = [];
      for (const plan of list) { const f = await solve(plan, true); if (f) tasted.push({ plan, k: f.k - (plan.moved || 0) }); }
      tasted.sort((a, c) => c.k - a.k);
      list = tasted.filter((x, i) => i === 0 || (i === 1 && x.k > tasted[0].k - 25)).map((x) => x.plan);
    }
    let top = null;
    for (const plan of list) { const f = await solve(plan, false); if (f && (!top || f.k - (plan.moved || 0) > top.v)) { top = f; top.v = f.k - (plan.moved || 0); } }
    return top;
  };
  // Prima con tutti i set chiesti. Se qualche minimo (o l'ordine dei turni) non torna, chi
  // ha "o altro" lascia un set per volta, dal meno importante, finché il team ci arriva.
  let wish = units.map((u) => [...(u.setsOpt || [])].sort((a, c) => setPieces(c) - setPieces(a)));
  let best = await attempt(wish);
  while (!best || fails(best.team)) {
    const loose = idx.filter((i) => units[i].flex && wish[i].length);
    if (!loose.length) break;
    steps += loose.length * 12 + full;
    let next = null;
    for (const i of loose) {
      const w = wish.map((l, j) => (j === i ? l.slice(0, -1) : l));
      let k = -Infinity;
      for (const plan of spreadSets(units, w, teamSets)) { const f = await solve(plan, true); if (f && f.k > k) k = f.k; }
      if (!next || k > next.k) next = { w, k };
    }
    wish = next.w;
    const f = await attempt(wish);
    if (f && (!best || f.v > best.v)) best = f;
  }
  if (!best) return { status: "norunes", name: null, sets: teamSets };
  const out = (await relax(best)).map((t, i) => {
    const d = describeBuild(owned[i], t.cur.map((x) => x.r), acct);
    return { name: units[i].name, combat: t.combat, ...needed(units[i], i, d.stats, critBonus(i, { profiles, ord, eff: critUp[i] || 0 })), ...d };
  });
  return { status: "ok", units: out, turns: turns?.report(out.map((u) => u.combat)) || null, key: best.k };
}

// Quanto aiuta il main di un artefatto: tanto se la statistica è scritta, poco se ha la
// freccia, quasi niente se è ignorata (se sono ignorate tutte, HP). 10 = un effetto voluto con valore alto.
function mainGain(unit, u, main, v) {
  const k = { HP: "hp", ATK: "atk", DEF: "def" }[ART_MAIN_NAME[main]], min = Number(unit.mins?.[k]) || 0;
  const typ = Math.max(min, { hp: u.con * 15 * 2.6, atk: u.atk * 2.6, def: u.def * 2.4 }[k] || 1);
  const any = !["hp", "atk", "def"].some((x) => unit.mins?.[x] || unit.then?.[x]);
  return ((100 * (v || 0)) / typ) * (min ? 1 : unit.then?.[k] ? 0.4 : any && k === "hp" ? 0.4 : 0.02);
}

// Set di squadra (es. Shield su chiunque): tutti i modi di darli, insieme ai set di ognuno.
//  - se lo porta già un mostro coi set obbligatori, basta quello;
//  - se è scritto su un mostro con "o altro", è la scelta preferita, ma può passare a un
//    altro se lì rende di più (più di MOVE punti: circa il 3% di una statistica);
//  - lo può ricevere chi ha "o altro" o il set libero. Chi ha i set obbligatori no, a
//    meno che non resti nessun altro e abbia ancora rune libere (Flora, 1/1/2027).
const MOVE = 3;
function spreadSets(units, wish, teamSets) {
  const out = new Map(), pieces = (l) => l.reduce((a, s) => a + setPieces(s), 0);
  const open = (i) => units[i].flex || !(units[i].setsOpt || []).length;
  const add = (base, left, can, moved) => {
    const rec = (k, plan) => {
      if (k === left.length) {
        const id = plan.map((l) => [...l].sort().join("+")).join("|");
        if (!(out.get(id)?.moved <= moved)) out.set(id, Object.assign(plan.map((l) => [...l]), { moved }));
        return;
      }
      plan.forEach((l, i) => {
        if (!can(i, left[k]) || pieces(l) + setPieces(left[k]) > 6) return;
        l.push(left[k]); rec(k + 1, plan); l.pop();
      });
    };
    rec(0, base.map((l) => [...l]));
  };
  const count = (l, s) => l.filter((x) => x === s).length;
  const mine = wish.map((l) => [...l]), left = [], soft = [];
  for (const s of teamSets || []) {
    let i = mine.findIndex((l, j) => l.includes(s) && !open(j));
    if (i < 0) { i = mine.findIndex((l) => l.includes(s)); if (i >= 0) soft.push({ s, i }); }
    if (i >= 0) mine[i].splice(mine[i].indexOf(s), 1); else left.push(s);
  }
  add(wish, left, open, 0);
  for (const { s, i } of soft) {
    const base = wish.map((l, j) => (j === i ? l.filter((x, n) => n !== l.indexOf(s)) : l));
    add(base, [...left, s], (j, x) => open(j) && !(j === i && x === s && count(base[i], s) < count(wish[i], s)), MOVE);
  }
  if (!out.size) add(wish, left, () => true, 0);
  return [...out.values()];
}
// Il mostro ha i set che gli erano stati chiesti?
export function hasSets(want, have) {
  const l = [...(have || [])];
  return (want || []).every((s) => { const i = l.indexOf(s); if (i >= 0) l.splice(i, 1); return i >= 0; });
}
// Chi porta ogni set di squadra: [{ set, i }], i = -1 se non ce l'ha nessuno.
export function whoHas(teamSets, out) {
  const have = out.map((u) => [...u.sets]);
  return (teamSets || []).map((set) => {
    const i = have.findIndex((l) => l.includes(set));
    if (i >= 0) have[i].splice(have[i].indexOf(set), 1);
    return { set, i };
  });
}

// Un artefatto con dove sta adesso (addosso a chi, o in una difesa siege in gioco).
// Con due copie uguali non si sa quale usa in gioco: "già addosso" solo se ce l'hanno tutte.
const describeRelic = (r, u, acct) => r && { ...r, already: [u, ...acct.units.filter((x) => x.mid === u.mid && x.cls === u.cls && x.lvl === u.lvl)].every((x) => { const p = x.relics?.[0]?.pri_effect; return !!p && ART_MAIN_NAME[p[0]] === r.main && p[1] === r.v; }) };
const describeArt = (a, u, acct) => a && { ...a, onMid: a.on ? acct.units.find((x) => x.id === a.on)?.mid ?? null : null, already: a.on === u.id, siege: !!acct.siegeArt?.[a.id] };
// I minimi veri di un mostro (CRI Rate coi buff) e quali non ha raggiunto.
function needed(unit, i, stats, bonus) {
  const mins = trueMins(unit, bonus);
  return { mins, short: shortOf({ mins }, stats) };
}
// Minimi non raggiunti: [{ k, min, v }]
export function shortOf(unit, stats) {
  return STAT_KEYS.map((k) => ({ k, min: Number(unit.mins?.[k]) || 0, v: stats[k] })).filter((x) => x.min > 0 && x.v < x.min);
}
// Come giocano con queste rune: { ok, cuts }, vedi lib/teamTurns.js. null senza ordine.
export function turnsOf({ units, owned, view, order, shapes, profiles }) {
  return makeTurns({ units, shapes, ord: order, profiles, effs: view.map((u) => (u.arts ? fxTotals([206], u.arts)[0][1] : 0)), bases: owned.map((u) => u.spd) })?.report(view.map((u) => u.combat)) || null;
}

// Un runaggio già salvato (id delle rune) riletto sull'account di adesso.
// null se qualche runa non c'è più (venduta, o account di un'altra data).
export function readSaved({ units, owned, acct, runeIds, artIds = null, relics = null, leadSpd = [0, 0, 0], grind = false, order = null, profiles = [] }) {
  const out = [];
  for (let i = 0; i < units.length; i++) {
    const codes = grind ? grindCodes(units[i], !!order) : null;
    const runes = (runeIds?.[i] || []).map((id) => acct.runes[id]).filter(Boolean).map((r) => (codes ? ground(r, codes) : r));
    if (!owned[i] || runes.length !== 6) return null;
    const ids = acct.arts && artIds?.[i], arts = ids ? ids.map((id) => (id ? acct.arts[id] : null)) : null;
    if (arts && ids.some((id, k) => id && !arts[k])) return null;
    const u = wearing(owned[i], arts, relics?.[i]), d = describeBuild(u, runes, acct);
    const swift = d.sets.includes("Swift") ? 25 : 0;
    const flat = d.stats.spd - u.spd - Math.ceil((u.spd * swift) / 100);
    out.push({ name: units[i].name, combat: u.spd + Math.ceil((u.spd * (swift + (leadSpd[i] || 0) + TOWER)) / 100) + flat + headSpd(units[i], u.spd), ...needed(units[i], i, d.stats, critBonus(i, { profiles, ord: order, eff: arts ? fxTotals([207], arts)[0][1] : 0 })), ...d, relic: relics?.[i] ? describeRelic(relics[i], owned[i], acct) : null, arts: arts && arts.map((a) => describeArt(a, u, acct)) });
  }
  return out;
}
export { ownedUnit };
