// Controllo delle skill per lo Speed Tuner (Flora, 26/12/2026): per ogni
// frase di una skill che parla di barra, speed o stun si scrive cosa ha
// capito il tool. Così si vedono subito le frasi lette male o non simulate,
// senza controllare 1.500 mostri a mano. Funzioni pure, nessuna rete.
import { atbFromDesc, hostileFromDesc } from "./skillFlags";

const ALLY = "(?:all\\s+)?(?:your\\s+)?(?:ally|allies|ally monsters|allied monsters)";
const RELEVANT = /Attack Bar|Attack Speed|\bstun/i;

// Stato di una frase: ok = capita e simulata; cond = capita ma a condizione
// (parte spenta nel tool); nosim = capita ma il tool non la simula;
// warn = parla di barra/speed/stun ma il tool non ha capito niente.
export function auditSkill(skill) {
  const desc = String(skill?.description || "");
  const passive = !!skill?.passive;
  const out = [];
  for (const raw of desc.split(/(?<=[.!])\s+/)) {
    const t = raw.trim();
    if (!t || !RELEVANT.test(t)) continue;
    const k = []; // [testo, stato]
    const a = atbFromDesc(t);
    for (const x of a.all) k.push([`barra +${x.pct}% a tutti${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const x of a.one) k.push([`barra +${x.pct}% a un alleato${x.rule === "highest" ? " (barra più alta)" : x.rule === "lowest" ? " (barra più bassa)" : ""}${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const h of hostileFromDesc(t)) {
      const ch = h.chance < 100 ? ` ${h.chance}%` : "";
      k.push([h.kind === "atb" ? `pushback −${h.pct}%${h.aoe ? " a tutti" : ""}${ch}` : `stun ${h.turns} turno${h.aoe ? " a tutti" : ""}${ch}`, h.cond ? "cond" : "ok"]);
    }
    if (new RegExp(`(?:increase|grant)s?\\s+(?:the\\s+)?Attack Speed\\s+of\\s+${ALLY}`, "i").test(t)) k.push(["speed buff alla squadra", "ok"]);
    if (/increases?\s+your\s+Attack Speed\s+for\s+\d+\s+turns?/i.test(t)) k.push(["speed buff a sé", /\bif\s+you\s+(?:get|are)|when\s+you\s+(?:get|are)\s+(?:attacked|hit)/i.test(t) ? "cond" : "ok"]);
    if (/attacks?\s+\d+\s+more\s+times[^.]*?Attack Speed\s+by\s+\d+\s+each|Attack Speed\s+by\s+\d+%,\s+up\s+to\s+\d+%,\s+whenever|Attack Speed\s+is\s+increased\s+by\s+\d+%,\s+up\s+to|Attack Speed\s+increases\s+by\s+\d+%\s+for\s+each\s+time/i.test(t)) k.push(["speed che si accumula", "ok"]);
    if (/ignor\w*\s[^.]*Defense[^.]*difference[^.]*Attack Speed/i.test(t)) k.push(["DEF ignorata per speed", "ok"]);
    // Cose capite ma che il tool non simula (per sapere cosa manca).
    if (/\b(?:decreas|reduc|slow)\w*\s+(?:the\s+)?(?:enemy's\s+|target's\s+|their\s+)?Attack Speed/i.test(t)) k.push(["slow (non simulato)", "nosim"]);
    if (/\b(?:increas|fill|recover)\w*\s+(?:your|its own|this monster's)\s+Attack Bar|\byour Attack Bar\s+(?:is|will be)\s+(?:increased|filled)/i.test(t)) k.push(["barra a sé (non simulata)", "nosim"]);
    if (/\b(?:absorb|steal)\w*\s+[^.]*Attack Bar/i.test(t)) k.push(["ruba barra (non simulato)", "nosim"]);
    if (/\b(?:Attack Speed|Attack Bar)\b[^.]*\bcan(?:no|')t be (?:increased|decreased)|immun\w*[^.]*Attack Bar|Attack Bar[^.]*can(?:no|')t be/i.test(t)) k.push(["blocco barra/speed (non simulato)", "nosim"]);
    // Passiva: barra e speed buff di squadra dipendono da eventi non simulati.
    if (passive) for (const x of k) if (x[1] === "ok" && /barra \+|speed buff alla squadra|pushback|stun/.test(x[0])) { x[0] += " — passiva, non simulata"; x[1] = "nosim"; }
    const st = !k.length ? "warn" : k.some((x) => x[1] === "nosim") ? "nosim" : k.some((x) => x[1] === "cond") ? "cond" : "ok";
    out.push({ t, k: k.map((x) => x[0]), s: st });
  }
  return out;
}

const RANK = { ok: 0, cond: 1, nosim: 2, warn: 3 };
// Stato del mostro = il peggiore delle sue frasi.
export function worst(list) {
  return list.reduce((a, x) => (RANK[x.s] > RANK[a] ? x.s : a), "ok");
}
