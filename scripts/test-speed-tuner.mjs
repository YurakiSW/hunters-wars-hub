// Prove fisse dello Speed Tuner: casi VERIFICATI IN GIOCO da Roberto.
// Si lanciano prima di ogni deploy:  node scripts/test-speed-tuner.mjs
// Se una correzione rompe un caso già verificato, qui esce FALLITO.
import { copyFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "st-"));
copyFileSync(join(here, "../lib/speedTunerCalc.js"), join(tmp, "calc.mjs"));
const { simulate, combatSpeed, liveSpeed, defIgnore } = await import(pathToFileURL(join(tmp, "calc.mjs")).href);

const U = (key, team, order, o) => ({ key, team, order, name: o.name || key, eff: 0, receivesBuff: true, ...o, total: o.total ?? combatSpeed({ base: o.base, plus: o.plus, swift: !!o.swift, lead: o.lead || 0, tower: 15 }) });
const firstTick = (rows, key) => rows.get(key).findIndex((c) => c.acted) + 1;
const turnOrder = (rows, units) => [...units].filter((u) => firstTick(rows, u.key) > 0).sort((a, b) => firstTick(rows, a.key) - firstTick(rows, b.key)).map((u) => u.key);
let ok = 0, ko = 0;
function check(name, cond, info = "") { if (cond) { ok++; console.log("  ok   " + name); } else { ko++; console.log("  FALLITO " + name + (info ? "  -> " + info : "")); } }

