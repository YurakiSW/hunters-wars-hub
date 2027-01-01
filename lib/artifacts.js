// Artefatti in "I miei team" (Flora, 1/1/2027): se il giocatore non scrive niente gli
// effetti li decide il tool dalle skill del mostro, dai buff del team e dalle stats chieste;
// se ne scrive, comandano quelli (il primo conta di più). Poi si scelgono i due migliori fra
// tutti quelli dell'account, giusti per elemento e tipo e mai lo stesso su due mostri.
// acct.arts[id] = { id, t: 1 attributo | 2 tipo, k: elemento o tipo, m, v: main, s: [[codice, valore]], up, on }
import ARTS from "../data/monsterArts";
import { readProfile } from "./artProfile";
import { ARTIFACT_EFFECT_BY_ID } from "./artifactEffects";

export const ART_MAIN = { HP: 100, ATK: 101, DEF: 102 };
export const ART_MAIN_NAME = { 100: "HP", 101: "ATK", 102: "DEF" };
export const SIDES = [{ t: 1, key: "left", label: "Attributo" }, { t: 2, key: "right", label: "Tipo" }];
export const MAX_FX = 6;
const ANY = 98; // artefatti "jolly", vanno su tutti

export const FX_GROUPS = [
  { label: "Buff più forti", ids: [206, 226, 204, 205, 207] },
  { label: "Danno", ids: [218, 219, 220, 221, 222, 223, 224, 400, 401, 410, 402, 403, 411, 225, 208, 209, 210, 211, 212] },
  { label: "Danno contro un elemento", ids: [300, 301, 302, 303, 304] },
  { label: "Meno danno subito", ids: [305, 306, 307, 308, 309, 214, 213] },
  { label: "Cure e Accuracy", ids: [404, 405, 406, 215, 407, 408, 409] },
  { label: "Altro", ids: [202, 200, 201, 203, 216, 217] },
];
const ALL_FX = new Set(FX_GROUPS.flatMap((g) => g.ids));
export const isFx = (c) => ALL_FX.has(Number(c));
// "SPD UP Effect +" -> "SPD UP Effect"; col valore "SPD UP Effect +26%".
export const fxName = (c) => (ARTIFACT_EFFECT_BY_ID[c] || `Effetto ${c}`).replace(/ [+-]$/, "");
export const fxText = (c, v) => { const n = ARTIFACT_EFFECT_BY_ID[c] || `Effetto ${c}`, x = String(v).replace(".", ","); return / [+-]$/.test(n) ? `${n}${x}%` : `${n} ${x}%`; };
export const fxShort = (c) => fxName(c).replace(/^\[Skill ([\d/]+)\] (.+)$/, "$2 S$1").replace(" Effect", "");
export const fxCode = (text) => { const n = String(text || "").replace(/\s*[+-]?\s*[\d.,]*%?$/, "").trim().toLowerCase(); return Number(Object.keys(ARTIFACT_EFFECT_BY_ID).find((c) => fxName(c).toLowerCase() === n)) || null; };
// Su quali artefatti può uscire: 3xx solo attributo, 4xx solo tipo, gli altri su tutti e due.
export const fxSide = (c) => (c >= 400 ? 2 : c >= 300 ? 1 : 0);

// Carta d'identità del mostro (lib/artProfile.js): quella della sincronizzazione se c'è,
// se no quella di base. Ultima spiaggia per il tipo: l'artefatto che ha già addosso.
let base = null;
export function profileOf(mid, synced, unit, acct) {
  if (!base) { base = new Map(); for (const [p, l] of Object.entries(ARTS)) for (const id of l.split(",")) base.set(Number(id), p); }
  const p = readProfile(synced || base.get(mid));
  if (!p.style) p.style = (unit?.arts || []).map((id) => acct?.arts?.[id]).find((a) => a?.t === 2 && a.k !== ANY)?.k || null;
  return p;
}
export const sameAsBase = (mid, text) => { profileOf(mid); return base.get(mid) === text; };

