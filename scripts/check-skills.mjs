// Controllo completo delle skill fuori dal sito (Flora, 31/12/2026).
//   node scripts/check-skills.mjs <file.json> [out.json]
//   COMPILATO=<cartella col sito buildato> node scripts/check-skills.mjs ...
//     -> prova il codice dopo il compilatore di Next, come gira online (31/12/2026:
//        una regex montata a pezzi funzionava qui e online no).
// file.json = "⬇ Skill di tutti i mostri" dall'Admin. Fa lo stesso controllo
// della sync (lib/skillCheck.js) e scrive l'elenco dei mostri da sistemare.
import { readFileSync, writeFileSync, mkdtempSync, readdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const tmp = mkdtempSync(join(tmpdir(), "sc-"));
const libDir = process.env.LIB || join(here, "../lib");
let mini = (x) => x;
if (process.env.COMPILATO) {
  const { createRequire } = await import("node:module");
  const swc = createRequire(join(process.env.COMPILATO, "package.json"))("next/dist/build/swc");
  await swc.loadBindings();
  mini = async (x) => (await swc.minify(x, { module: true, compress: { ecma: 5, comparisons: false, inline: 2, passes: 1 }, mangle: true, format: { ecma: 5, ascii_only: true, comments: false } })).code;
}
for (const f of readdirSync(libDir).filter((x) => x.endsWith(".js"))) {
  const src = readFileSync(join(libDir, f), "utf8").replace(/from\s+"\.\/([\w-]+)"/g, 'from "./$1.mjs"');
  writeFileSync(join(tmp, f.replace(/\.js$/, ".mjs")), await mini(src));
}
const L = (n) => import(pathToFileURL(join(tmp, n + ".mjs")).href);
const { flagsFromSkill, mergeFlags } = await L("skillFlags");
const { advEventsFromSkill, mergeAdvEvents } = await L("skillAudit");
const { fieldsFromFlags } = await L("speedTunerUnit");
const { checkMonster } = await L("skillCheck");

const data = JSON.parse(readFileSync(process.argv[2], "utf8"));
// Formato vecchio: "cd P testo"; nuovo: oggetti skill interi (con effetti).
const toSkill = (x) => {
  if (typeof x !== "string") return x;
  const r = x.match(/^(\d*) (P?) ([\s\S]*)$/);
  return { cooltime: r[1] ? Number(r[1]) : null, passive: !!r[2], description: r[3] };
};
const out = [];
let n = 0;
for (const m of data.monsters) {
  if (/ \(ID \d+\)$/.test(m.n)) continue;
  n++;
  const skills = (m.sk || m.s || []).map(toSkill);
  const r = checkMonster(m.n, skills);
  if (r.issues.length) out.push({ n: m.n, issues: r.issues });
}
const byType = {};
for (const x of out) for (const i of x.issues) byType[i.t] = (byType[i.t] || 0) + 1;
console.log(`${n} mostri, ${out.length} da sistemare`, byType);
if (process.argv[3]) writeFileSync(process.argv[3], JSON.stringify(out, null, 1));