// 1) Megan 2A / Belladeon 2A (26/12/2026, video di Roberto): con la barra +30% a
//    tutti di Belladeon, Megan a 250 viene tagliata dal Belladeon nemico.
{
  const bell = (team) => U(team + "B", team, 1, { base: 108, plus: 230, swift: true, lead: 24, support: { atbAll: 30, atbAllCd: 4 } });
  const lead = (team) => U(team + "L", team, 0, { base: 100, plus: 0, lead: 24 });
  for (const [plus, swift, cut] of [[115, true, true], [161, false, false]]) {
    const meg = U("gM", "green", 2, { base: 97, plus, swift, lead: 24, support: { atbAll: 20, atbAllCd: 4 } });
    const units = [lead("green"), meg, bell("green"), lead("red"), bell("red")];
    const o = turnOrder(simulate(units, {}, 40), units);
    const megBeforeRed = o.indexOf("gM") < o.indexOf("redB");
    check(`Megan ${meg.total} ${cut ? "tagliata" : "non tagliata"} dal Belladeon nemico 381`, megBeforeRed === !cut, o.join(" > "));
  }
}
// 2) Chilling / Adriana (26/12/2026): Chilling con Swift, 2 buff in testa.
//    In gioco: 204 e 205 parte Adriana (389), 206 parte Chilling. 19,5 per buff in testa.
{
  for (const [plus, chillFirst] of [[204, false], [205, false], [206, true]]) {
    const ch = U("gC", "green", 1, { name: "Chilling", base: 101, plus, swift: true, lead: 28, chilling: true, chillBuffs: 2 });
    const ad = U("rA", "red", 1, { name: "Adriana", base: 111, plus: 230, swift: true, lead: 28 });
    const units = [ch, ad];
    const sp = liveSpeed(ch, false);
    const o = turnOrder(simulate(units, {}, 10), units);
    check(`Chilling ${plus} (+Swift) = ${sp}: ${chillFirst ? "parte Chilling" : "parte Adriana"}`, (o[0] === "gC") === chillFirst, `speed ${sp} vs ${liveSpeed(ad, false)}, ordine ${o.join(" > ")}`);
  }
}
// 3) Rigna contro Adriana (26/12/2026): Rigna verde attacca prima che
//    l'Adriana rossa si metta lo speed buff -> 69,92% al 1° turno.
{
  const team = (t, rignaPlus) => [
    U(t + "M", t, 0, { base: 101, plus: 216, swift: true, lead: 28 }),
    U(t + "A", t, 1, { base: 111, plus: 230, swift: true, lead: 28, support: { buff: true, buffCd: 4, buffTurns: 2 } }),
    U(t + "R", t, 2, { base: 106, plus: rignaPlus, swift: true, lead: 28, defIgnoreSpd: true }),
  ];
  const g = team("g", 215), r = team("r", 216);
  g[2].defTarget = "rA";
  const units = [...g, ...r];
  const rows = simulate(units, {}, 20);
  const first = rows.get("gR").find((c) => c.acted && c.defIgn);
  check("Rigna 1° turno contro Adriana non ancora buffata = 69,92%", first && Math.abs(first.defIgn.pct - 69.92) < 0.01, first ? String(first.defIgn.pct) : "nessun turno");
}
// 4) Speed buff: dura 2 turni di chi lo riceve; chi lo lancia non lo consuma al lancio.
{
  const giver = U("gA", "green", 0, { base: 111, plus: 230, support: { buff: true, buffCd: 4, buffTurns: 2 } });
  const mate = U("gX", "green", 1, { base: 100, plus: 150 });
  const units = [giver, mate];
  const rows = simulate(units, {}, 60);
  const buffedTurns = rows.get("gX").filter((c) => c.acted && c.buffed).length;
  check("Speed buff: l'alleato ha 2 turni buffati per lancio (primo lancio)", buffedTurns >= 2, String(buffedTurns));
}
// 5) Barra a UN alleato fino a 100 (Konamiya -> Teshar): il bersaglio gioca
//    subito dopo, anche se un nemico ha più barra.
{
  const kona = U("gK", "green", 0, { total: 300, support: { atbOne: 100, atbOneCd: 1, oneRule: "highest" } });
  const tesh = U("gT", "green", 1, { total: 250 });
  const foe = U("rL", "red", 0, { total: 290 });
  const units = [kona, tesh, foe];
  const o = turnOrder(simulate(units, {}, 20), units);
  check("Barra piena a un alleato: gioca subito dopo chi gliel'ha data", o[0] === "gK" && o[1] === "gT", o.join(" > "));
}
// 6b) Agrius: 100% della DEF con +201 sul bersaglio (Roberto, DB12, 28/12/2026).
{
  const { defIgnore: di, defFullAtFor } = await import(pathToFileURL(join(tmp, "calc.mjs")).href);
  check("Agrius: soglia 201, Ciri 126", defFullAtFor("Agrius") === 201 && defFullAtFor("Water Ciri") === 126 && di(400, 199, 201).pct === 100 && Math.abs(di(300, 199, 201).pct - 50.25) < 0.01);
}
// 6) DEF ignorata: 100% con +126 di speed sul bersaglio.
{
  check("DEF ignorata: +126 = 100%", defIgnore(515, 389).pct === 100 && Math.abs(defIgnore(477.1, 389).pct - 69.92) < 0.01);
}
// Fast Pace di Homunculus Luce (Nicola, 29/12/2026, verificato in gioco):
// barra al 100% a tutti, anche a chi la usa; a barra uguale muove il più
// veloce. Sequenza in gioco: Drago, Homunculus, Ian, Drago, Homunculus, poi
// il primo nemico (Ian viene tagliato).
{
  const units = [
    U("gJ", "green", 0, { total: 377 }),
    U("gH", "green", 1, { total: 369, support: { fastPace: true, fastPaceTarget: "gI", fastPaceCd: 4 } }),
    U("gI", "green", 2, { total: 292 }),
    U("rM", "red", 0, { total: 306 }), U("rD", "red", 1, { total: 291 }), U("rZ", "red", 2, { total: 289 }),
  ];
  const rows = simulate(units, null, 12);
  const seq = [];
  const n = rows.get("gJ").length;
  for (let t = 0; t < n; t++) {
    const acts = units.map((u) => [u.key, rows.get(u.key)[t].acted]).filter(([, a]) => a).sort((a, b) => a[1] - b[1]);
    for (const [k] of acts) seq.push(k);
  }
  const got = seq.slice(0, 6).join(" ");
  check("Fast Pace: Drago, Homunculus, Ian, Drago, Homunculus, nemico", got === "gJ gH gI gJ gH rM", got);
}

