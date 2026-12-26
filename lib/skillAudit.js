// Controllo delle skill per lo Speed Tuner (Flora, 26/12/2026): SOLO quello
// che cambia l'ordine dei turni, cioè barra d'attacco e speed. Niente stun,
// niente danni "in base alla speed". Per ogni frase si scrive cosa ha capito
// il tool; si salvano solo quelle da guardare. Funzioni pure, nessuna rete.
import { atbFromDesc, hostileFromDesc, spdBuffAllyIn } from "./skillFlags";

const SPLIT = /(?<=[.!])\s+/;
// Frasi che citano la speed solo per i danni / la DEF ignorata: non toccano i turni.
const ONLY_DAMAGE = /(?:damage|Defense|DMG)[^.]*(?:according to|in proportion to|proportional to|proportionate to|based on|depending on|difference)[^.]*Attack Speed|Attack Speed[^.]*(?:is\s+)?(?:applied|reflected)\s+(?:to|in)\s+(?:the\s+)?damage/i;

// Stato: ok = capita e simulata; cond = capita, a condizione (spenta nel
// tool); nosim = capita ma il tool non la simula; warn = barra/speed citata
// ma il tool non ha capito cosa fa.
export function auditSkill(skill) {
  const desc = String(skill?.description || "");
  const passive = !!skill?.passive;
  const out = [];
  for (const raw of desc.split(SPLIT)) {
    const t = raw.trim();
    if (!t || !/Attack Bar|Attack Speed/i.test(t)) continue;
    if (!/Attack Bar/i.test(t) && ONLY_DAMAGE.test(t)) continue;
    const k = [];
    const a = atbFromDesc(t);
    for (const x of a.all) k.push([`barra +${x.pct}% a tutti${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const x of a.one) k.push([`barra +${x.pct}% a un alleato${x.rule === "highest" ? " (barra più alta)" : x.rule === "lowest" ? " (barra più bassa)" : ""}${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const h of hostileFromDesc(t)) if (h.kind === "atb") k.push([`pushback −${h.pct}%${h.aoe ? " a tutti" : ""}${h.chance < 100 ? ` ${h.chance}%` : ""}`, h.cond ? "cond" : "ok"]);
    if (spdBuffAllyIn(t)) k.push(["speed buff alla squadra", "ok"]);
    if (/increases?\s+your\s+Attack Speed\s+for\s+\d+\s+turns?/i.test(t)) k.push(["speed buff a sé", /\bif\b|\bwhen\b/i.test(t) ? "cond" : "ok"]);
    if (/attacks?\s+\d+\s+more\s+times[^.]*?Attack Speed\s+by\s+\d+\s+each|Attack Speed\s+by\s+\d+%,\s+up\s+to\s+\d+%,\s+whenever|Attack Speed\s+is\s+increased\s+by\s+\d+%,\s+up\s+to|Attack Speed\s+increases\s+by\s+\d+%\s+for\s+each\s+time/i.test(t)) k.push(["speed che si accumula", "ok"]);
    if (/ignor\w*\s[^.]*Defense[^.]*difference[^.]*Attack Speed/i.test(t)) k.push(["DEF ignorata per speed", "ok"]);
    // Speed propria che cambia in uno stato o a condizione (Aegir in Berserk...).
    if (!k.length && /(?:your\s+|own\s+|its\s+|the\s+)?Attack Speed\s+(?:is\s+|will\s+be\s+)?(?:increased|increases|decreased|decreases|goes up|rises)/i.test(t) && !spdBuffAllyIn(t) && !/(?:decreas|reduc)\w*\s+(?:the\s+)?(?:enemy's\s+|target's\s+|their\s+|its\s+)?Attack Speed/i.test(t)) k.push(["speed propria a condizione (non simulata)", "nosim"]);
    // Capite ma non simulate.
    if (/\b(?:decreas|reduc|slow)\w*\s+(?:the\s+)?(?:enemy's\s+|target's\s+|their\s+|its\s+|enemies'\s+)?Attack Speed|Decrease(?:d)?\s+Attack Speed/i.test(t)) k.push(["slow (non simulato)", "nosim"]);
    if (/\b(?:increas|fill|recover)\w*\s+(?:your|its own|this monster's)\s+Attack Bar|\byour Attack Bar\s+(?:is|will be|gets)\s+(?:increased|filled|recovered)|\bfills?\s+up\s+your\s+Attack Bar/i.test(t)) k.push(["barra a sé (non simulata)", "nosim"]);
    if (/\b(?:absorb|steal)\w*\s+[^.]*Attack Bar|Attack Bar[^.]*\b(?:absorb|steal)/i.test(t)) k.push(["ruba barra (non simulato)", "nosim"]);
    if (/\b(?:Attack Speed|Attack Bar)\b[^.]*\bcan(?:no|')t be\b|immun\w*[^.]*Attack Bar|\bunable to\b[^.]*Attack Bar/i.test(t)) k.push(["blocco barra/speed (non simulato)", "nosim"]);
    if (/\bAttack Bar\b[^.]*\b(?:decreas|reduc)/i.test(t) && !k.some((x) => /pushback/.test(x[0])) && /enem|target/i.test(t)) k.push(["pushback a condizione o particolare (non simulato)", "nosim"]);
    // Passiva: barra e speed buff di squadra dipendono da eventi non simulati.
    if (passive) for (const x of k) if (x[1] === "ok" && /barra \+|speed buff alla squadra|pushback/.test(x[0])) { x[0] += " — passiva, non simulata"; x[1] = "nosim"; }
    const st = !k.length ? "warn" : k.some((x) => x[1] === "nosim") ? "nosim" : k.some((x) => x[1] === "cond") ? "cond" : "ok";
    out.push({ t, k: k.map((x) => x[0]), s: st });
  }
  return out;
}

const RANK = { ok: 0, cond: 1, nosim: 2, warn: 3 };
export function worst(list) {
  return list.reduce((a, x) => (RANK[x.s] > RANK[a] ? x.s : a), "ok");
}
