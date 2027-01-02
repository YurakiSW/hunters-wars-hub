// Prova dell'ottimizzatore di "I miei team" (1/1/2027): su rune inventate confronta il
// risultato col massimo assoluto (tutte le combinazioni) e controlla le regole: minimi,
// statistiche ignorate, CAP, rune escluse, turni, nessuna runa su due mostri.
import { readFileSync, writeFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const lib = join(dirname(fileURLToPath(import.meta.url)), "../lib");
const tmp = mkdtempSync(join(tmpdir(), "to-"));
for (const f of readdirSync(lib).filter((x) => x.endsWith(".js"))) {
  writeFileSync(join(tmp, f.replace(/\.js$/, ".mjs")), readFileSync(join(lib, f), "utf8").replace(/from\s+"\.\/([\w-]+)"/g, 'from "./$1.mjs"').replace('"../data/monsterArts"', '"./monsterArts.mjs"'));
}
writeFileSync(join(tmp, "monsterArts.mjs"), readFileSync(join(lib, "../data/monsterArts.js"), "utf8"));
const L = (n) => import(pathToFileURL(join(tmp, n + ".mjs")).href);
const { optimizeTeam, whoHas, hasSets } = await L("teamOptimizer");
const { setTurn, orderOf, cleanTeam } = await L("teamModel");
const { runeVec, sheetFast, unitBase } = await L("runeOptimizer");
const { SET_ID, setPieces, setsFromRunes, fullCounts } = await L("presetReq");

let seed = 42;
const rnd = () => { seed = (seed * 1103515245 + 12345) & 0x7fffffff; return seed / 0x7fffffff; };
const int = (a, b) => a + Math.floor(rnd() * (b - a + 1)), pick = (a) => a[int(0, a.length - 1)];
const MAIN = { 1: [3], 2: [8, 2, 4, 6], 3: [5], 4: [9, 10, 2, 4, 6], 5: [1], 6: [2, 4, 6, 11, 12] };
const TOP = { 1: 2448, 2: 63, 3: 160, 4: 63, 5: 160, 6: 63, 8: 42, 9: 58, 10: 80, 11: 64, 12: 64 }, SUB = { 1: 600, 2: 20, 3: 40, 4: 20, 5: 40, 6: 20, 8: 24, 9: 18, 10: 20, 11: 20, 12: 20 };
let id = 1;
const rune = (slot, set) => {
  const m = pick(MAIN[slot]), sec = [2, 4, 6, 8, 9, 10, 11, 12, 1].filter((x) => x !== m).sort(() => rnd() - 0.5).slice(0, 4);
  return { id: id++, slot, set, cls: 6, up: 15, pri: [m, TOP[m]], pre: [0, 0], sec: sec.map((c) => [c, int(Math.ceil(SUB[c] / 4), SUB[c]), 0, 0]), on: null };
};
const unit = (i) => ({ id: 900 + i, mid: i, lvl: 40, cls: 6, con: 700, atk: 750, def: 650, spd: 100 + i, res: 15, acc: 0, cr: 15, cd: 50, runes: [], artifacts: [], relics: [] });
const acctOf = (list, units) => ({ units, runes: Object.fromEntries(list.map((r) => [r.id, r])), siegeDef: {}, used: {} });
const wish = (o) => ({ name: "m", setsOpt: [], main: {}, mins: {}, stop: {}, ...o });
let bad = 0, n = 0, exact = 0, cases = 0;
const ok = (t, c, x = "") => { n++; if (!c) { bad++; console.log("ERRORE", t, x); } };

// 1) confronto col massimo assoluto
const value = (u, w, s, combat) => {
  const on = (k) => w.mins[k] && !w.stop[k];
  let v = 1;
  if (on("hp")) v *= s.hp; if (on("atk")) v *= s.atk; if (on("def")) v *= s.def; if (on("spd")) v *= combat;
  if (on("critRate") && on("critDmg")) v *= 1 + (Math.min(100, s.critRate) * s.critDmg) / 1e4; else if (on("critDmg")) v *= 1 + s.critDmg / 100;
  return v;
};
// dal 14 in poi: anche una runa Intangible per slot (una sola per mostro)
let withWild = 0, wilds = 0;
for (let k = 0; k < 34; k++) {
  const wild = k >= 14;
  const sets = pick(wild ? [["Violent", "Will"], ["Swift"], ["Fight", "Will"], ["Violent"], ["Fatal", "Blade"], ["Will"]] : [["Violent"], ["Swift"], ["Will"], [], ["Fatal", "Blade"]]), ids = sets.map((x) => SET_ID[x]), list = [];
  for (let s = 1; s <= 6; s++) for (let j = 0; j < 7; j++) list.push(rune(s, ids.length && j < 5 ? ids[j % ids.length] : pick([13, 3, 15, 8, 4, 1])));
  if (wild) for (let s = 1; s <= 6; s++) { list.splice(list.findIndex((x) => x.slot === s), 2); list.push(rune(s, 25)); }
  const u = unit(1), w = wish({ setsOpt: sets, mins: pick([{ spd: 130 }, { atk: 900, critRate: 30, critDmg: 60 }, { hp: 12000, def: 700, spd: 110 }, { atk: 900, critDmg: 60, spd: 115 }]) });
  const r = await optimizeTeam({ units: [w], owned: [u], acct: acctOf(list, [u]) });
  const b = unitBase(u), by = [1, 2, 3, 4, 5, 6].map((s) => list.filter((x) => x.slot === s).map((x) => [x, runeVec(x)]));
  let best = 0, top = false;
  const rec = (i, cur) => {
    if (i < 6) { for (const x of by[i]) { cur.push(x); rec(i + 1, cur); cur.pop(); } return; }
    let c = {}; for (const [x] of cur) c[x.set] = (c[x.set] || 0) + 1;
    if (c[25] > 1) return;
    c = fullCounts(c);
    if (sets.some((x) => (c[SET_ID[x]] || 0) < setPieces(x))) return;
    const s = sheetFast(b, cur.map((x) => x[1]), c);
    for (const m in w.mins) if (s[m] < w.mins[m]) return;
    const combat = b.spd + Math.ceil((b.spd * (25 * Math.floor((c[3] || 0) / 4) + 15)) / 100) + cur.reduce((a, x) => a + x[1].fspd, 0);
    const v = value(u, w, s, combat);
    if (v > best) { best = v; top = !!c[25]; }
  };
  rec(0, []);
  if (!best) continue;
  cases++;
  if (top) wilds++;
  if (r.units?.[0]?.runes.some((x) => x.set === "Intangible")) withWild++;
  const got = r.status === "ok" && !r.units[0].short.length ? value(u, w, r.units[0].stats, r.units[0].combat) : 0;
  if (got >= best * 0.9995) exact++;
  ok(`caso ${k}: entro il 3% dal massimo`, got >= best * 0.97, `${got} / ${best}`);
}
ok("quasi sempre il massimo esatto", exact >= cases * 0.8, `${exact}/${cases}`);
ok("Intangible: usata quando conviene", wilds > 3 && withWild >= wilds - 1, `${withWild}/${wilds}`);
{ // la regola del gioco: completa il set solo se è l'unico a cui manca un pezzo
  const sets = (...l) => setsFromRunes(l.map((n) => ({ set_id: SET_ID[n] }))).join("+"), V = "Violent", I = "Intangible", F = "Fight", W = "Will";
  ok("Intangible: 5 Fight = tre Fight", sets(F, F, F, F, F, I) === "Fight+Fight+Fight", sets(F, F, F, F, F, I));
  ok("Intangible: 3 Violent e 2 Will", sets(V, V, I, V, W, W) === "Violent+Will");
  ok("Intangible: 4 Violent e 1 Will", sets(V, V, I, V, V, W) === "Violent+Will");
  ok("Intangible: 3 Violent e 1 Will = niente", sets(V, V, I, V, W, "Rage") === "");
}

// 2) un team intero: regole
const big = [];
for (let s = 1; s <= 6; s++) for (let j = 0; j < 70; j++) big.push(rune(s, pick([13, 13, 3, 15, 8, 4, 1, 2, 16])));
const own = [unit(1), unit(2), unit(3)], acct = acctOf(big, own), ids = (r) => r.units.flatMap((u) => u.runes.map((x) => x.id));
const team = [wish({ setsOpt: ["Violent"], mins: { spd: 180 } }), wish({ mins: { hp: 15000, spd: 150 } }), wish({ mins: { atk: 1200, critRate: 40, critDmg: 80 } })];
const a = await optimizeTeam({ units: team, owned: own, acct, order: [0, 1, 2] });
ok("18 rune diverse", new Set(ids(a)).size === 18);
ok("minimi raggiunti", a.units.every((u) => !u.short.length));
ok("turni in ordine", a.turns.ok && a.units[0].combat > a.units[1].combat && a.units[1].combat > a.units[2].combat);
ok("set richiesto", a.units[0].sets.includes("Violent"));
const b = await optimizeTeam({ units: team, owned: own, acct, order: [0, 1, 2], banned: new Set(ids(a)) });
ok("rune escluse mai usate", b.status === "ok" && !ids(b).some((x) => ids(a).includes(x)));
const one = async (w) => (await optimizeTeam({ units: [wish(w)], owned: [own[0]], acct })).units[0].stats;
const dmg = { atk: 1200, critRate: 40, critDmg: 80 }, hit = (s) => s.atk * (1 + (Math.min(100, s.critRate) * s.critDmg) / 1e4);
const s0 = await one({ mins: dmg }), s1 = await one({ mins: { ...dmg, spd: 140 } }), s2 = await one({ mins: { ...dmg, spd: 140 }, stop: { spd: true } });
ok("CAP sulla SPD: rispettato il minimo, più danno", s2.spd >= 140 && hit(s2) >= hit(s1) && s1.spd >= s2.spd, JSON.stringify([s1, s2]));
ok("SPD vuota = ignorata", hit(s0) >= hit(s2) * 0.985, JSON.stringify([hit(s0), hit(s2), s0, s2]));
const miss = await optimizeTeam({ units: team, owned: [own[0], null, own[2]], acct });
ok("mostro che non hai", miss.status === "missing" && miss.missing.length === 1);
ok("set che non stanno in 6 rune", (await optimizeTeam({ units: [wish({ setsOpt: ["Violent", "Swift"] })], owned: [own[0]], acct })).tooMany === true);
// 3) set su chiunque, "o altro", turni
const shield = await optimizeTeam({ units: team, owned: own, acct, order: [0, 1, 2], teamSets: ["Shield"] });
ok("Shield su chiunque: c'è, minimi e turni rispettati", shield.status === "ok" && whoHas(["Shield"], shield.units)[0].i >= 0 && (!shield.turns || shield.turns.ok) && shield.units.every((u) => !u.short.length) && shield.units[0].sets.includes("Violent"));
const fullUp = [wish({ setsOpt: ["Violent", "Will"] }), wish({ setsOpt: ["Violent", "Will"] }), wish({ setsOpt: ["Swift", "Will"] })];
ok("nessun posto per il set: lo dice", (await optimizeTeam({ units: fullUp, owned: own, acct, teamSets: ["Shield"] })).status === "nospace");
ok("lo porta già uno: basta quello", (await optimizeTeam({ units: fullUp, owned: own, acct, teamSets: ["Will"] })).status === "ok");
const top = await one({ mins: { spd: 1 } }), need = top.spd - 2; // raggiungibile solo col set migliore per la SPD
const strict = await one({ setsOpt: ["Fatal", "Blade"], mins: { spd: need } }), loose = await one({ setsOpt: ["Fatal", "Blade"], flex: true, mins: { spd: need } });
ok("set obbligatorio resta, anche se non ci arriva", strict.spd < need);
ok("o altro: cambia set e ci arriva", loose.spd >= need, `${loose.spd} / ${need}`);
const keep = (await optimizeTeam({ units: [wish({ setsOpt: ["Violent", "Will"], flex: true, mins: { spd: 120 } })], owned: [own[0]], acct })).units[0];
ok("o altro: se il mio set ci arriva, resta", hasSets(["Violent", "Will"], keep.sets));
ok("turni: un tocco scambia", setTurn([1, 2, 3], 2, 1).join() === "3,2,1" && setTurn([1, 2, 3], 0, 1) === null && setTurn(null, 1, 1).join() === "2,1,3");
ok("turni: dal primo all'ultimo", orderOf({ turns: [2, 3, 1] }).join() === "2,0,1" && orderOf({ turns: null }) === null);
ok("team salvati coi turni vecchi", cleanTeam({ ordered: true }).turns.join() === "1,2,3" && cleanTeam({ ordered: false }).turns === null && cleanTeam({ turns: [1, 1, 3] }).turns === null);
// 4) Shield preferito su uno ma cedibile, e mai a chi ha i set obbligatori
const place = async (us) => whoHas(["Shield"], (await optimizeTeam({ units: us.map(wish), owned: own, acct, teamSets: ["Shield"] })).units)[0].i;
const V = { setsOpt: ["Violent"], mins: { spd: 130 } };
ok("preferito su uno, gli altri obbligatori: resta lì", (await place([{ setsOpt: ["Violent", "Shield"], flex: true, mins: { spd: 130 } }, V, V])) === 0);
ok("obbligatorio su uno: resta lì", (await place([{ setsOpt: ["Violent", "Shield"], mins: { spd: 130 } }, { ...V, flex: true }, {}])) === 0);
ok("nessuno lo ha: va a chi ha o altro, non agli obbligatori", (await place([V, { ...V, flex: true }, V])) === 1);
ok("tutti obbligatori ma con 2 rune libere: si usa quelle", (await place([V, V, V])) >= 0);
// 5) Chilling: la SPD dei buff a inizio battaglia conta nei turni
const chill = async (buffs) => (await optimizeTeam({ units: [{ ...wish({ mins: { spd: 120 } }), name: "Chilling", buffs }], owned: [own[0]], acct })).units[0];
const c0 = await chill(0), c2 = await chill(2);
ok("Chilling: +19,5 SPD in battaglia per buff, non sulla scheda", Math.abs(c2.combat - c0.combat - 39) < 1e-6 && c2.stats.spd === c0.stats.spd, `${c0.combat} ${c2.combat}`);
// 6) freccia ↑: prima le stats scritte, poi quella; e col set libero si completano i set da 4
const plain = await one({ mins: { spd: 120 } }), bonus = await one({ mins: { spd: 120 }, then: { hp: true } }), even = await one({ mins: { spd: 120, hp: 1 } });
ok("↑ HP: la SPD resta al massimo", bonus.spd >= plain.spd - 3, `${bonus.spd} / ${plain.spd}`);
ok("↑ HP: non meno HP di prima", bonus.hp >= plain.hp, `${bonus.hp} / ${plain.hp}`);
ok("HP=1 invece li mette alla pari", even.hp > bonus.hp && even.spd < bonus.spd);
const capped = await one({ mins: { spd: 150 }, stop: { spd: true }, then: { hp: true } });
ok("SPD col CAP e ↑ HP: tutto il resto in HP", capped.spd >= 150 && capped.hp > bonus.hp);
const swift = await one({ setsOpt: ["Swift"], mins: { spd: 120 } });
ok("set libero: trova almeno la SPD di Swift", plain.spd >= swift.spd - 1, `${plain.spd} / ${swift.spd}`);
// turni e buff: chi non ha la SPD scritta gioca attaccato, con barra e speed buff ne serve meno; CRI Rate coi buff
{
  const { makeTurns, critBonus, EVEN } = await L("teamTurns"), { tunerShape } = await L("speedTunerUnit"), { readProfile } = await L("artProfile");
  const U = [wish({ name: "A" }), wish({ name: "B" }), wish({ name: "C" })], bases = [100, 100, 100];
  const boost = tunerShape({ name: "A", com2usId: 1, baseSpeed: 100, spdBuff: true, spdBuffCd: 4, atbBoost: 30, atbBoostCd: 4, supSk: { buff: 3, all: 3 } });
  const plain = makeTurns({ units: U, ord: [0, 1, 2], bases }), help = makeTurns({ units: U, shapes: [boost], ord: [0, 1, 2], bases }), up = makeTurns({ units: U, shapes: [boost], ord: [0, 1, 2], bases, effs: [0, 40, 0] });
  const n = (t) => t.window(1, [300, null, null]);
  ok("senza aiuti serve la SPD del primo", n(plain).near > 298 && n(plain).hi < 300.1, JSON.stringify(n(plain)));
  ok("con barra e speed buff ne serve molta meno", n(help).near < 240 && n(help).near > 150, n(help).near);
  ok("SPD UP Effect: ancora meno", n(up).near < n(help).near, `${n(up).near} ${n(help).near}`);
  const cuts = (T, spd) => T.report(spd).cuts.filter((c) => c.from < spd[0] - EVEN), from = (T, spd, i) => cuts(T, spd).find((c) => c.i === i)?.from ?? Infinity;
  ok("attaccati: nessuno si infila", !cuts(help, [300, n(help).near + 1, n(help).near + 0.5]).some((c) => c.i === 1));
  // il secondo è lento: al terzo basta non farsi tagliare prima di quanto è già tagliato lui
  const slow = help.window(2, [300, 190, null]).near, tight = help.window(2, [300, n(help).near + 1, null]).near;
  ok("terzo: si ferma quando altra SPD non cambia i turni", slow < tight && Math.abs(from(help, [300, 190, slow], 2) - from(help, [300, 190, 190 - 0.6], 2)) <= 1, JSON.stringify([slow, tight, from(help, [300, 190, slow], 2), from(help, [300, 190, 189.4], 2)]));
  ok("terzo: con meno SPD si farebbe tagliare prima", from(help, [300, 190, slow - 6], 2) < from(help, [300, 190, slow], 2), JSON.stringify([from(help, [300, 190, slow - 6], 2), from(help, [300, 190, slow], 2)]));
  ok("staccati: dice da che SPD lo tagliano", (() => { const r = help.report([300, 180, 170]); return r.ok && r.cuts.length === 2 && r.cuts[0].from < 300 && r.cuts[0].from > 200; })(), JSON.stringify(help.report([300, 180, 170])));
  ok("ordine sbagliato visto", !plain.report([200, 250, 150]).ok);
  const t = await optimizeTeam({ units: [wish({ name: "A", mins: { spd: 190 } }), wish({ name: "B", mins: { atk: 1200 } }), wish({ name: "C", mins: { hp: 15000 } })], owned: own, acct, shapes: [boost], order: [0, 1, 2] });
  const far = await optimizeTeam({ units: [wish({ name: "A", mins: { spd: 190 } }), wish({ name: "B", mins: { atk: 1200, spd: 1 }, stop: { spd: true } }), wish({ name: "C", mins: { hp: 15000 } })], owned: own, acct, shapes: [boost], order: [0, 1, 2] });
  ok("SPD vuota: più vicino che con la SPD lasciata stare", t.turns.ok && t.units[1].combat > far.units[1].combat, `${t.units.map((u) => Math.round(u.combat))} / ${far.units.map((u) => Math.round(u.combat))}`);
  const P = [readProfile("1;SC;;52AS|xg1|"), readProfile("1;;;37A|64Ax|84A"), readProfile("1;;;40A|60A|90Ax;30")];
  const { trueMins } = await L("teamTurns");
  ok("CRI Rate scritto oltre il necessario: coi buff si ferma a 70", trueMins({ mins: { critRate: 85, atk: 1 } }, { pct: 30 }).critRate === 70 && trueMins({ mins: { critRate: 60 } }, { pct: 30 }).critRate === 60 && trueMins({ mins: { critRate: 85 } }, { pct: 0 }).critRate === 85);
  const cu = (cr) => [wish({ name: "A", mins: { spd: 150 } }), wish({ name: "B", mins: { atk: 1100, critRate: cr, critDmg: 90 } }), wish({ name: "C", mins: { hp: 15000 } })], go = (cr, o = {}) => optimizeTeam({ units: cu(cr), owned: own, acct, profiles: P, order: [0, 1, 2], ...o });
  const hi = await go(90), fair = await go(70), again = await go(70, { prev: fair.units.map((u) => u.runes.map((x) => x.id)) });
  ok("CRI Rate 90 col buff = come chiedere 70", hi.units[1].mins.critRate === 70 && hi.units[1].stats.critDmg === fair.units[1].stats.critDmg && hi.units[1].stats.atk === fair.units[1].stats.atk);
  ok("ricalcolo senza cambiare niente: stesse rune", ids(again).join() === ids(fair).join());
  ok("CRI Rate: +30 dal buff di chi gioca prima", critBonus(1, { profiles: P, ord: [0, 1, 2] }).pct === 30 && critBonus(1, { profiles: P, ord: [1, 0, 2] }).pct === 0);
  ok("CRI Rate: buff più bonus della sua skill, e CRIT Rate UP", critBonus(2, { profiles: P, ord: [0, 1, 2] }).pct === 60 && critBonus(1, { profiles: P, ord: [0, 1, 2], eff: 20 }).pct === 36);
}

// artefatti: elemento e tipo giusti, mai lo stesso su due, bloccati fuori, scelta a logica e scelta scritta
{
  const { autoFx, mainAuto, pickArtifacts, MAX_FX } = await L("artifacts"), { readProfile, artProfile } = await L("artProfile");
  const P = [readProfile("4;S;;56AS|51Ae|x"), readProfile("1;;;36Ae|48Axe|90Ax"), readProfile("3;;;30H|20h|")]; // dà SPD, picchia con la 3, cura con la 2
  const W = [wish({ mins: { spd: 250 } }), wish({ mins: { atk: 2000, critDmg: 150 } }), wish({ mins: { hp: 30000 } })];
  ok("a logica: SPD UP a chi corre", mainAuto(autoFx(W[0], 0, P))[0] === 206, mainAuto(autoFx(W[0], 0, P)));
  ok("a logica: CRIT DMG della skill che picchia", [402, 410].includes(mainAuto(autoFx(W[1], 1, P))[0]), mainAuto(autoFx(W[1], 1, P)));
  ok("a logica: cura sulla skill giusta", mainAuto(autoFx(W[2], 2, P)).includes(405));
  ok("senza buff di SPD niente SPD UP", !autoFx(W[1], 1, [readProfile("4;;;"), P[1], P[2]]).some(([c]) => c === 206));
  const arts = {}, fxAll = [206, 226, 214, 219, 222, 300, 402, 405, 410, 218];
  for (let k = 1; k <= 400; k++) { const t = 1 + (k % 2), fx = fxAll.filter((c) => (t === 1 ? c < 400 : c < 300 || c >= 400)).sort(() => rnd() - 0.5).slice(0, 4); arts[k] = { id: k, t, k: k % 23 ? int(1, t === 1 ? 5 : 4) : 98, m: pick([100, 101, 102]), v: 0, s: fx.map((c) => [c, int(4, 25)]), up: 15, on: null }; arts[k].v = arts[k].m === 100 ? 1500 : 100; }
  const own = [1, 3, 5].map((el, i) => ({ ...unit(i), el, arts: [] })), ac = { arts, units: own };
  const fits = (r) => r.every((l, i) => l.every((a, k) => a && a.t === k + 1 && (a.k === 98 || a.k === (k ? P[i].style : own[i].el))));
  const r1 = pickArtifacts({ units: W, owned: own, profiles: P, acct: ac, gain: () => 0 }), ids1 = r1.flat().map((a) => a.id);
  ok("artefatti adatti e tutti diversi", fits(r1) && new Set(ids1).size === 6);
  const r2 = pickArtifacts({ units: W, owned: own, profiles: P, acct: ac, banned: new Set(ids1), gain: () => 0 });
  ok("artefatti bloccati non usati", fits(r2) && !r2.flat().some((a) => ids1.includes(a.id)));
  const r3 = pickArtifacts({ units: W.map((w, i) => (i ? w : { ...w, art: { left: "ATK", right: null, fx: [218] } })), owned: own, profiles: P, acct: ac, gain: () => 0 });
  const top = Math.max(...Object.values(arts).filter((a) => a.t === 1 && a.m === 101 && (a.k === 1 || a.k === 98)).map((a) => a.s.find((e) => e[0] === 218)?.[1] || 0));
  ok("effetto e main scritti comandano", r3[0][0].m === 101 && (r3[0][0].s.find((e) => e[0] === 218)?.[1] || 0) >= top * 0.8, JSON.stringify(r3[0][0]));
  const { mainsWanted } = await L("artifacts"), mainOf = (r, i) => r[i].map((x) => x.m);
  ok("main: ATK su chi chiede ATK, HP su chi chiede HP, anche con effetti peggiori", mainOf(r1, 1).every((m) => m === 101) && mainOf(r1, 2).every((m) => m === 100), JSON.stringify(r1.map((l) => l.map((x) => x.m))));
  ok("main: ATK solo se chiedo ATK", mainsWanted(wish({ then: { hp: true, critRate: true, critDmg: true } })).join() === "HP" && mainsWanted(wish({ mins: { critDmg: 150 } })).join() === "HP" && mainsWanted(wish({ then: { atk: true, critDmg: true } })).join() === "ATK");
  const c = cleanTeam({ units: [{ name: "A", art: { left: "HP", right: "boh", fx: [206, 206, 999, "226"] } }, {}, {}] }).units[0].art;
  ok("artefatti puliti al salvataggio", c.left === "HP" && c.right === null && c.fx.join() === "206,226" && MAX_FX === 6);
  ok("carta del mostro dalle skill", artProfile("Attack", [{ slot: 2, description: "Increases the Attack Speed of all allies.", effects: [{ effect: { name: "Increase ATK SPD", type: "Buff" }, aoe: true }], aoe: true }, { slot: 1, description: "Attacks.", multiplier_formula: "{ATK}*(8 - 2*{Target Current HP %})", hits: 1, effects: [] }]) === "1;S;;66A|x", artProfile("Attack", []));
}

// squadre farming: preset o quello che hanno addosso, senza Arena, gilda e Siege
{
  const { compactAccount, farmGear } = await L("runeOptimizer");
  const R = (id) => ({ rune_id: id, set_id: 3, slot_no: 1, class: 6, upgrade_curr: 15, pri_eff: [3, 160], prefix_eff: [0, 0], sec_eff: [], occupied_type: 1, occupied_id: 1 }), A = (rid) => ({ rid, type: 1, attribute: 1, pri_effect: [100, 1500], sec_effects: [] });
  const raw = { unit_list: [{ unit_id: 1, unit_master_id: 5, runes: [R(11), R(12)], artifacts: [A(91)] }, { unit_id: 2, unit_master_id: 6, runes: [R(21)], artifacts: [] }], runes: [R(31), R(32), R(41)], artifacts: [A(92)],
    deck_list: [{ deck_type: 22, unit_id_list: [1], equip: [{ unit_id: 1, rune_id_list: [41], artifact_id_list: [] }] }, { deck_type: 6, unit_id_list: [1, 2, 0], equip: [{ unit_id: 1, rune_id_list: [31, 32, 999], artifact_id_list: [92] }] }, { deck_type: 1, unit_id_list: [1], equip: [] }] };
  const g = farmGear(compactAccount(raw));
  ok("farming: preset più quello addosso a chi non ce l'ha", g.ids.sort().join() === "21,31,32" && g.arts.join() === "92", JSON.stringify(g));
  ok("farming: account salvato prima = da aggiornare", farmGear({ units: [], runes: {} }) === null);
}

// relic: solo il main, la più alta per quello che chiedo, la stessa anche su più mostri
{
  const { readSaved } = await L("teamOptimizer"), R = (m, v) => [{ pri_effect: [m, v] }];
  const mine = own.map((u, i) => ({ ...u, relics: i ? [] : R(101, 9) })), ac = { ...acct, units: [...mine, { ...unit(7), relics: R(100, 12) }, { ...unit(8), relics: R(100, 5) }], relics: [[102, 13], [100, 3]] };
  const U = [wish({ then: { hp: true, critDmg: true }, mins: { spd: 150 }, stop: { spd: true } }), wish({ mins: { hp: 15000 } }), wish({ then: { atk: true } })], r = await optimizeTeam({ units: U, owned: mine, acct: ac });
  const says = r.units.map((u) => `${u.relic.main}${u.relic.v}${u.relic.already ? "v" : ""}`).join();
  ok("relic: HP a chi chiede HP, ATK a chi chiede ATK", says === "HP12,HP12,ATK9", says);
  const again = readSaved({ units: U, owned: mine, acct: ac, runeIds: r.units.map((u) => u.runes.map((x) => x.id)), relics: cleanTeam({ units: U, result: { runes: r.units.map((u) => u.runes.map((x) => x.id)), units: r.units } }).result.units.map((u) => u.relic) });
  ok("relic: riaperto, stesse stats", JSON.stringify(again.map((u) => u.stats)) === JSON.stringify(r.units.map((u) => u.stats)), JSON.stringify([again[0].stats, r.units[0].stats]));
  const bare = readSaved({ units: U, owned: mine, acct: ac, runeIds: r.units.map((u) => u.runes.map((x) => x.id)) });
  ok("relic: HP +12% nel conto", Math.abs(r.units[1].stats.hp - bare[1].stats.hp - mine[1].con * 15 * 0.12) <= 1, `${r.units[1].stats.hp} ${bare[1].stats.hp}`);
  const own1 = await optimizeTeam({ units: [wish({ then: { atk: true } })], owned: [mine[0]], acct: ac });
  ok("relic: già addosso = spunta", own1.units[0].relic.already === true && own1.units[0].relic.main === "ATK");
  const twin = await optimizeTeam({ units: [wish({ then: { atk: true } })], owned: [mine[0]], acct: { ...ac, units: [...ac.units, { ...mine[0], id: 999, relics: R(100, 12) }] } });
  ok("relic: due copie con relic diverse = niente spunta", twin.units[0].relic.main === "ATK" && twin.units[0].relic.already === false);
  const top = (await optimizeTeam({ units: [wish({ mins: { atk: 900, def: 1 } })], owned: [mine[1]], acct: ac })).units[0], hard = (await optimizeTeam({ units: [wish({ mins: { atk: 900, def: 9000 } })], owned: [mine[1]], acct: ac })).units[0];
  ok("relic: se manca un minimo, va lì", hard.relic.main === "DEF", JSON.stringify([top.relic, hard.relic]));
  ok("relic: chi non ne ha, niente", (await optimizeTeam({ units: [wish({})], owned: [own[0]], acct })).units[0].relic === null);
}

// la regola dei turni: sempre in ordine e attaccati; veloci solo se una SPD è scritta, anche su uno solo
{
  const { EVEN } = await L("teamTurns"), hit = { then: { atk: true, critDmg: true } }, hp = { then: { hp: true } }, go = (units, order = [0, 1, 2]) => optimizeTeam({ units: units.map(wish), owned: own, acct, order });
  const near = (r) => r.turns.ok && !r.turns.cuts.some((c) => c.from < r.units[0].combat - EVEN);
  const slow = await go([hp, hp, hit]), fast = await go([{ ...hp, mins: { spd: 190 }, stop: { spd: true } }, hp, hit]), third = await go([hp, hp, { ...hit, mins: { spd: 170 }, stop: { spd: true } }]), off = await go([hp, hp, hit], null);
  const say = (r) => JSON.stringify([r.units.map((u) => u.stats.spd), r.turns]);
  ok("turni: nessuna SPD scritta = attaccati ma non di corsa", near(slow) && slow.units[0].stats.spd < fast.units[0].stats.spd, say(slow));
  ok("turni: SPD solo sul primo, gli altri si accordano", near(fast) && fast.units[0].stats.spd >= 190, say(fast));
  ok("turni: SPD solo sul terzo, gli altri si accordano", near(third) && third.units[2].stats.spd >= 170, say(third));
  ok("turni spenti: la SPD non conta", !off.turns && off.units[0].stats.hp >= slow.units[0].stats.hp, `${off.units[0].stats.hp} ${slow.units[0].stats.hp}`);
  // un punto di SPD vale circa il 4% delle stats chieste: col minimo di SPD scritto più alto non si deve poter fare molto meglio
  const r = await go([{ mins: { spd: 190 }, stop: { spd: true } }, hp, hit]), dmg = (u) => u.stats.atk * (1 + u.stats.critDmg * Math.min(100, u.stats.critRate) / 1e4), hard = await go([{ mins: { spd: 190 }, stop: { spd: true } }, hp, { ...hit, mins: { spd: r.units[2].stats.spd + 3 } }]);
  ok("turni: si cede SPD solo per un guadagno vero", near(r) || dmg(r.units[2]) >= dmg(hard.units[2]) * 1.04, say(r));
}

// deck pubblici: stessa regola, con i turni veri
{
  const { optimizeDeck } = await L("runeOptimizer"), { makeTurns } = await L("teamTurns"), names = ["A", "B", "C"], U = names.map((name) => wish({ name }));
  const T = { ...makeTurns({ units: U, ord: [0, 1, 2], bases: own.map((u) => u.spd) }), head: [0, 0, 0] }, lvl = (acc, opt) => ({ lvl: "range", acc, opt });
  const req = { units: [{ setsOpt: [], stats: { spd: { lvl: "red", min: 180 } } }, { setsOpt: [], stats: { hp: lvl(11000, 30000) } }, { setsOpt: [], stats: { atk: lvl(900, 4000) } }] };
  const go = (turns) => optimizeDeck({ deckUnits: U, req, acct, idsByName: new Map(names.map((x, i) => [x, [own[i].mid]])), normalize: (x) => x, turnOrder: [0, 1, 2], leadSpd: [0, 0, 0], turns });
  const cut = (r) => Math.min(...T.report(r.units.map((u) => u.combat)).cuts.map((c) => c.from), r.units[0].combat), a = go(null), b = go(T);
  ok("deck pubblici: turni più attaccati, ordine giusto", cut(b) > cut(a) && b.orderInfo.ok && T.report(b.units.map((u) => u.combat)).ok, `${cut(a)} ${cut(b)}`);
  ok("deck pubblici: le stats restano almeno accettabili", b.units[1].stats.hp >= 11000 && b.units[2].stats.atk >= 900 && b.units[0].stats.spd >= 180, JSON.stringify(b.units.map((u) => u.stats)));
}

// buff del team: su tutti e tre, anche su chi gioca prima di chi lo dà
{
  const { buffsOn } = await L("teamTurns"), { readProfile } = await L("artProfile"), P = ["2;;;30D|", "3;SC;;|", "1;;A;40A|;20"].map(readProfile), see = (i, ord) => buffsOn(i, { profiles: P, ord, fx: (c) => (c.includes(206) && i === 0 ? 22 : 0) });
  const a = see(0, [0, 1, 2]), b = see(2, [1, 0, 2]);
  ok("buff: CRI Rate e SPD su tutti", [0, 1, 2].every((i) => see(i, [1, 0, 2]).C.pct === 30 && see(i, [1, 0, 2]).S), JSON.stringify([a, b]));
  ok("buff: SPD UP Effect suo, e chi gioca prima lo ha dal 2° turno", a.S.pct === 36 && a.C.late && !b.C.late && b.S.pct === 30);
  ok("buff: il suo ATK resta a lui, e le sue passive", b.A.pct === 50 && !a.A && b.own === 20);
}

// grind: solo sulle stats che servono, mai sotto quello che c'è, e il calcolo non peggiora
{
  const { ground, grindCodes, toGrind } = await L("grinds"), { readSaved } = await L("teamOptimizer");
  const r = { cls: 6, sec: [[8, 20, 0, 3], [2, 12, 0, 0], [4, 10, 0, 10], [9, 6, 0, 0]] };
  const g = ground(r, grindCodes(wish({ mins: { spd: 200, atk: 1500 } }), false));
  ok("grind: SPD sì, HP e CRI no, chi è già al massimo resta", JSON.stringify(g.sec) === JSON.stringify([[8, 20, 0, 5, 3], [2, 12, 0, 0], [4, 10, 0, 10], [9, 6, 0, 0]]) && toGrind(g) === 1, JSON.stringify(g.sec));
  ok("grind: rune antiche più alte", ground({ ...r, cls: 16 }, new Set([8])).sec[0][3] === 6);
  ok("grind: SPD vuota ma attaccato nei turni = conta", grindCodes(wish({ mins: { atk: 1500 } }), true).has(8) && !grindCodes(wish({ mins: { atk: 1500 } }), false).has(8));
  const U = [wish({ mins: { spd: 120 } })], base = await optimizeTeam({ units: U, owned: [own[0]], acct }), more = await optimizeTeam({ units: U, owned: [own[0]], acct, grind: true });
  ok("grind: SPD più alta che senza", more.units[0].stats.spd > base.units[0].stats.spd, `${more.units[0].stats.spd} / ${base.units[0].stats.spd}`);
  const back = readSaved({ units: U, owned: [own[0]], acct, runeIds: more.units.map((u) => u.runes.map((x) => x.id)), grind: true });
  ok("grind: riaperto, stesse stats", back[0].stats.spd === more.units[0].stats.spd);
}

console.log(`ottimizzatore team: ${n - bad} ok, ${bad} errori (massimo esatto ${exact}/${cases})`);
if (bad) process.exit(1);
