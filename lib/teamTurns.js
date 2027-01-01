// I turni di "I miei team" (Flora, 1/1/2027): stessa simulazione dello Speed Tuner, con
// speed buff, barre, SPD UP degli artefatti e buff in testa (Chilling, Elsharion, Miles).
// "Attaccati" = dopo il primo giocano subito gli altri: un nemico più lento del nostro
// primo non si infila in mezzo. Da qui la SPD che serve a chi non ce l'ha scritta.
// SPD sempre "in battaglia": con torre, leader e buff di partenza.
import { simulate } from "./speedTunerCalc";
import { unitFromShape } from "./speedTunerUnit";
import { headSpd, buffsOf } from "./teamModel";

// EVEN: un nemico veloce quanto il nostro primo (a meno di tanto) è alla pari, non si conta.
export const EVEN = 1.5;
const FOE = "foe", TICKS = 20, LOW = 60, HIGH = 520;

// shapes: dati dello Speed Tuner dei 3 mostri (null = mostro senza effetti sui turni);
// ord: indici nell'ordine dei turni; profiles: carte (buff dati); effs: SPD UP Effect totale.
export function makeTurns({ units, shapes = [], ord, profiles = [], effs = [], bases }) {
  if (!ord) return null;
  const fixed = units.map((u, i) => {
    // Barra a un alleato: va a chi deve giocare dopo, se la skill non decide da sola a chi.
    const s = shapes[i] || { n: u.name }, next = ord[ord.indexOf(i) + 1], n = buffsOf(u);
    const x = unitFromShape(s, { name: u.name, oneTarget: next != null && !s.or ? `g${next}` : null });
    const more = (k) => { const sk = x.support?.sk?.[k]; return sk ? profiles[i]?.skills?.[sk - 1]?.buffs || 0 : 0; };
    return { ...x, support: x.support && { ...x.support, moreBuff: more("buff"), moreAll: more("all") }, name: u.name, key: `g${i}`, team: "green", order: i, base: bases[i], eff: effs[i] || 0, chillBuffs: n, allyBuffs: n, head: headSpd(u, bases[i]) };
  });
  const memo = new Map();
  // Primo turno di ognuno con queste SPD (null = non ancora scelto); foe = nemico senza skill.
  const firsts = (spd, foe) => {
    const id = `${spd.join()}|${foe}`;
    if (memo.has(id)) return memo.get(id);
    const list = fixed.flatMap((u, i) => (spd[i] == null ? [] : [{ ...u, total: spd[i] - u.head }]));
    if (foe) list.push({ key: FOE, name: "", team: "red", order: 9, total: foe, base: 100, eff: 0 });
    const rows = simulate(list, null, TICKS), at = (k) => { const i = (rows.get(k) || []).findIndex((c) => c.acted); return i < 0 ? Infinity : i; };
    const out = { g: fixed.map((u) => at(u.key)), foe: at(FOE) };
    if (memo.size > 4000) memo.clear();
    memo.set(id, out);
    return out;
  };
  // Il valore più basso per cui `ok` diventa vera (ok: falsa poi vera al salire della SPD).
  const lowest = (ok) => { let a = LOW, b = HIGH; if (!ok(b)) return Infinity; while (b - a > 0.5) { const m = (a + b) / 2; if (ok(m)) b = m; else a = m; } return b; };
  // La prima fascia di SPD in cui `ok` è vera, [da, a]. Non sempre "più veloce" è meglio: con
  // Racuni che riempie la barra, chi ce l'ha già piena di suo non gioca subito.
  const band = (ok, top) => {
    const edge = (a, b, yes) => { while (b - a > 0.5) { const m = (a + b) / 2; if (ok(m) === yes) b = m; else a = m; } return yes ? b : a; };
    let from = null, last = LOW;
    for (let v = LOW; ; v = Math.min(top, v + 8)) {
      if (from == null) { if (ok(v)) from = v === LOW ? LOW : edge(last, v, true); } else if (!ok(v)) return [from, edge(last, v, false)];
      if (v >= top) break;
      last = v;
    }
    return from == null ? null : [from, top];
  };
  // Il nemico più veloce (fino a `max`) che ancora non si infila prima di j.
  const safe = (spd, j, max) => { const late = (v) => { const r = firsts(spd, v); return r.foe < r.g[j]; }; if (!late(max)) return max; let a = LOW, b = max; while (b - a > 0.5) { const m = (a + b) / 2; if (late(m)) b = m; else a = m; } return a; };
  const put = (spd, i, v) => { const l = [...spd]; l[i] = v; return l; };
  const pos = (i) => ord.indexOf(i);
  return {
    // { lo, hi, near, far } per il mostro i, date le SPD degli altri: fra lo e hi l'ordine
    // torna, fra near e far gioca attaccato (senza un modo per riuscirci: near = il massimo).
    // free = SPD non scritta dal giocatore: si può anche restare nella fascia più bassa.
    window(i, spd, free = false) {
      const p = pos(i), prev = p > 0 ? ord[p - 1] : null, next = ord[p + 1];
      const before = (v) => { const f = firsts(put(spd, i, v)).g; return f[i] < f[next]; }, known = next != null && spd[next] != null;
      const gap = known && free ? band(before, HIGH) : null, lo = gap ? gap[0] : known ? lowest(before) : 0;
      if (prev == null || spd[prev] == null) return { lo: Number.isFinite(lo) ? lo : 0, hi: Infinity, near: 0, far: Infinity };
      const over = lowest((v) => { const f = firsts(put(spd, i, v)).g; return f[i] <= f[prev]; });
      const hi = Number.isFinite(over) ? over - 0.6 : Infinity, top = spd[ord[0]];
      // Chi viene dopo non conta: conta solo che nessuno si infili prima di lui. Chi riesce a
      // infilarsi già prima di un compagno che gioca prima è perso comunque: inseguirlo con
      // altra SPD non serve (Flora, 1/1/2027: 9 SPD in più su Bethony costavano 526 di ATK).
      const alone = spd.map((v, j) => (pos(j) >= p ? null : v));
      const foe = ord.slice(1, p).reduce((m, j) => (spd[j] == null ? m : Math.min(m, safe(alone, j, m))), top == null ? 0 : top - EVEN);
      const fit = top == null ? [0, hi] : band((v) => { const f = firsts(put(alone, i, v), foe); return f.g[i] < f.foe; }, Math.min(hi, HIGH)) || [Math.min(hi, HIGH), hi];
      return { lo: Number.isFinite(lo) ? lo : 0, hi, near: fit[0] <= LOW ? 0 : fit[0], far: Math.min(fit[1] >= Math.min(hi, HIGH) - 0.5 ? hi : fit[1], gap && gap[1] < HIGH ? gap[1] : Infinity) };
    },
    // Com'è venuta: ordine giusto? e chi può infilarsi: { i, from } = nemici da `from` SPD in su.
    report(spd) {
      const f = firsts(spd).g, top = spd[ord[0]], cuts = [];
      const ok = ord.every((i, p) => p === 0 || f[ord[p - 1]] < f[i]);
      for (const i of ord.slice(1)) {
        const late = (v) => { const r = firsts(spd, v); return r.foe < r.g[i]; };
        if (late(top)) { let a = LOW, b = top; while (b - a > 0.5) { const m = (a + b) / 2; if (late(m)) b = m; else a = m; } cuts.push({ i, from: Math.ceil(b) }); }
      }
      return { ok, cuts };
    },
  };
}

