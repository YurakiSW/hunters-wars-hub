// Controllo delle skill per lo Speed Tuner (Flora, 26/12/2026): SOLO quello
// che cambia l'ordine dei turni, cioè barra d'attacco e speed. Niente stun,
// niente danni "in base alla speed". Per ogni frase si scrive cosa ha capito
// il tool; si salvano solo quelle da guardare. Funzioni pure, nessuna rete.
import { normDesc, extraTurnIn, skillUps, atbFromDesc, hostileFromDesc, spdBuffAllyIn, isSelfSpdBuff, flagsFromSkill } from "./skillFlags";

const SPLIT = /(?<=[.!])\s+/;
// Frasi che citano la speed solo per i danni / la DEF ignorata: non toccano i turni.
// Speed/barra citate solo come condizione o per danni/critici: non cambiano
// i turni, non si mostrano (Flora, 26/12/2026).
const IRRELEVANT = /the\s+(?:faster|higher|greater)\s+(?:your\s+)?Attack Speed|Attack Speed\s+compared\s+to|accordingly\s+to\s+(?:your\s+)?Attack Speed|(?:according|in proportion|proportionate)\s+to\s+(?:the\s+|your\s+)?Attack Speed|as\s+your\s+Attack Speed\s+is\s+faster|if\s+(?:the\s+)?(?:target's|an enemy's|the enemy's|enemy's|its)\s+Attack (?:Bar|Speed)|(?:target's|enemy's)\s+Attack Speed\s+is\s+(?:slower|faster|lower|higher)|with\s+an?\s+(?:higher|lower|faster|slower)\s+Attack Speed|(?:enemy|target|ally)\s+with\s+the\s+(?:highest|lowest)\s+Attack Bar|in\s+proportion\s+to\s+the\s+reduced\s+Attack Bar|Attack Bar\s+(?:is|becomes|gets)\s+(?:depleted|0)\b|Attack Bar\s+is\s+0\b|(?:have|has)\s+less\s+than\s+\d+%\s+Attack Bar|\(Attack Power:|Attack Speed:\s+Removes/i;
const ONLY_DAMAGE = /(?:damage|Defense|DMG)[^.]*(?:according to|in proportion to|proportional to|proportionate to|based on|depending on|difference)[^.]*Attack Speed|Attack Speed[^.]*(?:is\s+)?(?:applied|reflected)\s+(?:to|in)\s+(?:the\s+)?damage/i;

// Stato: ok = capita e simulata; cond = capita, a condizione (spenta nel
// tool); nosim = capita ma il tool non la simula; warn = barra/speed citata
// ma il tool non ha capito cosa fa.
// Passiva che scatta a ogni tuo attacco, senza altre condizioni (Cadiz, Cow Girl Luce...).
export const ON_ATTACK = /\bwith\s+each\s+attack\b|\bwhen(?:ever)?\s+you\s+attack(?:\s+on\s+your\s+turn)?\b|\bwith\s+an\s+attack\b|\bafter\s+(?:the|each)\s+attack\b/i;
export const EXTRA_COND = /\bif\b|\bwhen\b|\bwhenever\b|\bwhile\b|\bunder\b|stunned|\bper\b|\bfor\s+each\b|\blower\b|\bhigher\b|\bwhose\b|\bwho\b/i;
// "riduce l'effetto delle skill che abbassano la barra" = difesa dal pushback, non pushback.
const NOT_PUSH = /effects?\s+of\s+(?:the\s+)?(?:skills?\s+that\s+)?(?:decreas|reduc)\w*\s+(?:the\s+)?Attack Bar|Attack Bar\s+(?:decreasing|reducing)\s+(?:skills|effects)|\b(?:an?\s+ally's|allies'|your)\s+Attack Bars?\s+(?:decreases|is\s+decreased)|^(?:If\s+)?the\s+(?:enemy's|target's)\s+Attack Bar\s+is\s+(?:depleted|0)\b[^.]*\byour\s+Attack Bar/i;
export function auditSkill(skill) {
  const desc = normDesc(skill?.description);
  const passive = !!skill?.passive;
  const out = [];
  const all = desc.split(SPLIT);
  for (const [idx, raw] of all.entries()) {
    const t = raw.trim();
    const prev = (all[idx - 1] || "").trim();
    if (!t || !/Attack Bar|Attack Speed/i.test(t)) continue;
    if (!/Attack Bar/i.test(t) && ONLY_DAMAGE.test(t)) continue;
    const k = [];
    if (/is\s+limited\s+to\s+your\s+attack\s+speed/i.test(t)) { out.push({ t, k: ["speed di tutti limitata alla sua (Leo)"], s: "ok" }); continue; }
    const a = atbFromDesc(t);
    for (const x of a.all) k.push([`barra +${x.pct}% a tutti${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const x of a.one) k.push([`barra +${x.pct}% a un alleato${x.rule === "highest" ? " (barra più alta)" : x.rule === "lowest" ? " (barra più bassa)" : ""}${x.cond ? " (a condizione)" : ""}`, x.cond ? "cond" : "ok"]);
    for (const h of hostileFromDesc(t)) if (h.kind === "atb") k.push([`pushback −${h.pct}%${h.aoe ? " a tutti" : ""}${h.chance < 100 ? ` ${h.chance}%` : ""}`, h.cond ? "cond" : "ok"]);
    if (spdBuffAllyIn(t) || (/\btheir\s+Attack Speed\b/i.test(t) && /\ball(?:\s+other)?\s+allies\b/i.test(prev) && spdBuffAllyIn(prev + " " + t))) k.push(["speed buff alla squadra", "ok"]);
    if (isSelfSpdBuff(t, prev)) k.push(["speed buff a sé", /\bif\b|\bwhen\b/i.test(t) ? "cond" : "ok"]);
    else if (/\bincreas\w*\s+the\s+Attack Speed\s+for\s+\d+\s+turns?\s+if\b/i.test(t)) k.push(["speed buff a sé (a condizione)", "cond"]);
    if (/one\s+of\s+the\s+following|random/i.test(t) && /Increase\s+Attack Speed/i.test(t) && /\ball(?:y|ies)\b/i.test(t)) k.push(["speed buff casuale alla squadra (in ADVANCED)", "nosim"]);
    if (/\bally\s+target\b|\btarget\s+ally\b|\ban\s+ally\b/i.test(t) && /increas\w*\s+(?:the\s+|its\s+)?Attack Speed/i.test(t) && !spdBuffAllyIn(t)) k.push(["speed buff a un alleato (in ADVANCED)", "nosim"]);
    // "Also grants ... Increase Attack Speed for 2 turns." dopo una frase su UN alleato (Gollum, Lob Ear).
    else if (/^(?:Also|Additionally|In addition),?\s+grants?\b[^.]*Increase(?:d)?\s+Attack Speed/i.test(t) && /\bally\s+target\b|\btarget\s+ally\b|\ban\s+ally\b/i.test(prev) && !/\ball\s+allies\b/i.test(prev)) k.push(["speed buff a un alleato (in ADVANCED)", "nosim"]);
    if (/attacks?\s+\d+\s+more\s+times[^.]*?Attack Speed\s+by\s+\d+\s+each|Attack Speed\s+by\s+\d+%,\s+up\s+to\s+\d+%,\s+whenever|Attack Speed\s+is\s+increased\s+by\s+\d+%,\s+up\s+to|Attack Speed\s+increases\s+by\s+\d+%\s+for\s+each\s+time/i.test(t)) k.push(["speed che si accumula", "ok"]);
    if (/ignor\w*\s[^.]*Defense[^.]*(?:difference[^.]*Attack Speed|Attack Speed\s+difference)/i.test(t)) k.push(["DEF ignorata per speed", "ok"]);
    // Speed propria che cambia in uno stato o a condizione (Aegir in Berserk...).
    if (!k.length && /(?:your\s+|own\s+|its\s+|the\s+)?Attack Speed\s+(?:is\s+|will\s+be\s+)?(?:increased|increases|decreased|decreases|goes up|rises)/i.test(t) && !spdBuffAllyIn(t) && !/(?:decreas|reduc)\w*\s+(?:the\s+)?(?:enemy's\s+|target's\s+|their\s+|its\s+)?Attack Speed/i.test(t)) k.push(["speed propria a condizione · in ADVANCED", "ok"]);
    // Capite ma non simulate.
    if (/\b(?:decreas|reduc|slow)\w*\s+(?:the\s+)?(?:enemy's\s+|target's\s+|their\s+|its\s+|enemies'\s+)?(?:(?:Attack Power|Defense)\s+and\s+)?Attack Speed|Decrease(?:d)?\s+Attack Speed|Attack Speed\s+Decrease|\b(?:decreas|reduc)\w*\b[^.]*\band\s+(?:their\s+|its\s+)?(?:attack speed|Attack Speed)\s+(?:for|by)|their\s+Attack Speed\s+by\s+\d+\s+turns/i.test(t) && !/your\s+Attack Speed\s+(?:is\s+)?(?:decreased|reduced)|decreasing\s+effects\s+granted\s+on\s+yourself/i.test(t)) k.push(["slow", "ok"]);
    if (/\b(?:increas|fill|recover)\w*\s+(?:your|its own|this monster's)\s+Attack Bar|\byour Attack Bar\s+(?:is|will be|gets)\s+(?:increased|filled|recovered)|\bfills?\s+up\s+your\s+Attack Bar/i.test(t)) k.push(["barra a sé", /\bif\b|\bwhen\b|whenever|each\s+time|critical|\bkill|\bchance\b/i.test(t) ? "cond" : "ok"]);
    if (!k.some((x) => /barra a sé/.test(x[0])) && !/\ball(?:y|ies)\b/i.test(t) && (/\byour\s+Attack Bar\s+(?:increases|will\s+increase|will\s+fill|fills|is\s+filled|will\s+be\s+filled)/i.test(t) || /\brecovers?\s+(?:\d+%\s+of\s+)?the\s+Attack Bar(?!\s+of)/i.test(t) || /^(?:the\s+)?Attack Bar\s+(?:is|will\s+be)\s+(?:increased|filled|recovered)/i.test(t) || /\band\s+Attack Bar\s+by\s+\d+%\s+whenever\s+your\s+turn/i.test(t))) k.push(["barra a sé", /\bif\b|\bwhen\b|whenever|each\s+time|critical|\bkill|\bchance\b/i.test(t) ? "cond" : "ok"]);
    if (/\brevive\w*\b[^.]*Attack Bar|full\s+Attack Bar/i.test(t)) k.push(["resurrezione con barra · in ADVANCED (barra a sé)", "ok"]);
    if (/\b(?:decreas|reduc)\w*\s+your\s+Attack Bar/i.test(t)) k.push(["barra propria giù · in ADVANCED (barra a sé)", "ok"]);
    if (/^increases\s+the\s+attack\s+speed\s+by\s+\d+\.?$|decreasing\s+effects\s+granted\s+on\s+yourself|Attack Speed\s+(?:is\s+)?set\s+to|Attack Speed\s+gets\s+slowed|evens\s+out[^.]*Attack Bar|Attack Bar\s+increasing\s+effects[^.]*not\s+activated|Attack Bar\s+in\s+proportion\s+to\s+the\s+HP|recovers?\s+the\s+Attack Bar\s+of\s+all\s+allies[^.]*in\s+proportion/i.test(t)) k.push(["effetto speciale su barra/speed · non simulabile", "ok"]);
    if (/\b(?:absorb|steal)\w*\s+[^.]*Attack Bar|Attack Bar[^.]*\b(?:absorb|steal)/i.test(t)) k.push(["ruba barra", "ok"]);
    if (/\b(?:Attack Speed|Attack Bar)\b[^.]*\bcan(?:no|')t be\b|immun\w*[^.]*Attack Bar|\bunable to\b[^.]*Attack Bar/i.test(t)) k.push(["blocco barra/speed · non simulabile", "ok"]);
    if (/\bAttack Bar\b[^.]*\b(?:decreas|reduc)/i.test(t) && !k.some((x) => /pushback/.test(x[0])) && /enem|target/i.test(t) && !NOT_PUSH.test(t)) k.push(["pushback a condizione o particolare · in ADVANCED", "ok"]);
    // Passiva: barra e speed buff di squadra dipendono da eventi non simulati.
    const onAttack = passive && ON_ATTACK.test(t) && !EXTRA_COND.test(t.replace(ON_ATTACK, ""));
    if (passive) for (const x of k) if (x[1] === "ok" && /barra \+|speed buff alla squadra|pushback/.test(x[0])) {
      if (onAttack && /pushback/.test(x[0])) { x[0] += " — passiva, a ogni tuo attacco"; continue; }
      x[0] += " — passiva: in ADVANCED"; x[1] = "nosim"; }
    if (!k.length && NOT_PUSH.test(t)) k.push(["difesa dalla barra tolta · non simulabile", "ok"]);
    if (!k.length && IRRELEVANT.test(t)) continue;
    // Effetti legati a eventi (quando uccidi, quando vieni colpito, per ogni
    // buff...): il tool non simula gli eventi della battaglia.
    if (!k.length && /\bwhenever\b|\bwhen\b|\bif\b|\beach time\b|\bfor each\b|\bbased on\b|\bper\b|\baccumulat|\bup to\b|\bat random\b|\blimited to\b|\bresets when\b|\bbalances\b|\bchange to\b|\bexchanged\b|\bdoes not apply\b|\beffects? (?:of skills )?that (?:decrease|increase)|\bincreases the (?:decreasing|increasing) effects\b|\bas\s+your\s+HP\b/i.test(t)) k.push(["effetto legato a eventi · in ADVANCED", "ok"]);
    const st = !k.length ? "warn" : k.some((x) => x[1] === "nosim") ? "nosim" : k.some((x) => x[1] === "cond") ? "cond" : "ok";
    out.push({ t, k: k.map((x) => x[0]), s: st });
  }
  return out;
}

const RANK = { ok: 0, cond: 1, nosim: 2, warn: 3 };
export function worst(list) {
  return list.reduce((a, x) => (RANK[x.s] > RANK[a] ? x.s : a), "ok");
}

// Eventi per ADVANCED (Flora, 29/12/2026: "ricontrolla TUTTI i mob"): ogni
// frase che cambia barra o speed e che il tool base NON simula diventa una riga
// in ADVANCED, così chi vuole essere preciso la trova sul mostro giusto.
//  bar  = barra propria su/giù (critico, uccisione, turno extra, resurrezione...)
//  ally = barra agli alleati a condizione o da passiva
//  push = barra tolta/rubata ai nemici a condizione o da passiva
//  spd  = speed propria che cambia in uno stato o a condizione
const ALLY_BAR = /\b(?:all(?:y|ies)|ally\s+target|an?\s+ally)\b[^.]*Attack Bars?|Attack Bars?\s+of\s+[^.]{0,25}?\ball(?:y|ies)\b|allies'\s+Attack Bars?|ally's\s+Attack Bars?/i;
const OWN_BAR = /\byour\s+(?:own\s+)?Attack Bar|\bgains?\s+(?:an?\s+|another\s+)?(?:extra\s+|additional\s+)?turn\s+(?:instantly|immediately)\b|\bgains?\s+(?:an?\s+|another\s+)(?:extra|additional)\s+turn\b|^(?:In addition,\s+|Also,\s+|Additionally,\s+|Afterwards,\s+)?(?:the\s+)?Attack Bar\s+(?:is|will\s+be|gets)\s+(?:increased|filled|recovered|decreased)|\brevives?\s+with\b[^.]*Attack Bar|\byou\s+will\s+be\s+revived\b[^.]*Attack Bar|\b(?:absorb|steal)\w*[^.]*Attack Bar[^.]*\b(?:to\s+)?(?:increase|fill)\s+your|recovers?\s+(?:\d+%\s+of\s+)?(?:the\s+)?Attack Bar(?!\s+of)/i;
const FOE_BAR = /\b(?:decreas|reduc|absorb|steal|deplet)\w*\s+(?:up\s+to\s+)?(?:\d+%\s+of\s+)?(?:all\s+(?:of\s+)?)?(?:the\s+|their\s+|its\s+)?(?:enemy\s+target's\s+|(?:enemy|target|enemies)'s?\s+|enemies'\s+)?Attack Bars?(?!\s+of\s+(?:an?\s+|all\s+|the\s+|your\s+)?all(?:y|ies))(?!\s+(?:decreasing|reducing|increasing))|\breset\w*\s+(?:the\s+|their\s+|its\s+)?(?:(?:enemy|target)'s\s+)?Attack Bar|Attack Bars?\s+of\s+(?:all\s+)?(?:the\s+)?(?:remaining\s+)?enem\w*[^.]{0,40}?\b(?:by|to\s+0)|\bevens?\s+out[^.]*Attack Bar|Attack Bar\s+statuses\s+are\s+exchanged|\babsorbs?\s+all\s+(?:of\s+)?(?:the\s+)?(?:enemy's\s+)?Attack Bar/i;
const OWN_SPD = /(?:\byour\s+|\bown\s+)Attack Speed|^(?:In addition,\s+|Also,\s+|Additionally,\s+)?(?:the\s+)?Attack Speed\s+(?:is\s+|will\s+be\s+)?(?:increased|decreased|increases|decreases|doubled|set)|Attack Speed\s+(?:is\s+)?(?:increased|decreased)\s+by|\byourself\b[^.]*Attack Speed|Attack Speed[^.]*\byourself\b/i;
export function advEventsFromSkill(skill) {
  const passive = !!skill?.passive;
  const out = {};
  for (const line of auditSkill(skill)) {
    const t = line.t;
    if (/is\s+limited\s+to\s+your\s+attack\s+speed/i.test(t)) continue; // Leo: simulato nel tool base
    if (line.k.some((k) => /^slow$|speed buff alla squadra$|DEF ignorata|speed che si accumula/.test(k)) && line.k.length === 1) continue;
    const one = flagsFromSkill({ ...skill, description: t });
    const kinds = [];
    const foeSide = /enem|target|their\b|\bits\s+Attack Bar/i.test(t);
    // Per clausola: "allies" e "aumenta la barra" nella stessa parte di frase
    // (Jeongnam: cura gli alleati, poi barra GIÙ ai nemici = non è barra alleati).
    const clauses = t.split(/,\s+(?:and\s+|then\s+)?|;\s+|\s+and\s+then\s+/);
    const barUp = /\b(?:increas|fill|recover)\w*\s+(?:up\s+)?(?:the\s+|their\s+|its\s+)?(?:allies'\s+|ally's\s+)?Attack Bars?|Attack Bars?\b[^,.]{0,60}\b(?:will\s+be\s+|is\s+|be\s+)?(?:increased|filled|recovered)\b|\bincrease\s+in\b[^.]*Attack Bar/i;
    const allyClause = !NOT_PUSH.test(t) && (clauses.some((c) => ALLY_BAR.test(c) && barUp.test(c))
      || (/\b(?:ally\s+target|target\s+ally|an?\s+ally)\b/i.test(t) && /\bincreas\w*\s+(?:its|their)\s+Attack Bar/i.test(t))
      || /\bwinning\s+side\b/i.test(t)) || (/\ball(?:y|ies)\b|ally target|an ally/i.test(t) && /\bincreas\w*\s+their\s+Attack Bars?\s+by\s+\d+%|increase\s+in\s+the\s+revived\s+ally's\s+Attack Bar/i.test(t));
    if (allyClause) {
      const base = !passive && ((one.atbBoost != null && !one.atbBoostCond) || (one.atbOne != null && !one.atbOneCond));
      if (!base) kinds.push("ally");
    }
    const noOther = !/enem|target|\ball(?:y|ies)\b|attacker|their\b|\bthem\b|opponent/i.test(t);
    const ownGeneric = noOther && /\b(?:increas|recover|fill)\w*\b[^.]*Attack Bar|Attack Bar[^.]*\bby\s+\d+%[^.]*(?:whenever|when|if)/i.test(t) && !/\b(?:decreas|reduc)\w*\s+(?:the\s+)?Attack Bar/i.test(t);
    // "increases the Attack Bar by 50% when you defeat an enemy": la barra è la tua
    // anche se la frase nomina il nemico nella condizione.
    const ownDirect = /\b(?:increas|recover|fill)\w*\s+(?:your\s+|the\s+)?(?:HP\s+(?:by\s+\d+%\s+)?and\s+(?:the\s+|your\s+)?)?Attack Bar\s+by\s+\d+%/i.test(t) && !/\b(?:of|to)\s+(?:all\s+|the\s+|an?\s+)?(?:enem|all(?:y|ies)|target)/i.test(t.slice(t.search(/Attack Bar/i), t.search(/Attack Bar/i) + 25));
    const tB = t.replace(/damage[^.]*?in\s+proportion\s+to\s+the\s+Attack Bar[^.]*/gi, "");
    const allyRevive = /\b(?:the\s+)?ally\s+will\s+be\s+revived|revived\s+ally/i.test(t);
    if (!allyRevive && (OWN_BAR.test(tB) || ownGeneric || (ownDirect && !ALLY_BAR.test(tB))) && /Attack Bar|turn/i.test(tB)) {
      const base = !passive && one.selfAtb && !one.selfAtb.cond;
      if (!base) kinds.push("bar");
    }
    const foeGeneric = /\blosing\s+side\b[^.]*Attack Bar[^.]*decreas|\b(?:decreas|reduc|absorb|steal)\w*\s+(?:the\s+)?Attack Bars?\s+by\s+\d+%|\bevens?\s+out[^.]*Attack Bar|Attack Bar\s+statuses\s+are\s+exchanged/i.test(t) && !/\byour\s+Attack Bar\s+(?:is\s+)?(?:decreas|reduc)/i.test(t);
    const tP = t.replace(/\b(?:dealing|deals?|inflicts?)?\s*damage[^.]*?in\s+proportion\s+to\s+the\s+(?:amount\s+of\s+)?(?:absorbed\s+|decreased\s+)?Attack Bar[^.]*/gi, "");
    if (!NOT_PUSH.test(t) && (foeSide || foeGeneric) && (FOE_BAR.test(tP) || foeGeneric) && !/\byour\s+Attack Bar\s+(?:is\s+)?(?:decreas|reduc)/i.test(t.replace(/enem\w*'?s?\s+Attack Bar/gi, ""))) {
      const base = (one.hostile || []).some((h) => h.kind === "atb" && !h.cond);
      if (!base) kinds.push("push");
    }
    const tS = t.replace(/[^.,]*?(?:damage|attack)[^.,]*?(?:proportionate|proportional|in\s+proportion|according)\s+to\s+(?:your\s+|the\s+)?attack\s+speed[^.,]*/gi, "").replace(/(?:the\s+)?damage\s+(?:also\s+)?increases\s+as\s+your\s+Attack Speed\s+increases/gi, "").replace(/\bwith\s+(?:a\s+)?(?:slower|faster|lower|higher)\s+Attack Speed\b/gi, "");
    const spdGeneric = /\b(?:increas|decreas|doubl|halv)\w*\b[^.]*Attack Speed|Attack Speed\b[^.]*\b(?:increas|decreas)\w*/i.test(tS) && !/enem|target|\ball(?:y|ies)\b|attacker|their\b|\bthem\b|\bits\b|effects?\s+of\s+Attack Power|effects?\s+that|that\s+(?:enemies|allies)\s+receive/i.test(tS);
    // Speed buff a UN alleato (Kovarci, Puppeteer...) o casuale: il tool base non lo fa.
    const oneSk = flagsFromSkill(skill);
    if (line.k.some((x) => /speed buff a un alleato|casuale/.test(x)) && !(oneSk.oneBuff && oneSk.atbOne != null)) kinds.push("buff");
    else if (/\b(?:ally\s+target|target\s+ally|an\s+ally)\b[^.]*Attack Speed|one\s+of\s+the\s+following[^.]*Increase\s+Attack Speed[^.]*all(?:y|ies)|all(?:y|ies)[^.]*one\s+of\s+the\s+following[^.]*Increase\s+Attack Speed/i.test(t) && /increas/i.test(t) && !spdBuffAllyIn(t)) kinds.push("buff");
    const spdDirect = /\bincreas\w*\s+(?:your\s+|the\s+)?(?:Attack Power\s+(?:by\s+\d+%\s+)?and\s+)?Attack Speed\b(?!\s+of)/i.test(tS) && !/\ball(?:y|ies)\b|\btheir\b|ally target/i.test(tS);
    if (/Attack Speed/i.test(tS) && (OWN_SPD.test(tS) || spdGeneric || spdDirect) && !spdBuffAllyIn(t) && !kinds.includes("buff")) {
      const base = (one.selfBuff && !passive) || one.stack;
      if (!base) kinds.push("spd");
    }
    for (const k of kinds) {
      if (out[k]) { if (out[k].text !== t.slice(0, 220)) (out[k].more ||= []).push(t.slice(0, 220)); continue; }
      const key = k === "spd" ? /Attack Speed(?:\s+(?:is\s+|will\s+be\s+)?(?:increased|decreased|increases|decreases))?\s+by\s+(\d+)(%?)|(?:increas|decreas)\w*\s+(?:your\s+|the\s+)?Attack Speed\s+by\s+(\d+)(%?)/i
        : /Attack Bars?(?:\s+of\s+[^.]*?)?\s+(?:is\s+|will\s+be\s+|will\s+)?(?:increased\s+|decreased\s+|recovered\s+|increases\s+|decreases\s+|increase\s+|filled\s+up\s+|fill\s+up\s+)?by\s+(?:up\s+to\s+)?(\d+)(%?)|(\d+)(%)\s+of\s+(?:the\s+|your\s+)?Attack Bar/i;
      const mk = t.match(key);
      const m = mk ? [mk[0], mk[1] ?? mk[3], mk[2] ?? mk[4]] : null;
      const full = /fills?\s+up|gains?\s+(?:an?\s+|another\s+)?(?:extra\s+|additional\s+)?turn|full\s+Attack Bar|to\s+100%/i.test(t);
      out[k] = { pct: m && m[2] ? Number(m[1]) : full ? 100 : null, flat: m && !m[2] ? Number(m[1]) : null, neg: k === "spd" ? /Attack Speed\s+(?:is\s+|will\s+be\s+)?(?:decreased|halved|slowed|reduced)|(?:decreas|reduc)\w*\s+your\s+Attack Speed|Attack Speed[^.]*by\s+half|slowed\s+down/i.test(t) : k === "bar" ? /\b(?:decrease|decreases|reduce|reduces)\s+your\s+Attack Bar|your\s+Attack Bar\s+(?:is\s+|will\s+be\s+)?(?:decreased|reduced)/i.test(t) : false, text: t.slice(0, 220) };
    }
  }
  // Skill al massimo: "Attack Bar Recovery +N%" vale anche per gli eventi messi a mano.
  const { barMul } = skillUps(skill);
  for (const k of ["bar", "ally"]) if (out[k]) {
    if (out[k].pct && out[k].pct < 100 && !out[k].neg) out[k].pct = Math.round(out[k].pct * barMul * 100) / 100;
    if (k === "bar" && out[k].pct === 100 && extraTurnIn(out[k].text)) out[k].extra = true;
  }
  return Object.keys(out).length ? out : null;
}
export function mergeAdvEvents(list) {
  const out = {};
  for (const x of list) if (x) for (const [k, v] of Object.entries(x)) if (!out[k]) out[k] = v;
  return Object.keys(out).length ? out : null;
}

// Controllo "vero" (Flora, 29/12/2026: "ricontrolla TUTTI i mostri"): per ogni
// frase si guarda cosa fa DAVVERO il tool, con lo stesso codice della timeline.
//  ok    = simulata dal tool base
//  cond  = da mettere a mano in ADVANCED (evento di battaglia / a condizione)
//  nosim = capita ma non simulabile (immunità, modificatori, pareggi di barra...)
//  warn  = parla di barra/speed ma il tool non sa cosa farne
export function auditSkillFinal(skill) {
  const passive = !!skill?.passive;
  const strip = (x) => x.replace(/\s*(?:·\s*in ADVANCED(?:\s*\([^)]*\))?|—\s*passiva(?::\s*in ADVANCED|, a ogni tuo attacco)|\(in ADVANCED\)|·\s*non simulabile)/g, "").trim();
  return auditSkill(skill).map((l) => {
    const one = flagsFromSkill({ ...skill, description: l.t });
    const base = [];
    if (one.spdBuff) base.push("speed buff alla squadra");
    if (one.atbBoost != null && !one.atbBoostCond) base.push(`barra +${one.atbBoost}% a tutti`);
    if (one.atbOne != null && !one.atbOneCond) base.push(`barra +${one.atbOne}% a un alleato`);
    if (one.selfAtb && !one.selfAtb.cond) base.push(`barra +${one.selfAtb.pct}% a sé`);
    if (one.selfBuff) base.push("speed buff a sé");
    if (/Attack Speed/i.test(l.t) && flagsFromSkill(skill).oneBuff) base.push("speed buff all'alleato che riceve la barra");
    if (one.stack) base.push("speed che si accumula");
    if (one.spdCap) base.push("speed di tutti limitata alla sua");
    if (one.defIgnoreSpd) base.push("DEF ignorata per speed");
    for (const h of one.hostile || []) if (!h.cond) base.push(h.kind === "atb" ? `${h.absorb ? "ruba" : "toglie"} ${h.pct}% di barra${h.chance < 100 ? ` (${h.chance}%)` : ""}` : h.kind === "slow" ? "slow" : "stun");
    const adv = advEventsFromSkill({ ...skill, description: l.t }) || {};
    const advK = Object.keys(adv);
    const ADV_NAME = { bar: "barra a sé", ally: "barra agli alleati", push: "toglie barra", spd: "speed extra", buff: "speed buff a un alleato" };
    const labels = l.k.map(strip);
    let s, k;
    if (advK.length) { s = "cond"; k = [...base.map((x) => `${x} → simulata`), ...advK.map((x) => `${ADV_NAME[x]} → in ADVANCED`)]; }
    else if (base.length) { s = "ok"; k = base.map((x) => `${x} → simulata`); }
    else if (labels.length) { s = /non simulabile|blocco|difesa|effetto speciale|limitata/.test(labels.join(" ")) || !/barra|pushback|speed|slow|ruba/.test(labels.join(" ")) ? "nosim" : "nosim"; k = labels.map((x) => `${x} → non simulabile`); }
    else { s = "warn"; k = []; }
    // Frasi senza effetto sui turni (speed citata solo per i danni ecc.) restano "ok".
    if (s === "nosim" && /^slow$|DEF ignorata|speed che si accumula/.test(labels.join(" "))) s = "ok";
    return { t: l.t, k, s, p: passive || undefined };
  });
}
