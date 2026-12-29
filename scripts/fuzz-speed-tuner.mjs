// Prova a tappeto dello Speed Tuner: scenari a caso (supporti, speed buff,
// barra a tutti/a uno, buff a sé, speed che si accumula, pushback, stun,
// Chilling) e controlla che la simulazione non si contraddica mai.
//   node scripts/fuzz-speed-tuner.mjs [scenari] [seed]
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "st-"));
copyFileSync(join(here, "../lib/speedTunerCalc.js"), join(tmp, "calc.mjs"));
const { simulate, combatSpeed } = await import(pathToFileURL(join(tmp, "calc.mjs")).href);
let seed = Number(process.argv[3] || 1);
const rnd = () => { seed = (seed * 1664525 + 1013904223) % 4294967296; return seed / 4294967296; };
const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const pick = (p) => rnd() < p;
function mkUnit(team, order, opts) {
  const base = ri(85, 125), plus = ri(0, 260), swift = pick(0.5), lead = opts.lead[team];
  const u = { key: team + order, team, order, name: "m" + order, base, plus, swift, lead, eff: pick(0.3) ? ri(0, 100) : 0, receivesBuff: pick(0.9) };
  u.total = combatSpeed({ base, plus, swift, lead, tower: 15 });
  if (opts.chilling && pick(0.1)) { u.chilling = true; u.chillBuffs = ri(0, 4); }
  if (opts.support && pick(0.4)) {
    const s = {};
    if (pick(0.4)) { s.buff = true; s.buffCd = pick(0.1) ? null : ri(2, 5); s.buffTurns = ri(1, 3); }
    if (pick(0.4)) { s.atbAll = ri(5, 50); s.atbAllCd = pick(0.1) ? null : ri(1, 5); }
    if (pick(0.3)) { s.atbOne = pick(0.3) ? 100 : ri(10, 60); s.atbOneCd = pick(0.1) ? null : ri(1, 5); s.oneRule = pick(0.3) ? "highest" : null; }
    if (pick(0.2)) { s.selfAtb = pick(0.2) ? 100 : ri(10, 60); s.selfAtbCd = ri(1, 5); }
    if (Object.keys(s).length) u.support = s;
  }
  if (opts.self && pick(0.1)) u.selfBuff = { turns: ri(1, 3), cd: ri(1, 4) };
  if (opts.stack && pick(0.08)) u.stack = pick(0.5) ? { flat: ri(1, 10), cap: ri(10, 60), on: pick(0.5) ? "own" : "enemy" } : { pct: ri(2, 10), cap: ri(10, 50), on: "own" };
  if (opts.hostile && pick(0.3)) u.hostile = [{ id: 0, kind: ["atb", "stun", "slow"][ri(0, 2)], absorb: pick(0.3), pct: ri(10, 100), turns: ri(1, 2), aoe: pick(0.5), cd: pick(0.3) ? null : ri(1, 5), target: null }];
  return u;
}
function scenario(opts) {
  const ng = ri(1, opts.max), nr = ri(1, opts.max);
  opts.lead = { green: pick(0.6) ? ri(10, 33) : 0, red: pick(0.6) ? ri(10, 33) : 0 };
  return [...Array.from({ length: ng }, (_, i) => mkUnit("green", i, opts)), ...Array.from({ length: nr }, (_, i) => mkUnit("red", i, opts))];
}
const TICKS = 80;
const fails = {};
const ex = {};
const fail = (k, info) => { fails[k] = (fails[k] || 0) + 1; if (!ex[k]) ex[k] = info; };
const firstTick = (rows, key) => { const r = rows.get(key); const i = r.findIndex((c) => c.acted); return i < 0 ? Infinity : i + 1; };
const N = Number(process.argv[2] || 100000);
const t0 = Date.now();
for (let n = 0; n < N; n++) {
  const full = { support: true, self: true, stack: true, hostile: pick(0.3), chilling: true, max: ri(1, 5) };
  const units = scenario(full);
  const rows = simulate(units, {}, TICKS, {});
  // I1/I2: un solo attore per tick, attore con barra >= 100, niente NaN/negativi
  for (let t = 0; t < TICKS; t++) {
    let actors = 0;
    for (const u of units) {
      const c = rows.get(u.key)[t];
      if (!Number.isFinite(c.atb) || c.atb < 0) fail("atb non valida", { n, u: u.key, t, c });
      if (c.acted) { actors++; if (c.atb < 100 - 1e-9) fail("agisce sotto 100", { n, u: u.key, t, atb: c.atb }); }
    }
    if (actors > 1) fail("due attori nello stesso tick", { n, t });
  }
  // I3: buff solo se c'è chi lo dà
  for (const u of units) {
    const giver = units.some((x) => x.team === u.team && x.support?.buff) || u.selfBuff;
    if (!giver && rows.get(u.key).some((c) => c.buffed)) fail("buffato senza nessuno che dia il buff", { n, u: u.key });
    if (u.receivesBuff === false && !u.selfBuff && rows.get(u.key).some((c) => c.buffed && c.acted)) fail("buffato anche con 'non riceve buff'", { n, u: u.key });
  }
  // I4: ricariche rispettate (usi della stessa skill distanti >= cd turni propri)
  for (const u of units) {
    const sp = u.support; if (!sp) continue;
    const turnsAt = rows.get(u.key).map((c, i) => (c.acted ? i + 1 : 0)).filter(Boolean);
    for (const kind of ["buff", "all", "one"]) {
      const cdv = kind === "buff" ? sp.buffCd : kind === "all" ? sp.atbAllCd : sp.atbOneCd;
      if (!(kind === "buff" ? sp.buff : kind === "all" ? sp.atbAll != null : sp.atbOne != null)) continue;
      const usesT = rows.uses.filter((x) => x.key === u.key && x.kind === kind).map((x) => turnsAt.indexOf(x.tick));
      if (cdv == null && usesT.length > 1) fail("skill 'una volta' usata più volte", { n, u: u.key, kind });
      for (let i = 1; i < usesT.length; i++) if (cdv != null && usesT[i] - usesT[i - 1] < cdv) fail("ricarica non rispettata", { n, u: u.key, kind, cdv, usesT });
    }
  }
  // I5: senza supporti/effetti, il primo turno non arriva prima del possibile e l'ordine segue la speed
  const plain = scenario({ max: 5 });
  const pr = simulate(plain, {}, TICKS, {});
  for (const u of plain) {
    const minT = Math.ceil(100 / (u.total * 0.07) - 1e-9);
    const ft = firstTick(pr, u.key);
    if (ft < minT) fail("primo turno prima del possibile", { n, u: u.key, total: u.total, ft, minT });
  }
  const sorted = [...plain].sort((a, b) => firstTick(pr, a.key) - firstTick(pr, b.key));
  for (let i = 1; i < sorted.length; i++) if (sorted[i].total > sorted[i - 1].total + 1e-9) fail("più veloce che parte dopo (senza effetti)", { n, a: sorted[i - 1], b: sorted[i] });
  // I6: alzare la speed di un mob non fa arrivare il suo primo turno più tardi
  //     (senza effetti nemici e senza barra "al più basso" nella sua squadra)
  const units2 = scenario({ support: true, self: true, stack: false, hostile: false, chilling: true, max: ri(1, 4) });
  const victim = units2[ri(0, units2.length - 1)];
  const lowestRule = units2.some((x) => x.team === victim.team && x !== victim && x.support?.atbOne != null);
  if (!lowestRule) {
    const r1 = simulate(units2, {}, TICKS, {});
    const f1 = firstTick(r1, victim.key);
    const bump = ri(1, 30);
    const units3 = units2.map((x) => (x === victim ? { ...x, plus: x.plus + bump, total: combatSpeed({ base: x.base, plus: x.plus + bump, swift: x.swift, lead: x.lead, tower: 15 }) } : x));
    const r2 = simulate(units3, {}, TICKS, {});
    const f2 = firstTick(r2, victim.key);
    if (f2 > f1) fail("più speed ma primo turno più tardi", { n, victim: victim.key, bump, f1, f2, units: units2 });
  }
  // I7: scambiando i colori delle squadre l'ordine resta uguale (pareggi esclusi)
  const sw = units.map((u) => ({ ...u, team: u.team === "green" ? "red" : "green", key: (u.team === "green" ? "red" : "green") + u.order }));
  const rs = simulate(sw, {}, TICKS, {});
  let tie = false;
  for (let t = 0; t < TICKS && !tie; t++) { const v = units.map((u) => rows.get(u.key)[t].atb).filter((a) => a >= 100); if (new Set(v).size < v.length) tie = true; }
  if (!tie) {
    const o1 = units.map((u) => firstTick(rows, u.key)).join(",");
    const o2 = units.map((u) => firstTick(rs, (u.team === "green" ? "red" : "green") + u.order)).join(",");
    if (o1 !== o2) fail("cambia l'ordine scambiando i colori", { n, o1, o2 });
  }
}
console.log(JSON.stringify({ N, secs: (Date.now() - t0) / 1000, fails }, null, 1));
process.exitCode = Object.keys(fails).length ? 1 : 0;
for (const [k, v] of Object.entries(ex)) console.log("ESEMPIO", k, JSON.stringify(v).slice(0, 700));