// Fast Pace con speed buff a sé stesso (Nicola, 29/12/2026): tutti a 100,
// Homunculus col buff è il più veloce e rigioca subito.
{
  const units = [
    U("gJ", "green", 0, { total: 377 }),
    U("gH", "green", 1, { total: 369, support: { fastPace: true, fastPaceTarget: "gH", fastPaceCd: 4 } }),
    U("gI", "green", 2, { total: 292 }),
    U("rM", "red", 0, { total: 306 }), U("rD", "red", 1, { total: 291 }), U("rZ", "red", 2, { total: 289 }),
  ];
  const rows = simulate(units, null, 12);
  const seq = [];
  for (let t = 0; t < rows.get("gJ").length; t++) {
    const acts = units.map((u) => [u.key, rows.get(u.key)[t].acted]).filter(([, a]) => a).sort((a, b) => a[1] - b[1]);
    for (const [k] of acts) seq.push(k);
  }
  const got = seq.slice(0, 3).join(" ");
  check("Fast Pace su sé: Drago, Homunculus, Homunculus", got === "gJ gH gH", got);
}

// Partita vera di Nicola (29/12/2026): Jamire T1, Homunculus T2 Fast Pace su
// Ian, Ian T3, Jamire T4 con S3 (reset ricariche), Homunculus T5 Fast Pace su
// sé stesso, Homunculus T6, Ian T7.
{
  const units = [
    U("gJ", "green", 0, { total: 377, support: { resetCdTurn: 2 } }),
    U("gH", "green", 1, { total: 369, support: { fastPace: true, fastPaceTarget: "gI", fastPaceTarget2: "gH", fastPaceCd: 4 } }),
    U("gI", "green", 2, { total: 292 }),
    U("rM", "red", 0, { total: 306 }), U("rD", "red", 1, { total: 291 }), U("rZ", "red", 2, { total: 289 }),
  ];
  const rows = simulate(units, null, 12);
  const seq = [];
  for (let t = 0; t < rows.get("gJ").length; t++) {
    const acts = units.map((u) => [u.key, rows.get(u.key)[t].acted]).filter(([, a]) => a).sort((a, b) => a[1] - b[1]);
    for (const [k] of acts) seq.push(k);
  }
  const got = seq.slice(0, 7).join(" ");
  check("Jamire reset + Fast Pace 2 volte: J H I J H H I", got === "gJ gH gI gJ gH gH gI", got);
}

// Leo (Nicola, 29/12/2026): speed di tutti limitata a quella di Leo; a parità
// di barra muove prima chi attacca (green).
{
  const units = [
    U("gL", "green", 0, { total: 215, spdCap: true }),
    U("rA", "red", 0, { total: 305 }), U("rB", "red", 1, { total: 338 }), U("rC", "red", 2, { total: 111 }),
  ];
  const rows = simulate(units, null, 12);
  const seq = [];
  for (let t = 0; t < rows.get("gL").length; t++) {
    const acts = units.map((u) => [u.key, rows.get(u.key)[t].acted]).filter(([, a]) => a).sort((a, b) => a[1] - b[1]);
    for (const [k] of acts) seq.push(k);
  }
  const got = seq.slice(0, 4).join(" ");
  check("Leo: tutti a 215, muove prima Leo (green), poi i nemici", got.startsWith("gL rB rA") || got.startsWith("gL rA rB"), got);
}

