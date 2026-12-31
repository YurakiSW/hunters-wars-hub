// Il controllo skill deve accorgersi degli errori: si rimettono apposta bug già
// visti (Dova, Kovarci, Fern...) e deve segnalarli; senza bug non deve dire niente.
//   node scripts/test-skill-check.mjs
import { readFileSync, writeFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
const lib = join(dirname(fileURLToPath(import.meta.url)), "../lib");
async function load(file, from, to) {
  const tmp = mkdtempSync(join(tmpdir(), "sm-"));
  for (const f of readdirSync(lib).filter((x) => x.endsWith(".js"))) {
    let s = readFileSync(join(lib, f), "utf8");
    if (f === file) { if (!s.includes(from)) throw new Error("bug di prova non applicabile: " + from); s = s.replace(from, to); }
    writeFileSync(join(tmp, f.replace(/\.js$/, ".mjs")), s.replace(/from\s+"\.\/([\w-]+)"/g, 'from "./$1.mjs"'));
  }
  load.dir = tmp;
  return (await import(pathToFileURL(join(tmp, "skillCheck.mjs")).href)).checkMonster;
}
const SPD = [{ name: "Increase Attack Speed", self_effect: false }];
const M = {
  Dova: [{ cooltime: null, description: "Attacks the target and increases the Attack Bar of the ally with the lowest Attack Bar by 15%." }, { cooltime: 5, description: "Fills up an ally's Attack Bar to the MAX and increases the target's Attack Speed for 2 turns.", effects: SPD }],
  Kovarci: [{ cooltime: 6, description: "Increases the Attack Power of all allies and grants immunity for 3 turns each. Additionally, increases their Attack Bar by 20%." }],
  "Wind Fern": [{ cooltime: 6, passive: true, description: "When an ally (including yourself) takes fatal damage from an attack, offsets the damage, and then grants Invincible on the ally target for 1 turn. Afterwards, increases your Attack Speed for 2 turns and increases your Attack Bar by 50%. [Automatic Effect]" }],
  Bernard: [{ cooltime: 5, level_progress_description: ["Cooltime Turn -1"], description: "Increases the Attack Bar of all allies by 30%, and also increases their Attack Speed for 2 turns.", effects: SPD }],
  Adriana: [{ cooltime: 5, description: "Grants Increase Attack Power, Increase Attack Speed, and Immunity on all allies for 2 turns.", effects: SPD }],
  Hongyeon: [{ cooltime: 5, description: "Plays a song that increases the Attack Bar of all allies, excluding yourself, by 15% each and then recovers the HP of the ally that gets a turn by 15% each and increases the Attack Power for 1 turn until the next turn starts." }],
  "Bernard 2A": [{ cooltime: 3, level_progress_description: ["Attack Bar Recovery +5%", "Attack Bar Recovery +10%"], description: "Increases the Attack Bar of all allies by 30%, and also increases their Attack Speed for 2 turns.", effects: SPD }],
  Camaryn: [{ cooltime: 4, level_progress_description: ["Effect Rate +10%"], description: "Attacks all enemies, decreasing their Attack Speed for 2 turns with an 80% chance on each target.", effects: [{ name: "Decrease ATK SPD" }] }],
  Johanna: [{ cooltime: 5, description: "Attacks all enemies 3 times. Each hit stuns them for 1 turn with a 70% chance.", effects: [{ name: "Stun" }] }],
  Eluin: [{ cooltime: 3, description: "Attacks an enemy, stunning it for 1 turn with an 80% chance.", effects: [{ name: "Stun" }] }],
  Giselle: [{ cooltime: 3, description: "Increases your Defense for 3 turns and becomes immune to harmful effects for 3 turns. Instantly recovers a turn afterwards.", effects: [{ name: "Immunity", self_effect: true }, { name: "Additional Turn", self_effect: true }] }],
  Ariana: [{ cooltime: 4, description: "Grants Endure and Immunity on the ally target for 2 turns and resets the cooldown time.", effects: [{ name: "Immunity" }] }],
  Elenoa: [{ cooltime: 7, description: "Sacrifices 10% of an ally target's HP to grant a turn instantly to the target. Decreases the skill cooldown of all allies by 2 turns.", effects: [{ name: "Additional Turn" }] }],
  Dona: [{ cooltime: 4, description: "Removes all harmful effects on all allies and increases the attack gauge by at least 15%.", effects: [{ name: "Increase ATB", aoe: true }] }],
  Leo: [{ passive: true, description: "The attack speed of all enemies and allies is limited to your attack speed." }],
  Kacey: [{ cooltime: 4, description: "Attacks all enemies, decreasing their Attack Speed and Defense for 2 turns." }],
};
let ko = 0;
const t = (n, c, x = "") => { console.log(`  ${c ? "ok  " : "FALLITO"} ${n}${c ? "" : " -> " + x}`); if (!c) ko++; };
const good = await load();
for (const [n, sk] of Object.entries(M)) { const r = good(n, sk); t(`${n}: nessuna segnalazione`, !r.issues.length, JSON.stringify(r.issues)); }
// Skill-up della barra sulla carta (31/12/2026): le 2A partono dal valore scritto nella skill.
const { tunerShape, unitFromShape } = await import(pathToFileURL(join(load.dir, "speedTunerUnit.mjs")).href);
const bar = (rec, u = {}) => unitFromShape(tunerShape(rec), { name: rec.name, ...u }).support?.atbAll;
const B2 = { com2usId: 11533, name: "Bernard 2A", awaken: 2, atbBoost: 34.5 };
t("Bernard 2A: 30% di partenza, 31,5% con uno, 34,5% con due skill-up", bar(B2) === 30 && bar(B2, { barLv: { all: 1 } }) === 31.5 && bar(B2, { barLv: { all: 2 } }) === 34.5 && bar(B2, { barLv: { all: 9 } }) === 34.5);
t("Conrad (non 2A): resta a skill maxata", bar({ com2usId: 16214, name: "Conrad", awaken: 1, atbBoost: 23, barUps: { all: { b: 20, u: [5, 5, 5] } } }) === 23);
t("mostro senza skill-up della barra: non cambia", bar({ com2usId: 1, name: "X", awaken: 1, atbBoost: 15 }) === 15);
const BUGS = [
  ["Dova", "buff a tutta la squadra (31/12)", "skillFlags.js", "if (oneSpd && (spdEff", "if (spdEff) out.spdBuff = true; else if (oneSpd && (spdEff"],
  ["Dova", "buff all'alleato perso", "speedTunerUnit.js", "oneBuff: m.ob || null", "oneBuff: null"],
  ["Kovarci", "barra a uno invece che a tutti", "skillFlags.js", "|| prevAll)", ")"],
  ["Wind Fern", "speed buff sempre acceso", "skillFlags.js", "if (passive && afterEvent(sentsSB, iS)) continue;", ""],
  ["Bernard", "barra solo a uno nella timeline", "speedTunerCalc.js", 'sp.atbAllNoSelf ? mates : [actor, ...mates]', '[actor, ...mates.slice(0, 1)]'],
  ["Bernard", "ricarica sbagliata", "skillFlags.js", "Math.max(1, skill.cooltime - cdUps)", "skill.cooltime"],
  ["Bernard", "barra di squadra non data a chi la lancia (31/12)", "speedTunerCalc.js", "sp.atbAllNoSelf ? mates : [actor, ...mates]", "mates"],
  ["Hongyeon", "barra data anche a chi è escluso", "speedTunerCalc.js", "sp.atbAllNoSelf ? mates : [actor, ...mates]", "[actor, ...mates]"],
  ["Bernard 2A", "potenziamenti della barra ignorati", "speedTunerUnit.js", "steps.slice(0, lv)", "steps.slice(0, 0)"],
  ["Camaryn", "potenziamenti della probabilità ignorati", "skillFlags.js", "rateUp: sum(/Effect Rate/i)", "rateUp: 0"],
  ["Johanna", "stun a uno invece che a tutti", "skillFlags.js", "return i > 0 ? aoeAt(sents, i - 1) : false;", "return false;"],
  ["Eluin", "\"stunning\" non letto", "skillFlags.js", "|\\bstunning\\s+(?:the|all|each|them|it|an?)\\b", ""],
  ["Giselle", "turno extra che riempie solo la barra", "speedTunerCalc.js", "if (own.extra) actor.extraTurn = true;", ""],
  ["Ariana", "immunità data a tutti", "speedTunerCalc.js", 'im.who === "one"\n', 'im.who === "nessuno"\n'],
  ["Elenoa", "turno regalato ignorato", "skillFlags.js", "if (at) {", "if (false) {"],
  ["Dona", "\"attack gauge\" non letto", "skillFlags.js", '.replace(/\\battack\\s+gauge\\b/gi, "Attack Bar")', ""],
  ["Adriana", "immunità persa", "speedTunerUnit.js", "imm: m.im || null,", "imm: null,"],
  ["Leo", "limite di speed perso", "skillFlags.js", "out.spdCap = true;\n  // Danno", ";\n  // Danno"],
  ["Kacey", "slow perso", "skillFlags.js", "|| slowAnyForm(sent)", ""],
];
for (const [n, why, f, a, b] of BUGS) {
  const bad = await load(f, a, b);
  t(`si accorge del bug: ${n}, ${why}`, (n === "Leo" ? bad("Dragon X", M[n]) : bad(n, M[n])).issues.length > 0);
}
console.log(ko ? `${ko} falliti` : "tutto ok"); process.exit(ko ? 1 : 0);
