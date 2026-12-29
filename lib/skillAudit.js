// Controllo delle skill per lo Speed Tuner (Flora, 26/12/2026): SOLO quello
// che cambia l'ordine dei turni, cioè barra d'attacco e speed. Niente stun,
// niente danni "in base alla speed". Per ogni frase si scrive cosa ha capito
// il tool; si salvano solo quelle da guardare. Funzioni pure, nessuna rete.
import { atbFromDesc, hostileFromDesc, spdBuffAllyIn, isSelfSpdBuff } from "./skillFlags";

const SPLIT = /(?<=[.!])\s+/;
// Frasi che citano la speed solo per i danni / la DEF ignorata: non toccano i turni.
// Speed/barra citate solo come condizione o per danni/critici: non cambiano
// i turni, non si mostrano (Flora, 26/12/2026).
const IRRELEVANT = /the\s+(?:faster|higher|greater)\s+(?:your\s+)?Attack Speed|Attack Speed\s+compared\s+to|accordingly\s+to\s+(?:your\s+)?Attack Speed|(?:according|in proportion|proportionate)\s+to\s+(?:the\s+|your\s+)?Attack Speed|as\s+your\s+Attack Speed\s+is\s+faster|if\s+(?:the\s+)?(?:target's|an enemy's|the enemy's|enemy's|its)\s+Attack (?:Bar|Speed)|(?:target's|enemy's)\s+Attack Speed\s+is\s+(?:slower|faster|lower|higher)|with\s+an?\s+(?:higher|lower|faster|slower)\s+Attack Speed|(?:enemy|target|ally)\s+with\s+the\s+(?:highest|lowest)\s+Attack Bar|in\s+proportion\s+to\s+the\s+reduced\s+Attack Bar|Attack Bar\s+(?:is|becomes|gets)\s+(?:depleted|0)\b|Attack Bar\s+is\s+0\b|(?:have|has)\s+less\s+than\s+\d+%\s+Attack Bar|\(Attack Power:|Attack Speed:\s+Removes/i;
const ONLY_DAMAGE = /(?:damage|Defense|DMG)[^.]*(?:according to|in proportion to|proportional to|proportionate to|based on|depending on|difference)[^.]*Attack Speed|Attack Speed[^.]*(?:is\s+)?(?:applied|reflected)\s+(?:to|in)\s+(?:the\s+)?damage/i;

// Stato: ok = capita e simulata; cond = capita, a condizione (spenta nel
// tool); nosim = capita ma il tool non la simula; warn = barra/speed citata
// ma il tool non ha capito cosa fa.
export function auditSkill(skill) {
  const desc = String(skill?.description || "");
  const passive = !!skill?.passive;
  const out = [];
  const all = desc.split(SPLIT);
  for (const [idx, raw] of all.entries()) {
    const t = raw.trim();
    const prev = (all[idx - 1] || "").trim();
    if (!t || !/Attack Bar|Attack Speed/i.test(t)) continue;
    if (!/Attack Bar/i.test(t) && ONLY_DAMAGE.test(t)) continue;
    const k = [];
    const a = atbFromDesc(t);
    for (const x of a.all) k.push([`barra +${x.pct}% a tutti${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const x of a.one) k.push([`barra +${x.pct}% a un alleato${x.rule === "highest" ? " (barra più alta)" : x.rule === "lowest" ? " (barra più bassa)" : ""}${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const h of hostileFromDesc(t)) if (h.kind === "atb") k.push([`pushback −${h.pct}%${h.aoe ? " a tutti" : ""}${h.chance < 100 ? ` ${h.chance}%` : ""}`, h.cond ? "cond" : "ok"]);
    if (spdBuffAllyIn(t) || (/\btheir\s+Attack Speed\b/i.test(t) && /\ball(?:\s+other)?\s+allies\b/i.test(prev) && spdBuffAllyIn(prev + " " + t))) k.push(["speed buff alla squadra", "ok"]);
    if (isSelfSpdBuff(t, prev)) k.push(["speed buff a sé", /\bif\b|\bwhen\b/i.test(t) ? "cond" : "ok"]);
    else if (/\bincreas\w*\s+the\s+Attack Speed\s+for\s+\d+\s+turns?\s+if\b/i.test(t)) k.push(["speed buff a sé (a condizione)", "cond"]);
    if (/one\s+of\s+the\s+following|random/i.test(t) && /Increase\s+Attack Speed/i.test(t) && /\ball(?:y|ies)\b/i.test(t)) k.push(["speed buff casuale alla squadra (non simulato)", "nosim"]);
    if (/\bally\s+target\b|\btarget\s+ally\b|\ban\s+ally\b/i.test(t) && /increas\w*\s+(?:the\s+|its\s+)?Attack Speed/i.test(t) && !spdBuffAllyIn(t)) k.push(["speed buff a un alleato (non simulato)", "nosim"]);
    if (/attacks?\s+\d+\s+more\s+times[^.]*?Attack Speed\s+by\s+\d+\s+each|Attack Speed\s+by\s+\d+%,\s+up\s+to\s+\d+%,\s+whenever|Attack Speed\s+is\s+increased\s+by\s+\d+%,\s+up\s+to|Attack Speed\s+increases\s+by\s+\d+%\s+for\s+each\s+time/i.test(t)) k.push(["speed che si accumula", "ok"]);
    if (/ignor\w*\s[^.]*Defense[^.]*(?:difference[^.]*Attack Speed|Attack Speed\s+difference)/i.test(t)) k.push(["DEF ignorata per speed", "ok"]);
    // Speed propria che cambia in uno stato o a condizione (Aegir in Berserk...).
    if (!k.length && /(?:your\s+|own\s+|its\s+|the\s+)?Attack Speed\s+(?:is\s+|will\s+be\s+)?(?:increased|increases|decreased|decreases|goes up|rises)/i.test(t) && !spdBuffAllyIn(t) && !/(?:decreas|reduc)\w*\s+(?:the\s+)?(?:enemy's\s+|target's\s+|their\s+|its\s+)?Attack Speed/i.test(t)) k.push(["speed propria a condizione · evento in battaglia, ignorato", "ok"]);
    // Capite ma non simulate.
    if (/\b(?:decreas|reduc|slow)\w*\s+(?:the\s+)?(?:enemy's\s+|target's\s+|their\s+|its\s+|enemies'\s+)?(?:(?:Attack Power|Defense)\s+and\s+)?Attack Speed|Decrease(?:d)?\s+Attack Speed|Attack Speed\s+Decrease|\b(?:decreas|reduc)\w*\b[^.]*\band\s+(?:their\s+|its\s+)?(?:attack speed|Attack Speed)\s+(?:for|by)|their\s+Attack Speed\s+by\s+\d+\s+turns/i.test(t) && !/your\s+Attack Speed\s+(?:is\s+)?(?:decreased|reduced)|decreasing\s+effects\s+granted\s+on\s+yourself/i.test(t)) k.push(["slow", "ok"]);
    if (/\b(?:increas|fill|recover)\w*\s+(?:your|its own|this monster's)\s+Attack Bar|\byour Attack Bar\s+(?:is|will be|gets)\s+(?:increased|filled|recovered)|\bfills?\s+up\s+your\s+Attack Bar/i.test(t)) k.push(["barra a sé", /\bif\b|\bwhen\b|whenever|each\s+time|critical|\bkill|\bchance\b/i.test(t) ? "cond" : "ok"]);
    if (!k.some((x) => /barra a sé/.test(x[0])) && !/\ball(?:y|ies)\b/i.test(t) && (/\byour\s+Attack Bar\s+(?:increases|will\s+increase|will\s+fill|fills|is\s+filled|will\s+be\s+filled)/i.test(t) || /\brecovers?\s+(?:\d+%\s+of\s+)?the\s+Attack Bar(?!\s+of)/i.test(t) || /^(?:the\s+)?Attack Bar\s+(?:is|will\s+be)\s+(?:increased|filled|recovered)/i.test(t) || /\band\s+Attack Bar\s+by\s+\d+%\s+whenever\s+your\s+turn/i.test(t))) k.push(["barra a sé", /\bif\b|\bwhen\b|whenever|each\s+time|critical|\bkill|\bchance\b/i.test(t) ? "cond" : "ok"]);
    if (/\brevive\w*\b[^.]*Attack Bar|full\s+Attack Bar/i.test(t)) k.push(["resurrezione con barra · evento in battaglia, ignorato", "ok"]);
    if (/\b(?:decreas|reduc)\w*\s+your\s+Attack Bar/i.test(t)) k.push(["barra propria giù · evento in battaglia, ignorato", "ok"]);
    if (/^increases\s+the\s+attack\s+speed\s+by\s+\d+\.?$|decreasing\s+effects\s+granted\s+on\s+yourself|Attack Speed\s+(?:is\s+)?set\s+to|Attack Speed\s+gets\s+slowed|evens\s+out[^.]*Attack Bar|Attack Bar\s+increasing\s+effects[^.]*not\s+activated|Attack Bar\s+in\s+proportion\s+to\s+the\s+HP|recovers?\s+the\s+Attack Bar\s+of\s+all\s+allies[^.]*in\s+proportion/i.test(t)) k.push(["effetto speciale su barra/speed · evento in battaglia, ignorato", "ok"]);
    if (/\b(?:absorb|steal)\w*\s+[^.]*Attack Bar|Attack Bar[^.]*\b(?:absorb|steal)/i.test(t)) k.push(["ruba barra", "ok"]);
    if (/\b(?:Attack Speed|Attack Bar)\b[^.]*\bcan(?:no|')t be\b|immun\w*[^.]*Attack Bar|\bunable to\b[^.]*Attack Bar/i.test(t)) k.push(["blocco barra/speed · evento in battaglia, ignorato", "ok"]);
    if (/\bAttack Bar\b[^.]*\b(?:decreas|reduc)/i.test(t) && !k.some((x) => /pushback/.test(x[0])) && /enem|target/i.test(t)) k.push(["pushback a condizione o particolare · evento in battaglia, ignorato", "ok"]);
    // Passiva: barra e speed buff di squadra dipendono da eventi non simulati.
    if (passive) for (const x of k) if (x[1] === "ok" && /barra \+|speed buff alla squadra|pushback/.test(x[0])) { x[0] += " — passiva, non simulata"; x[1] = "nosim"; }
    if (!k.length && IRRELEVANT.test(t)) continue;
    // Effetti legati a eventi (quando uccidi, quando vieni colpito, per ogni
    // buff...): il tool non simula gli eventi della battaglia.
    if (!k.length && /\bwhenever\b|\bwhen\b|\bif\b|\beach time\b|\bfor each\b|\bbased on\b|\bper\b|\baccumulat|\bup to\b|\bat random\b|\blimited to\b|\bresets when\b|\bbalances\b|\bchange to\b|\bexchanged\b|\bdoes not apply\b|\beffects? (?:of skills )?that (?:decrease|increase)|\bincreases the (?:decreasing|increasing) effects\b|\bas\s+your\s+HP\b/i.test(t)) k.push(["effetto legato a eventi · evento in battaglia, ignorato", "ok"]);
    const st = !k.length ? "warn" : k.some((x) => x[1] === "nosim") ? "nosim" : k.some((x) => x[1] === "cond") ? "cond" : "ok";
    out.push({ t, k: k.map((x) => x[0]), s: st });
  }
  return out;
}

const RANK = { ok: 0, cond: 1, nosim: 2, warn: 3 };
export function worst(list) {
  return list.reduce((a, x) => (RANK[x.s] > RANK[a] ? x.s : a), "ok");
}