// Immunità (Flora, 29/12/2026): blocca il pushback, a meno che la skill la ignori.
{
  const mk = (ign) => [
    U("gA", "green", 0, { total: 300, support: { imm: { who: "all", turns: 2, cd: 5 } } }),
    U("gB", "green", 1, { total: 200 }),
    U("rP", "red", 0, { total: 250, hostile: [{ id: 0, kind: "atb", pct: 50, aoe: true, cd: null, hits: 1, ignImm: ign }] }),
  ];
  const bar = (rows) => rows.get("gB").reduce((a, c) => a + (c.barOut || 0), 0);
  const blocked = simulate(mk(false), null, 8);
  const through = simulate(mk(true), null, 8);
  check("Immunità blocca il pushback", bar(blocked) === 0 && blocked.get("gB").some((c) => c.immBlock), bar(blocked));
  check("skill che ignora l'Immunità passa", bar(through) > 0, bar(through));
}
// "−50% each" con 3 colpi (Chun-Li S2): toglie fino a 150.
{
  const units = [U("gC", "green", 0, { total: 300, hostile: [{ id: 0, kind: "atb", pct: 50, aoe: false, cd: null, hits: 3 }] }), U("rX", "red", 0, { total: 299 })];
  const rows = simulate(units, null, 6);
  const first = rows.get("rX").find((c) => c.barOut);
  check("3 colpi da −50%: barra a 0", first && first.barOut >= 99, first && first.barOut);
}

// Dova (Flora, 31/12/2026): barra piena + speed buff SOLO all'alleato che la riceve.
{
  const units = [
    U("gD", "green", 0, { total: 300, support: { atbOne: 100, atbOneCd: 5, oneBuff: 2, oneTarget: "gR" } }),
    U("gR", "green", 1, { total: 200 }),
    U("gA", "green", 2, { total: 190 }),
  ];
  const rows = simulate(units, null, 8);
  const bR = rows.get("gR").some((c) => c.buffIn), bA = rows.get("gA").some((c) => c.buffIn);
  check("Dova: buff solo a chi riceve la barra", bR && !bA, `R ${bR} A ${bA}`);
}

// Bernard, Megan (Flora, 31/12/2026, visto in gioco): la barra "a tutti" sale anche a
// chi la lancia: col turno si svuota e poi prende il suo +30%.
{
  const mk = (noSelf) => simulate([
    U("gB", "green", 0, { total: 300, support: { atbAll: 30, atbAllCd: 4, atbAllNoSelf: noSelf } }),
    U("gX", "green", 1, { total: 150 }),
  ], null, 8);
  const after = (rows) => { const i = rows.get("gB").findIndex((c) => c.acted); return rows.get("gB")[i + 1].atb; };
  check("Barra a tutti: chi la lancia riparte da 30 + 21", Math.abs(after(mk(false)) - 51) < 0.01, String(after(mk(false))));
  check("Barra a tutti esclusa per chi la lancia (Hongyeon): riparte da 21", Math.abs(after(mk(true)) - 21) < 0.01, String(after(mk(true))));
}