// Gli effetti che servono a un mostro, a logica: [[codice, peso]], dal più utile.
// unit: cosa vuole il giocatore; i: posto nel team; profiles: carte dei 3 mostri.
export function autoFx(unit, i, profiles) {
  const p = profiles[i], w = new Map(), put = (c, v) => { if (v > 0.05) w.set(c, Math.max(w.get(c) || 0, v)); };
  if (!p) return [];
  const min = (k) => Number(unit.mins?.[k]) > 0, want = (k) => min(k) || !!unit.then?.[k], none = !Object.keys(unit.mins || {}).length && !Object.keys(unit.then || {}).length;
  const sets = unit.setsOpt || [], buff = (b) => p.self.includes(b) || profiles.some((x) => x?.give.includes(b));
  const top = Math.max(0, ...p.skills.map((s) => s.pow)), best = p.skills.find((s) => s.pow === top && top > 0), scale = best?.scale || "";
  // Picchia: lo dicono le stats chieste (ATK o CRI), o il tipo attacco se non ha chiesto altro.
  const crit = want("critDmg") || want("critRate"), hits = top > 0 && (crit || want("atk") || (p.style === 1 && (none || !(want("hp") || want("def")))));
  const tank = want("hp") || want("def") || (!hits && p.style !== 1);

  if (buff("S")) put(206, unit.stop?.spd ? 0.8 : min("spd") ? 1.3 : want("spd") || none ? 1 : 0.5);
  if (hits) {
    // Pieno se il danno è chiesto col numero, meno se ha solo la freccia.
    const c = min("critDmg") || none ? 1 : want("critDmg") || min("atk") ? 0.7 : 0.5, up = min("atk") || min("critDmg") || none ? 0.9 : 0.5;
    p.skills.forEach((s, n) => {
      const rel = s.pow / top;
      if (rel < 0.45) return;
      put([400, 401, 402, 403][n], c * rel); if (n >= 2) put(410, c * rel);
      if (!s.aoe) put(224, 0.85 * c * rel);
      if (s.bomb) put(210, 0.9);
    });
    put(222, 0.6 * c); put(411, 0.5 * c); put(223, 0.45 * c);
    if (scale.includes("A") && buff("A")) { put(226, up); put(204, up); }
    if (scale.includes("D") && buff("D")) { put(226, 0.9); put(205, 0.9); }
    if (buff("C") && crit) put(207, 0.45);
    for (const [l, code] of [["A", 219], ["D", 220], ["H", 218], ["S", 221]]) if (scale.includes(l)) put(code, 0.4);
    for (const code of [300, 301, 302, 303, 304]) put(code, 0.2); // il nemico cambia: pesano poco
  }
  if (tank) {
    put(214, hits ? 0.4 : 0.8);
    if (buff("D")) { put(226, hits ? 0.5 : 0.7); put(205, hits ? 0.5 : 0.7); }
    for (const code of [305, 306, 307, 308, 309]) put(code, hits ? 0.15 : 0.35);
    if (!hits && top > 0) { if (want("hp")) put(218, 0.45); if (want("def")) put(220, 0.45); if (want("spd")) put(221, 0.35); }
    put(213, 0.15);
  }
  p.skills.forEach((s, n) => {
    if (n < 3 && (s.heal || (s.drain && tank))) put(404 + n, s.heal ? 0.9 : 0.5);
    if (n < 3 && s.debuff && want("accuracy")) put(407 + n, 0.6);
  });
  if (sets.includes("Vampire")) put(215, 0.6);
  if (sets.includes("Revenge")) { put(225, 0.4); put(208, 0.4); }
  return [...w].sort((x, y) => y[1] - x[1]);
}
// Quelli da mostrare: uno solo per famiglia, niente ripieghi (né i singoli elementi).
const TWIN = { 410: 402, 204: 226, 205: 226 };
export const mainAuto = (list) => { const seen = new Set(); return list.filter(([c, v]) => v >= 0.35 && !(c >= 300 && c < 310) && !seen.has(TWIN[c] || c) && seen.add(TWIN[c] || c)).map(([c]) => c); };

// Valore "alto" di ogni effetto fra i propri artefatti: serve a confrontare effetti diversi.
function highs(acct) {
  const by = new Map();
  for (const a of Object.values(acct.arts)) for (const [c, v] of a.s) { if (!by.has(c)) by.set(c, []); by.get(c).push(v); }
  return new Map([...by].map(([c, l]) => [c, l.sort((x, y) => x - y)[Math.floor((l.length - 1) * 0.9)] || 1]));
}
const WEIGHT = [1, 0.8, 0.65, 0.5, 0.4, 0.3];
// Il main giusto viene prima di qualsiasi effetto (Flora, 1/1/2027: "artefatto DEF su
// Bethony?"): una delle stats chieste col numero, o con la freccia. ATK solo se è chiesto
// ATK: il CRI e il tipo di mostro non contano. Se non c'è né HP né ATK né DEF, HP.
export function mainsWanted(unit) {
  const keys = { HP: "hp", ATK: "atk", DEF: "def" }, pick = (f) => Object.keys(keys).filter((m) => f(keys[m]));
  const asked = pick((k) => Number(unit.mins?.[k]) > 0), then = pick((k) => unit.then?.[k]);
  return asked.length ? asked : then.length ? then : ["HP"];
}
// Effetti scritti dal giocatore a peso pieno, quelli automatici dietro a riempire.
function weightsOf(unit, i, profiles) {
  const mine = unit.art?.fx || [], w = new Map(autoFx(unit, i, profiles).map(([c, v]) => [c, mine.length ? v * 0.2 : v]));
  mine.forEach((c, n) => w.set(c, WEIGHT[n] ?? 0.3));
  return w;
}