// I minimi veri: col CRI Rate che arriva da buff e passive, sulla scheda basta quello che
// manca a 100. Se il giocatore ne scrive di più, il resto delle rune va sulle altre stats.
export function trueMins(unit, bonus) {
  const cr = Number(unit.mins?.critRate) || 0, top = Math.max(0, 100 - (bonus?.pct || 0));
  return cr > top ? { ...unit.mins, critRate: top } : unit.mins || {};
}
// CRI Rate in più quando attacca, letto da skill e passive di tutto il team: buff dato da chi
// gioca prima di lui o da sé (+30%, di più con CRIT Rate UP Effect) e bonus suoi. Sulla scheda
// ne basta 100 meno questo (Flora, 1/1/2027: "70 è il cap, coi buff deve raggiungere 100").
const CRIT_BUFF = 30;
export function critBonus(i, { profiles, ord, eff = 0 }) {
  const me = profiles[i];
  if (!me) return { pct: 0, buff: 0, own: 0, from: null };
  const gives = (j) => j !== i && profiles[j]?.give.includes("C") && (!ord || ord.indexOf(j) < ord.indexOf(i));
  const from = profiles.findIndex((_, j) => gives(j)), self = me.give.includes("C") || me.self.includes("C");
  const buff = from >= 0 || self ? Math.floor((CRIT_BUFF * (100 + eff)) / 100) : 0;
  return { pct: Math.min(85, buff + me.crit), buff, own: me.crit, from: from >= 0 ? from : self ? i : null };
}

// Tutti i buff che il team dà a un mostro, da far vedere su tutti e tre (Flora, 1/1/2027: "se
// Chilling aumenta il critico si deve vedere su tutti e tre, lui come altre cose"), coi suoi
// artefatti "UP Effect". late: chi lo dà gioca dopo di lui, quindi al primo turno non ce l'ha.
// fx(codici): somma di quegli effetti sui suoi artefatti. own: CRI Rate in più delle sue skill.
const TEAM_BUFFS = [["C", CRIT_BUFF, [207]], ["S", 30, [206]], ["A", 50, [204, 226]], ["D", 70, [205, 226]]];
export function buffsOn(i, { profiles, ord, fx = () => 0 }) {
  const me = profiles[i], out = {};
  for (const [b, pct, codes] of TEAM_BUFFS) {
    const from = profiles.map((p, j) => (p?.give.includes(b) || (j === i && p?.self.includes(b)) ? j : -1)).filter((j) => j >= 0);
    if (from.length) out[b] = { pct: Math.floor((pct * (100 + fx(codes))) / 100), from, late: !!ord && from.every((j) => ord.indexOf(j) > ord.indexOf(i)) };
  }
  return { ...out, own: me?.crit || 0 };
}