// Regole del 31/12/2026, dal controllo su tutti i 1609 mostri.
{
  const order = (rows, n) => { const a = []; const L = [...rows.values()][0].length; for (let t = 0; t < L; t++) for (const [k, r] of rows) if (r[t].acted) a.push(k); return a.slice(0, n).join(" "); };
  const at = (rows, k, n) => rows.get(k).filter((c) => c.acted)[n - 1];
  // Una skill per turno: S2 buff e S3 barra con la stessa ricarica non partono insieme.
  let r = simulate([U("g", "green", 0, { total: 300, support: { buff: true, buffCd: 4, atbAll: 30, atbAllCd: 4, sk: { buff: 1, all: 2 } } }), U("x", "green", 1, { total: 100 })], null, 30);
  check("una skill per turno (stessa ricarica, skill diverse)", at(r, "g", 1).used.join() === "buff" && at(r, "g", 2).used.join() === "all", JSON.stringify([at(r, "g", 1).used, at(r, "g", 2).used]));
  // Supporto al 1° turno, pushback di un'altra skill al 2°.
  r = simulate([U("g", "green", 0, { total: 300, support: { atbAll: 30, atbAllCd: 4, sk: { all: 2 } }, hostile: [{ id: 0, kind: "atb", pct: 30, aoe: true, cd: 3, sk: 1 }] }), U("e", "red", 0, { total: 120 })], null, 30);
  check("supporto e pushback di skill diverse in turni diversi", !at(r, "g", 1).hostile && !!at(r, "g", 2).hostile);
  // Turno extra: rigioca subito anche se un altro ha più barra, e gli altri non salgono.
  r = simulate([U("g", "green", 0, { total: 300, support: { selfAtb: 100, selfAtbCd: 4, selfExtra: true } }), U("e", "red", 0, { total: 299 })], null, 12);
  check("turno extra: rigioca subito", order(r, 3) === "g g e", order(r, 3));
  r = simulate([U("g", "green", 0, { total: 300, support: { selfAtb: 100, selfAtbCd: 4 } }), U("e", "red", 0, { total: 299 })], null, 12);
  check("riempire la barra non è un turno extra: gioca chi ha più barra", order(r, 3) === "g e g", order(r, 3));
  // Bulldozer / Dr. Matteo: si stunna, salta il turno dopo.
  r = simulate([U("g", "green", 0, { total: 300, hostile: [{ id: 0, kind: "selfstun", turns: 1, cd: 4, sk: 2 }] }), U("e", "red", 0, { total: 100 })], null, 20);
  check("si stunna da solo: salta il turno dopo", !!at(r, "g", 1).selfStun && !!at(r, "g", 2).stunned && !at(r, "g", 3).stunned);
  // Immunità a uno solo (Ariana) e immune di suo alla barra tolta (Gojo Acqua).
  const push = (s) => simulate([U("a", "green", 0, { total: 300, support: { imm: { who: "one", turns: 2, cd: 4 }, immTarget: "c" } }), U("b", "green", 1, { total: 150, ...s }), U("c", "green", 2, { total: 150 }), U("p", "red", 0, { total: 290, hostile: [{ id: 0, kind: "atb", pct: 50, aoe: true, cd: 4 }] })], null, 8);
  const out = (rows, k) => rows.get(k).some((c) => c.barOut);
  r = push({}); check("Immunità a uno solo: protegge lui e non gli altri", !out(r, "c") && out(r, "b"));
  r = push({ immune: { atb: true } }); check("immune di suo alla barra tolta", !out(r, "b"));
  // Turno regalato a un alleato (Elenoa, Jaduel): gioca subito lui, gli altri non salgono.
  r = simulate([U("g", "green", 0, { total: 300, support: { atbOne: 100, atbOneCd: 6, oneExtra: true, oneTarget: "x" } }), U("x", "green", 1, { total: 100 }), U("e", "red", 0, { total: 299 })], null, 10);
  check("turno regalato: l'alleato gioca subito", order(r, 3) === "g x e", order(r, 3));
  // Einheri: stunna tutti, alleati compresi, non sé stessa.
  r = simulate([U("g", "green", 0, { total: 300, hostile: [{ id: 0, kind: "stun", turns: 1, aoe: true, alliesToo: true, cd: 5, sk: 2 }] }), U("x", "green", 1, { total: 200 }), U("e", "red", 0, { total: 180 })], null, 12);
  check("Einheri: stun anche agli alleati", at(r, "x", 1).stunned && at(r, "e", 1).stunned && !at(r, "g", 2).stunned);
  // Dice Magician Luce: barra di tutti a 0, buff agli alleati, lei salta il turno.
  r = simulate([U("g", "green", 0, { total: 300, support: { buff: true, buffCd: 5, buffTurns: 1, buffNoSelf: true, allZero: { stun: 1 } } }), U("x", "green", 1, { total: 200 }), U("e", "red", 0, { total: 280 })], null, 20);
  const t0 = r.get("g").findIndex((c) => c.acted);
  check("Dice Magician Luce: tutti a 0, buff agli altri, lei stunnata", Math.abs(r.get("e")[t0 + 1].atb - 19.6) < 0.05 && r.get("x")[t0].buffIn && !r.get("g")[t0].buffIn && at(r, "g", 2).stunned, String(r.get("e")[t0 + 1].atb));
}