// units: [{ art: { left, right, fx } }]; owned: mostri dell'account; profiles: le loro carte;
// gain(i, main, valore): quanto vale quel main per le statistiche chieste al mostro i.
// -> per ogni mostro [attributo, tipo] (o null se non c'è niente di adatto)
export function pickArtifacts({ units, owned, profiles, acct, banned = null, gain }) {
  const high = highs(acct), all = Object.values(acct.arts).filter((a) => !banned?.has(a.id)), out = units.map(() => [null, null]);
  const weights = units.map((u, i) => weightsOf(u, i, profiles));
  for (const { t, key } of SIDES) {
    const lists = units.map((u, i) => {
      const mains = new Set((ART_MAIN[u.art?.[key]] ? [u.art[key]] : mainsWanted(u)).map((m) => ART_MAIN[m])), kind = t === 1 ? owned[i].el : profiles[i].style, worn = (owned[i].arts || []).map((id) => acct.arts[id]).find((a) => a?.t === t) || null;
      // Tipo non noto (mostro appena uscito): vanno bene quello che ha addosso e i jolly.
      const fit = all.filter((a) => a.t === t && (a.k === kind || a.k === ANY || a === worn)), want = fit.filter((a) => mains.has(a.m));
      const score = (a) => a.s.reduce((s, [c, v]) => s + (10 * (weights[i].get(c) || 0) * v) / (high.get(c) || 1), 0) + gain(i, a.m, a.v);
      // A parità resta quello che ha già: meno roba da spostare in gioco.
      const top = (want.length ? want : fit).map((a) => ({ a, s: score(a) + (a === worn ? 0.4 : 0) })).sort((x, y) => y.s - x.s).slice(0, units.length * 2);
      return top.length ? top : [{ a: null, s: 0 }];
    });
    let best = null;
    const rec = (i, sum, picks) => {
      if (i === units.length) { if (!best || sum > best.sum) best = { sum, picks: [...picks] }; return; }
      for (const { a, s } of [...lists[i], { a: null, s: -100 }]) {
        if (a && picks.includes(a)) continue;
        picks.push(a); rec(i + 1, sum + s, picks); picks.pop();
      }
    };
    rec(0, 0, []);
    best.picks.forEach((a, i) => { out[i][t - 1] = a; });
  }
  return out;
}

// Il mostro con questi artefatti addosso, per il calcolo delle statistiche.
export const wearing = (u, arts, relic) => ({ ...u, ...(arts ? { artifacts: arts.filter(Boolean).map((a) => ({ pri_effect: [a.m, a.v] })) } : {}), ...(relic ? { relics: [{ pri_effect: [ART_MAIN[relic.main], relic.v] }] } : {}) });

// ------------------------------------------------------------- relic (1/1/2027)
// Conta solo il main (una percentuale). La stessa relic può stare su quanti mostri si vuole,
// quindi per ogni main basta sapere la più alta. -> { HP: 12, ATK: 11, DEF: 13 }
export function bestRelics(acct) {
  const top = {}, see = ([m, v] = []) => { const k = ART_MAIN_NAME[m]; if (k && v > (top[k] || 0)) top[k] = v; };
  for (const u of acct.units) see(u.relics?.[0]?.pri_effect);
  for (const r of acct.relics || []) see(r); // quelle che non ha addosso nessuno
  return top;
}
export const relicFlat = (u, main, v) => ((main === "HP" ? u.con * 15 : main === "ATK" ? u.atk : u.def) * (v || 0)) / 100;
// Somma degli effetti voluti sui due artefatti: [[codice, totale]]
export const fxTotals = (fx, arts) => (fx || []).map((c) => [c, arts.reduce((s, a) => s + (a?.s.find((e) => e[0] === c)?.[1] || 0), 0)]);