// Elsharion (Andrei, 31/12/2026): +5 per ogni buff sugli alleati e su di lui, max +100;
// lo speed buff dato in battaglia conta per ogni alleato che lo ha.
{
  const E = (o) => ({ total: 200, eff: 0, buffSpd: { flat: 5, foes: false }, ...o });
  check("Elsharion: +5 a buff, massimo +100", liveSpeed(E({ allyBuffs: 3 }), false) === 215 && liveSpeed(E({}), false) === 200 && liveSpeed(E({ allyBuffs: 20 }), false, 0, false, 3) === 300);
  const units = [U("g", "green", 0, { total: 300, support: { buff: true, buffCd: 5, buffTurns: 2 } }), U("x", "green", 1, { total: 100 }), U("e", "green", 2, { total: 200, buffSpd: { flat: 5, foes: false }, allyBuffs: 2 })];
  const r = simulate(units, null, 12), t0 = r.get("g").findIndex((c) => c.acted);
  const step = Math.round((r.get("e")[t0 + 1].atb - r.get("e")[t0].atb) * 10) / 10; // tick dopo il buff
  check("Elsharion: speed buff su 3 alleati = +15, poi ×1,3", Math.abs(step - (200 + 25) * 1.3 * 0.07) < 0.11, String(step));
}

// Elsharion, ADVANCED (Flora, 31/12/2026): il furto vale solo nei turni scelti; il buff va a
// tutti gli alleati per 2 turni e il bersaglio lo perde. La barra "assorbita" va a lui.
{
  const E = { flat: 5, foes: false, steal: true }, M = { pct: 5, foes: true };
  const team = (steal, extra = {}) => [U("e", "green", 0, { total: 300, buffSpd: E, advSteal: steal, ...extra }), U("x", "green", 1, { total: 200 }), U("c", "green", 2, { total: 200, chilling: true, chillBuffs: 0 }), U("n", "red", 0, { total: 150, support: { buff: false } }), U("m", "red", 1, { total: 200, base: 100, buffSpd: M, allyBuffs: 4 })];
  const gain = (r, k, i) => Math.round((r.get(k)[i + 1].atb - r.get(k)[i].atb) * 100) / 100;
  const no = simulate(team(null), null, 10), r = simulate(team([{ at: 1, target: "n" }]), null, 10), t0 = r.get("e").findIndex((c) => c.acted);
  check("Furto spento: niente cambia", !no.get("x").some((c) => c.stealIn) && gain(no, "e", t0 + 1) === 21, String(gain(no, "e", t0 + 1)));
  check("Furto al turno 1: 3 alleati = +15 a lui, +19,5 a Chilling", Math.abs(gain(r, "e", t0 + 1) - 315 * 0.07) < 0.11 && Math.abs(gain(r, "c", t0 + 1) - 219.5 * 0.07) < 0.11 && r.get("x")[t0].stealIn && r.get("n")[t0].stealOut, `${gain(r, "e", t0 + 1)} ${gain(r, "c", t0 + 1)}`);
  // Miles nemico: 4 a mano + 3 dati − 1 tolto = 6 → +30% di 100.
  check("Furto: Miles conta i 3 dati meno quello tolto", Math.abs(gain(r, "m", t0 + 1) - 230 * 0.07) < 0.11, String(gain(r, "m", t0 + 1)));
  const sp = simulate(team([{ at: 1, speed: true, target: "n" }]), null, 10);
  check("Speed buff rubato: +30% a tutta la squadra", Math.abs(gain(sp, "x", t0 + 1) - 260 * 0.07) < 0.11 && Math.abs(gain(sp, "e", t0 + 1) - 315 * 1.3 * 0.07) < 0.11, `${gain(sp, "x", t0 + 1)} ${gain(sp, "e", t0 + 1)}`);
  const ab = simulate(team(null, { advPush: [{ at: 1, pct: 20, absorb: true, target: "x2" }] }), null, 10);
  check("Barra assorbita: quella tolta va a lui", ab.get("n")[t0].barOut === 20 && ab.get("e")[t0].barIn === 20 && Math.abs(ab.get("e")[t0 + 1].atb - 41) < 0.11, String(ab.get("e")[t0 + 1].atb));
}

// Miles (Andrei, 31/12/2026): +5% della speed BASE per ogni buff su alleati, lui e nemici, max +100%.
{
  const M = (o) => ({ total: 250, base: 105, eff: 0, buffSpd: { pct: 5, foes: true }, ...o });
  check("Miles: +5% della base a buff, massimo +100%", liveSpeed(M({ allyBuffs: 4 }), false) === 271 && liveSpeed(M({}), false) === 250 && liveSpeed(M({ allyBuffs: 20 }), false, 0, false, 3) === 355);
  const units = [U("g", "red", 0, { total: 300, support: { buff: true, buffCd: 5, buffTurns: 2 } }), U("x", "red", 1, { total: 100 }), U("m", "green", 0, M({}))];
  const r = simulate(units, null, 12), t0 = r.get("g").findIndex((c) => c.acted);
  const step = Math.round((r.get("m")[t0 + 1].atb - r.get("m")[t0].atb) * 10) / 10;
  check("Miles: contano anche gli speed buff dei nemici (2 = +10,5)", Math.abs(step - 260.5 * 0.07) < 0.11, String(step));
}

// Coppie collab (Flora, 2/1/2027: Legolas e Tekken non si trovavano): comunque siano
// salvate, ogni nome si trova e la coppia è una voce sola.
{
  const { readFileSync, writeFileSync } = await import("node:fs");
  copyFileSync(join(here, "../lib/textUtils.js"), join(tmp, "textUtils.mjs"));
  writeFileSync(join(tmp, "collab.mjs"), readFileSync(join(here, "../lib/collabDetect.js"), "utf8").replace('"./textUtils"', '"./textUtils.mjs"'));
  const { mergeTwins, cleanTwins } = await import(pathToFileURL(join(tmp, "collab.mjs")).href);
  const list = () => ["Fire Legolas", "Fire Elder Horn", "Bayek", "Shahat", "Shahat (ID 9)"].map((n) => ({ n, e: "Fire", i: n }));
  const go = {
    "collab -> normale": [{ "fire legolas": "Fire Elder Horn" }, 4],
    "normale -> collab": [{ "fire elder horn": "Fire Legolas" }, 4],
    "tutti e due i versi": [{ "fire legolas": "Fire Elder Horn", "fire elder horn": "Fire Legolas" }, 4],
    "a catena": [{ "fire legolas": "Fire Elder Horn", "fire elder horn": "Bayek" }, 3],
    "in cerchio": [{ "fire legolas": "Fire Elder Horn", "fire elder horn": "Bayek", bayek: "Fire Legolas" }, 5],
    "verso un doppione (ID)": [{ bayek: "Shahat (ID 9)" }, 5],
    "nome che non esiste": [{ bayek: "Nessuno" }, 5],
  };
  for (const [name, [tw, n]] of Object.entries(go)) {
    const out = mergeTwins(list(), tw), names = out.flatMap((m) => [m.n, ...(m.alt || [])]);
    check(`coppie collab ${name}: nessun nome perso`, out.length === n && list().every((m) => names.filter((x) => x === m.n).length === 1), JSON.stringify(out.map((m) => [m.n, m.alt])));
  }
  const c = cleanTwins({ "fire legolas": "Fire Elder Horn", "fire elder horn": "Fire Legolas" });
  check("coppia in due versi: resta l'ultima salvata", Object.keys(c).join() === "fire elder horn", JSON.stringify(c));
}

console.log(`\n${ok} ok, ${ko} falliti`);
process.exit(ko ? 1 : 0);
