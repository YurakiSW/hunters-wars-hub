// Controllo automatico delle skill dello Speed Tuner (Flora, 31/12/2026: "deve
// essere PERFETTO"). Per ogni mostro si confrontano due cose:
//  1) cosa DICE la skill: un lettore del testo scritto apposta, separato da
//     quello del tool (lib/skillFlags.js), così un errore di uno non si ripete
//     uguale nell'altro;
//  2) cosa FA il tool nella timeline: il mostro passa dallo stesso codice
//     dello Speed Tuner (lib/speedTunerUnit.js + simulate) in una battaglia di
//     prova con 2 alleati e 2 nemici, e si guarda chi riceve barra, buff,
//     pushback, slow, stun, immunità.
// Se non coincidono, il mostro va nella lista "da sistemare" in Admin.
// Funzioni pure, niente rete.
import { simulate } from "./speedTunerCalc";
import { tunerShape, unitFromShape, isFastPaceMon, isJamire, homoSkillsOf, fieldsFromFlags } from "./speedTunerUnit";
import { flagsFromSkill, mergeFlags } from "./skillFlags";
import { advEventsFromSkill, mergeAdvEvents } from "./skillAudit";

const SPLIT = /(?<=[.!])\s+(?=[A-Z(])/;

// --- 1) Lettore del testo ----------------------------------------------------
// Condizioni: la cosa succede solo a volte (il tool la deve tenere spenta o in ADVANCED).
const COND = /\bif\b|\bwhen(?:ever)?\b|\bwhile\b|(?<!falls\s)\bunder\s+(?:the\s+)?\w+(?:\s+\w+)?\s+(?:state|form|effect)\b|\bper\s+battle\b|\bwith\s+full\s+HP\b|\bin\s+\w+\s+form\b|\bfor\s+each\b|\bper\s+(?:each|every|\d)|\bkills?\b|\bdefeat|\bdies?\b|\bdeath\b|\bwill\s+be\s+revived\b|\bat\s+random\b|\b\d+\s+(?:to\s+\d+\s+)?random\s+(?:harmful\s+)?effects?\b|\bon\s+critical\b|\bfor\s+every\b|\bby\s+the\s+proportion\b|\bwithout\s+harmful\b|\bgranted\s+with\b|\bone\s+of\s+the\s+following\b|\bin\s+proportion\b|\baccording\s+to\b|\bdepending\s+on\b|\bthe\s+(?:more|less)\b|\bas\s+(?:your|the)\s+HP\b|\bwinning\b|\blosing\b|\bunless\b|\bevery\s+\d+\s+turns?\b|\bbeginning\s+of\s+(?:the\s+)?battle\b|\bper\s+(?!turn\b)\w+|\bup\s+to\b|\bevery\s+time\b|\beach\s+time\b|\bwho\s+(?:have|has|are|is)\b|\bwhose\b|\b(?:enem(?:y|ies)|targets?)\s+(?:stunned|with\s+(?:decreased|increased|lower|higher|the\s+(?:lowest|highest)))|\bwith\s+(?:decreased|lower|higher)\s+\w+|\bby\s+the\s+(?:\w+'s\s+)?Attack Bar\s+(?:decreased|absorbed|reduced)|\bberserk\b|\bstealth\s+state\b/i;
// "quando attacchi nel tuo turno", "con ogni attacco": è il turno stesso, non una condizione.
const ON_OWN_TURN = /\b(?:when(?:ever)?|after)\s+(?:you\s+)?(?:attack(?:ing)?|using\s+(?:a|this|the)\s+skill)(?:\s+(?:the\s+|an?\s+)?enem(?:y|ies))?(?:\s+on\s+your\s+(?:own\s+)?turn)?\b|\bwith\s+each\s+attack\b|\bafter\s+(?:the|each)\s+attack\b|\bwhen(?:ever)?\s+your\s+turn\s+ends\b|\bat\s+the\s+end\s+of\s+your\s+turn\b|\bwith\s+an\s+attack\b|\bwhen\s+(?:the\s+)?skill\s+is\s+used\b/gi;
// Parti di frase che non riguardano i turni (danni, critici, durata dei debuff...).
const NOISE = /[^,.;]*(?:damage|DMG|Critical Rate|Defense)[^,.;]*(?:according to|in proportion to|proportional to|proportionate to|based on|depending on|accordingly to)\s+(?:your\s+|the\s+)?Attack (?:Speed|Bar)(?:(?!\s+and\s+(?:also\s+)?(?:decreas|increas|reduc|set|stun|absorb|grant|steal|remov))[^,.;])*|[^,.;]*(?:according to|in proportion to|proportionate to|accordingly to)\s+(?:your\s+|the\s+|their\s+|its\s+)?(?:reduced\s+|absorbed\s+|decreased\s+)?Attack (?:Speed|Bar)(?:(?!\s+and\s+(?:also\s+)?(?:decreas|increas|reduc|set|stun|absorb|grant|steal|remov))[^,.;])*|[^,.;]*\b(?:with|has|have)\s+(?:an?\s+)?(?:higher|lower|faster|slower)\s+Attack (?:Speed|Bar)\b[^,.;]*|[^,.;]*\bAttack Speed\s+(?:is\s+)?(?:slower|faster|lower|higher)\s+than\b(?:(?!\s+and\s+(?:also\s+)?(?:decreas|increas|reduc|set|stun|absorb|grant|steal|remov))[^,.;])*|[^,.;]*\bthe\s+(?:faster|higher)\s+(?:your\s+)?Attack Speed[^,.;]*|[^,.;]*\bas\s+your\s+Attack Speed\s+increases[^,.;]*/gi;
const DMG = /\b(?:to\s+)?(?:deal(?:s|ing)?|inflict(?:s|ing)?)\s+(?:more\s+)?damage\s+(?:to\s+all\s+enemies\s+)?(?:that(?:'s|\s+is|\s+increases)?\s+)?(?:proportionate|proportional|in\s+proportion|according(?:ly)?)\s+to\s+[^,.]*?(?=\s+and\s+(?:decreas|increas|reduc|set|stun|absorb|grant)|\s+to\s+(?:freeze|stun)|[,.]|$)/gi;
const SUB = /(?:,\s*)?\b(?:if|when(?:ever)?|while|each\s+time|every\s+time|for\s+each|per)\b[^,.]*(?:,|(?=\.)|$)/gi;
const pctIn = (t) => {
  const near = t.match(/Attack Bars?\b(?:(?!\bAttack (?:Bar|Speed))[^.]){0,110}?\bby\s+(?:up\s+to\s+)?(\d+)%/i);
  if (near) return Number(near[1]);
  if (/\bto\s+the\s+MAX\b|\bfills?\s+up\b|\bfull\s+Attack Bar\b|\bto\s+100%/i.test(t)) return 100;
  const m = t.match(/\bby\s+(?:up\s+to\s+)?(\d+)%|(\d+)%\s+(?:of\s+(?:the\s+|their\s+|its\s+|your\s+)?)?Attack Bar/i);
  return m ? Number(m[1] ?? m[2]) : null;
};
const turnsIn = (t) => { const m = t.match(/for\s+(\d+)\s+turns?/i); return m ? Number(m[1]) : null; };

// Una "cosa" letta: kind (bar|buff|push|slow|stun|imm|cap|selfBar),
// who (all|one|self|foeAll|foeOne), pct, cond, text.
function readSkill(skill) {
  // "attack gauge" è la barra; "at least 15%" = 15.
  const desc = String(skill?.description || "").replace(/attack\s+gauge/gi, "Attack Bar").replace(/\bat\s+least\s+(?=\d)/gi, "");
  const passive = !!skill?.passive;
  const out = [];
  const sents = desc.split(SPLIT);
  // A chi va l'effetto sui nemici: si porta avanti di frase in frase ("Attacks all
  // enemies 3 times. Each hit stuns them" = a tutti).
  let scope = "foeOne";
  for (const [i, raw] of sents.entries()) {
    const t0 = raw.trim();
    if (/\brandom\s+enem|\benem\w*\s+randomly|\b(?:attacks?|strikes?|kicks?)\s+(?:the|an?)\s+(?:\w+\s+)?(?:enemy|target)\b|\benemy\s+target\b|\btarget\s+enemy\b|\bthe\s+enemy\s+with\s+the\b/i.test(t0)) scope = "foeOne";
    if (/\b(?:all|each|remaining)\s+(?:the\s+)?enem(?:y|ies)\b|\benemies'|\bstuns\s+all\s+monsters\b|\b(?:the|of)\s+enemies\b/i.test(t0) && !/\brandom\s+enem|\benem\w*\s+randomly|\bto\s+the\s+enemy\s+with\b|\bstrikes?\s+an\s+enemy\b/i.test(t0)) scope = "foeAll";
    if (!/Attack Bar|Attack Speed|Immunity|stun|\b(?:another|extra|additional)\s+turn|\bturn\s+(?:instantly|immediately)|instantly\s+(?:gain|recover|grant)|^gains?\s+a\s+turn|\brecovers?\s+(?:a|your)\s+turn|\bimmune\s+to\s+(?:all\s+)?harmful/i.test(t0)) continue;
    const prev = (sents[i - 1] || "").trim();
    // Via danni, "critico garantito" e "per ogni colpo/bersaglio": non sono condizioni.
    const clean = t0.replace(/’/g, "'").replace(/\bif\b[^,.;]*?Attack (?:Speed|Bar)\s+(?:is\s+|was\s+)?(?:not\s+)?(?:slower|faster|lower|higher|depleted|0|decreased)[^,.;]*/gi, "if so").replace(/\[Automatic Effect\]/g, "").replace(NOISE, " ").replace(DMG, " ")
      .replace(/,?\s*which\s+always\s+lands?\s+as\s+a\s+Critical\s+Hit[^,.]*|\bthat\s+always\s+lands?\s+as\s+a\s+Critical\s+Hit/gi, " ")
      .replace(/,?\s*and\s+additionally\s+by\s+\d+%\s+if\b[^.]*/gi, "")
      .replace(/\bgains?\s+a\s+turn\s+instantly\s+after\s+using\s+the\s+skill|\bafter\s+using\s+this\s+ability\b/gi, (x) => x.replace(/\s+after.*/i, ""))
      .replace(/\bfor\s+each\s+attack\s+that\s+lands\s+as\s+a\s+Critical\s+Hit/gi, "for every Critical Hit")
      .replace(/\s+and\s+recovers\s+their\s+HP\s+in\s+proportion\s+to[^,.]*/gi, "")
      .replace(/\bfor\s+each\s+(?:attack|hit|target)\b/gi, " each ");
    const onTurn = clean.replace(/\bwhen\s+used(?=\s*(?:\.|$))/gi, " ").replace(ON_OWN_TURN, " ");
    const after = passive && /^(?:afterwards|in addition|also|additionally)/i.test(t0) && sents.slice(0, i).some((x) => /\b(?:if|when(?:ever)?|each\s+time)\b/i.test(x.replace(ON_OWN_TURN, " ")));
    const cond = after || COND.test(onTurn);
    // La condizione dice QUANDO, non CHI riceve: si toglie prima di leggere il bersaglio.
    const t = onTurn.replace(SUB, " ").replace(/\s+/g, " ").trim();
    const ctxAll = /\ball\s+(?:other\s+)?allies\b|\ballies'|\b(?:of|to|on|the|\d)\s+allies\b/i;
    const ctxOne = /\ban?\s+ally\b|\bally\s+targets?\b|\btarget\s+ally\b|\bally's\b|\bthe\s+ally\b|\banother\s+ally\b/i;
    const push = (o) => out.push({ ...o, cond: o.cond ?? cond, passive, text: t0.slice(0, 240) });
    // Leo
    if (/limited\s+to\s+your\s+attack\s+speed/i.test(t)) { scope = "foeOne"; push({ kind: "cap", who: "all", cond: false, always: true }); continue; }
    // Clausole: "X, and Y", "X. Also Y".
    const clauses = t.split(/,\s*(?:and\s+|then\s+)?|;\s+|\s+and\s+then\s+|\s+and\s+(?=(?:increases?|decreases?|fills?|recovers?|grants?|absorbs?|stuns?|removes?|resets?|reduces?|gains?|instantly|attacks|then\s+gain|you\s+will\s+be)\b)/i);
    let lastWho = ctxAll.test(prev) && !ctxOne.test(prev) && /^(?:also|in addition|additionally)/i.test(t) ? "all" : ctxOne.test(prev) && /^(?:also|in addition|additionally)/i.test(t) ? "one" : null;
    for (const c of clauses) {
      const cc = c.trim();
      const isFoe = /\benem(?:y|ies)\b|\btarget(?!\s+ally)\b|\bopponent|\battacker\b/i.test(cc) && !/\bally\s+target\b|\btarget\s+ally\b/i.test(cc);
      const sentWho = /\byourself\b/i.test(t) ? null : ctxAll.test(t) && !ctxOne.test(t) ? "all" : ctxOne.test(t) && !ctxAll.test(t) ? "one" : null;
      const whoAlly = ctxAll.test(cc) ? "all" : ctxOne.test(cc) ? "one" : /\btheir\b/i.test(cc) && lastWho ? lastWho : /\byour\b|\byourself\b|\bown\b/i.test(cc) ? "self" : null;
      if (whoAlly === "all" || whoAlly === "one") lastWho = whoAlly;
      // Barra in su (alleati o sé).
      if (/Attack Bars?/i.test(cc) && (/\b(?:increas|fill|recover|boost)\w*\b|\bfilled\b|\bto\s+the\s+MAX\b|\bfull\b/i.test(cc)) && !/\b(?:decreas|reduc|absorb|steal|deplet|reset)\w*\b[^,]*Attack Bar/i.test(cc) && !/\b(?:decreas|reduc)\w*\s+(?:the\s+)?effects?\b|effects?\s+(?:of\s+)?(?:that\s+)?(?:decreas|increas)/i.test(cc)) {
        const who = whoAlly || (/\btarget's\s+Attack Bar\b/i.test(cc) && (lastWho || sentWho) === "one" ? "one" : isFoe ? null : (lastWho || sentWho) && /\bAttack Bar\s+by\b/i.test(cc) ? lastWho || sentWho : passive || /^(?:also|in addition|afterwards)?,?\s*(?:the\s+)?Attack Bar/i.test(cc) || /recovers?\s+(?:\d+%\s+of\s+)?(?:the\s+)?Attack Bar(?!\s+of)/i.test(cc) ? "self" : null);
        if (who) push({ kind: who === "self" ? "selfBar" : "bar", who, pct: pctIn(cc) ?? pctIn(t), noSelf: /\b(?:excluding|except)\s+yourself\b|\bother\s+allies\b/i.test(t0) });
        if (/\ban\s+ally\s+target\s+and\s+yourself\b/i.test(cc)) push({ kind: "selfBar", who: "self", pct: pctIn(cc) ?? 100 });
        // "increases your and the target's Attack Bar by 50% each" (Ella): a sé E all'alleato.
        if (/\byour\s+and\s+the\s+target's\s+Attack Bar/i.test(cc)) push({ kind: who === "self" ? "bar" : "selfBar", who: who === "self" ? "one" : "self", pct: pctIn(cc) });
      }
      // "decreases their Defense ... and their Attack Bar by 20%": il verbo è nella parte prima.
      if (/^(?:their|its|the)?\s*Attack Bars?\s+(?:by\s+\d+%|to\s+0)/i.test(cc.replace(/^and\s+/i, "")) && /\bdecreas|\breduc/i.test(t) && !/\bincreas|\brecover/i.test(t)) push({ kind: "push", who: /\bthe\s+(?:enemy\s+target|target\s+enemy)/i.test(cc) ? "foeOne" : scope, pct: pctIn(cc) ?? 100 });
      // Turno regalato a un alleato.
      if (/\bgrants?\s+a\s+turn\b/i.test(cc) && /\bally\b/i.test(t0)) { push({ kind: "bar", who: "one", pct: 100, extra: true, cond: cond || /\bdead\s+ally\b|\bliving\s+ally\b/i.test(t0) }); continue; }
      // Turno extra: rigioca subito.
      if (/\b(?:gain|get|acquire|recover|grant)\w*\b[^,]*\bturn\b/i.test(cc) && /\binstantly\b|\bimmediately\b|\banother\b|\bextra\b|\badditional\b|^gains?\s+a\s+turn\s+with\b|\brecovers?\s+(?:a|your)\s+turn\b/i.test(cc) && !/\b(?:enem(?:y|ies)|all(?:y|ies)|target)\s+(?:gains?|gets?)\b|\bcooldown\b|\bcooltime\b/i.test(cc)) push({ kind: "selfBar", who: "self", pct: 100, extra: true, cond: cond || /\d+%\s+chance/i.test(cc) });
      // Barra giù / rubata ai nemici.
      if (/\b(?:decreas|reduc|absorb|steal|deplet|reset)\w*\s+(?:up\s+to\s+)?(?:\d+%\s+of\s+)?(?:all\s+(?:of\s+)?)?(?:the\s+|their\s+|its\s+)?(?:[\w']+\s+){0,3}?Attack Bars?|Attack Bars?[^,.]{0,50}?\b(?:decreas|reduc)\w*\b|\b(?:decreas|reduc)\w*\b[^.]*\band\s+(?:(?:their|its|the)\s+)?Attack Bars?\s+by\b|Attack Bars?[^,.]{0,40}?\bto\s+0\b/i.test(cc) && !/\byour\s+(?:own\s+)?Attack Bar\b/i.test(cc) && !/(?:^|\b)(?:the\s+)?(?:amount|Attack Bar)\s+(?:you\s+)?(?:decreased|not\s+decreased)\b|to\s+be\s+decreased/i.test(cc) && !/\b(?:decreas|reduc)\w*\s+(?:the\s+)?(?:effects?|amount)\b|\bAttack Bar\s+(?:decreasing|reducing)\b|\bresist/i.test(cc) && !/\ball(?:y|ies)'?\s*(?:'s)?\s+Attack Bar/i.test(cc)) {
        const pct = /\breset|\bto\s+0\b|\bdeplet|\babsorbs?\s+all\b/i.test(cc) ? 100 : pctIn(cc);
        push({ kind: "push", who: /\bthe\s+(?:enemy\s+target|target\s+enemy)/i.test(cc) ? "foeOne" : scope, pct, absorb: /absorb|steal/i.test(cc) });
      }
      // Speed buff.
      if (/Attack Speed/i.test(cc) && /\bincreas\w*\b|\bgrants?\b|\bboost/i.test(cc) && !/\bresets?\b/i.test(cc) && !/\b(?:decreas|reduc|slow)\w*\b[^,]*Attack Speed|Attack Speed\s+Decrease/i.test(cc) && !/\b(?:effects?|amount)\s+of\b|\beffects?\s+(?:that|granted)\b/i.test(cc)) {
        const who = whoAlly || (/\btarget's\s+Attack Speed\b/i.test(cc) && (lastWho || sentWho) === "one" ? "one" : isFoe ? null : /\btarget's\s+Attack Speed\b/i.test(cc) && lastWho === "one" ? "one" : lastWho && /\btheir\b/i.test(cc) ? lastWho : /^(?:also\s+|afterwards,?\s+)?(?:increases?|grants?)\s+(?:the\s+)?(?:[A-Za-z0-9 ]{0,40}?\s+and\s+)?(?:Increase\s+)?Attack Speed\b|^(?:and\s+)?(?:Increase\s+)?Attack Speed\b/i.test(cc) && (lastWho || sentWho) ? lastWho || sentWho : "self");
        const flat = /Attack Speed\s+(?:is\s+)?(?:increased\s+)?by\s+\d+(?!%)|Attack Speed\s+by\s+\d+(?!%)/i.test(cc);
        if (who && !flat) push({ kind: "buff", who, turns: turnsIn(cc) ?? turnsIn(t) });
        else if (flat) push({ kind: "buff", who: "self", cond: true, flat: true });
      }
      // Slow.
      if (/Attack Speed/i.test(cc) && /\b(?:decreas|reduc|slow)\w*\b[^,]*Attack Speed|Attack Speed\s+Decrease|Decrease\s+Attack Speed|Attack Speed\s+(?:is|will\s+be)\s+(?:decreased|reduced)/i.test(cc) && !/\byour\s+Attack Speed\s+(?:is\s+)?(?:decreas|reduc)|\b(?:decreas|reduc)\w*\s+(?:the\s+)?(?:effects?|amount)\b|\beffects?\s+that\b/i.test(cc)) push({ kind: "slow", who: /\bthe\s+(?:enemy\s+target|target\s+enemy)/i.test(cc) ? "foeOne" : scope });
      // Stun.
      if (/\byou\s+(?:will\s+be|are\s+guaranteed\s+to\s+be)\s+stunned\b|\bstuns?\s+yourself\b/i.test(cc)) push({ kind: "selfstun", who: "self" });
      else if (/\bstuns?\b|\bstunning\b|\bstunned\b|Stun\s+for/i.test(cc) && !/\bwhile\s+stunned\b|\bstunned\s+(?:state|enem)|\bunder\s+(?:the\s+)?stun|\bremov\w*\s+(?:\w+\s+){0,2}stun|\bimmun|\bbecome\s+stunned|\bnot\s+stunned|\bresist|when\s+(?:you\s+are\s+)?stunned|stunned\s+enem|target\s+is\s+stunned/i.test(cc)) push({ kind: "stun", who: /^\s*stuns?\s+the\s+(?:target|enemy)\s*$/i.test(cc) && /\battacks\s+all\b/i.test(t0) ? "foeOne" : scope });
      if (!passive && /\bbecomes?\s+immune\s+to\s+(?:all\s+)?harmful\s+effects\s+for\b/i.test(cc)) push({ kind: "imm", who: "self", turns: turnsIn(cc) });
      // Immunità data.
      if (/\bImmunity\b/i.test(cc) && /\bgrant|\bgain|\bgives?\b/i.test(t) && !/\bignor|\bremoves?\s+(?:the\s+)?Immunity|\bagainst\s+(?!(?:all\s+)?harmful)|\bimmune\s+to\b|\btargets?\s+that\s+have\b|\bduration\s+of\b|\bcan'?t\b|\bcannot\b|\bunable\b/i.test(cc)) push({ kind: "imm", cond: (cond && !/\bwith\s+full\s+HP\b|\bwithout\s+harmful\b|\bno\s+harmful\s+effects\b/i.test(t0)) || /\bone\s+of\s+the\s+following\b|\bdead\s+ally\b|\ballies\s+with\s+harmful\b|\brevive/i.test(t0), who: whoAlly === "self" ? "self" : whoAlly === "all" || sentWho === "all" ? "all" : whoAlly === "one" || sentWho === "one" ? "one" : "self", turns: turnsIn(cc) ?? turnsIn(t) });
    }
  }
  // Attacco a nemici a caso + "the ally's Attack Bar": nessun alleato da scegliere, e il
  // bestiario lo segna a squadra intera (Bounty Hunter Vento).
  if (/\brandom\s+enem/i.test(desc) && !/\bally\s+target|\btarget\s+ally|\bally\s+with\b/i.test(desc) && (skill?.effects || []).some((e) => e.name === "Increase ATB" && e.aoe)) for (const x of out) if (x.kind === "bar" && x.who === "one") x.who = "all";
  // Doppioni dalla stessa frase (es. "barra" letta due volte): uno solo.
  const seen = new Set();
  return out.filter((x) => { const k = `${x.kind}|${x.who}|${x.pct}|${x.cond}|${x.text}`; if (seen.has(k)) return false; seen.add(k); return true; });
}

// --- 2) Cosa fa il tool -------------------------------------------------------
// Battaglia di prova: M (verde, prima a muovere) + alleati A e B; nemici X e Y.
// Tutti gli effetti sui nemici accesi, Effetti/ADVANCED acceso, nessun evento a mano.
function toolBehavior(rec) {
  const m = tunerShape(rec);
  const name = rec.name;
  const allHx = Object.fromEntries((m.hx || []).map((_, i) => [i, true]));
  // Skill-up della barra al massimo: il testo si confronta sempre a skill maxata.
  const card = { key: "gM", team: "green", order: 0, name, hxOn: allHx, barLv: { all: 99, one: 99, self: 99 } };
  const base = unitFromShape(m, card, { mode: "siege", adv: true });
  const U = (key, team, order, total, extra = {}) => ({ key, team, order, name: key, eff: 0, receivesBuff: true, total, ...extra });
  const M = U("gM", "green", 0, 400, { ...base, name, givesBuff: !!base.support?.buff, receivesBuff: true });
  const units = [M, U("gA", "green", 1, 200), U("gB", "green", 2, 190), U("rX", "red", 0, 300), U("rY", "red", 1, 290)];
  const rows = simulate(units, null, 12);
  const mi = rows.get("gM").findIndex((c) => c.acted);
  const seen = { bar: {}, buff: {}, push: {}, slow: {}, stun: {}, imm: {}, selfBar: null };
  if (mi >= 0) {
    for (const k of ["gA", "gB"]) {
      const c = rows.get(k)[mi] || {};
      if (c.barIn) seen.bar[k] = c.barIn;
      if (c.buffIn) seen.buff[k] = true;
      if (c.immIn) seen.imm[k] = true;
    }
    for (const k of ["rX", "rY"]) {
      const c = rows.get(k)[mi] || {};
      if (c.barOut) seen.push[k] = c.barOut;
      if (c.slowIn) seen.slow[k] = true;
      if (c.stunIn) seen.stun[k] = true;
    }
    const cm = rows.get("gM")[mi] || {};
    // La barra "a tutti" sale anche a chi la lancia: si separa da quella solo sua.
    const team = seen.bar.gA && seen.bar.gB ? Math.min(seen.bar.gA, seen.bar.gB) : 0;
    if (team && cm.barIn >= team) seen.barSelf = team;
    if (cm.barIn && cm.barIn - (seen.barSelf || 0) > 0) seen.selfBar = cm.barIn - (seen.barSelf || 0);
    if (cm.buffIn) seen.buff.gM = true;
    if (cm.immIn) seen.imm.gM = true;
    if (cm.selfStun) seen.selfStun = true;
    if ((rows.get("gM")[mi + 1] || {}).extra) seen.extra = true;
    if (["gA", "gB"].some((k) => (rows.get(k)[mi + 1] || {}).extra)) seen.allyExtra = true;
  }
  const sp = base.support || {};
  return {
    acted: mi >= 0,
    seen,
    // Cose che non si vedono in un turno solo: si leggono dall'unità.
    selfBuff: base.selfBuff || null,
    stack: base.stack || null,
    cap: !!base.spdCap,
    // Spente all'inizio ma pronte da accendere (chip "a condizione").
    toggles: { bar: !!sp.atbAllCond, one: !!sp.atbOneCond, self: !!sp.selfAtbCond, hostileCond: (base.hostileAll || []).filter((h) => h.cond).map((h) => h.kind) },
    hostileAll: base.hostileAll || [],
    adv: m.ae ? Object.keys(m.ae) : [],
    immune: base.immune || null,
    special: isFastPaceMon(name) || isJamire(name) || !!homoSkillsOf(name),
    raw: { b: m.b, a: m.a, o: m.o, ob: m.ob, sa: m.sa, im: m.im, sb: m.sb, cap: m.cap },
  };
}

// --- 3) Confronto ----------------------------------------------------------------
const WHO = { all: "a tutti gli alleati", one: "a un alleato", self: "a sé", foeAll: "a tutti i nemici", foeOne: "a un nemico" };
const KIND = { bar: "barra", selfBar: "barra", buff: "speed buff", push: "barra tolta", slow: "slow", stun: "stun", selfstun: "si stunna", imm: "immunità", cap: "speed limitata (Leo)" };
const label = (x) => `${KIND[x.kind]}${x.pct ? ` ${x.pct}%` : ""} ${WHO[x.who] || ""}`.trim();

// Passive che il tool simula a ogni turno (a ogni attacco / a fine turno).
const PASSIVE_EACH_TURN = /\bwith\s+each\s+attack\b|\bwhen(?:ever)?\s+you\s+attack\b|\bwhen(?:ever)?\s+your\s+turn\s+ends\b|\bat\s+the\s+end\s+of\s+your\s+turn\b|\bafter\s+(?:the|each)\s+attack\b|\bwith\s+an\s+attack\b/i;

// Ricarica a skill maxata, letta da sola (non dal tool).
const cdMax = (sk) => {
  const prog = Array.isArray(sk?.level_progress_description) ? sk.level_progress_description.join("\n") : String(sk?.level_progress_description || "");
  const ups = (prog.match(/Cool\s*time\s*Turn\s*-\s*1/gi) || []).length;
  return typeof sk?.cooltime === "number" && sk.cooltime > 0 ? Math.max(1, sk.cooltime - ups) : null;
};
const recFromSkills = (name, skills) => ({ name, ...fieldsFromFlags(mergeFlags(skills.map(flagsFromSkill)), mergeAdvEvents(skills.map(advEventsFromSkill))) });

// Ogni skill da sola (in gioco si usa una skill per turno), poi l'unione.
export function checkMonster(name, skills, stored = null) {
  const issues = [];
  let special = false;
  for (const [si, sk] of skills.entries()) {
    const r = checkOne(recFromSkills(name, [sk]), readSkill(sk), cdMax(sk), upsOf(sk));
    if (r.special) special = true;
    else for (const g of effectGaps(sk, r.claims, r.tool)) issues.push({ t: "effetto", c: g, x: "il bestiario lo segna su questa skill, il testo letto no", text: String(sk.description || "").slice(0, 240), sk: si + 1 });
    for (const i of r.issues) issues.push({ ...i, sk: si + 1 });
  }
  // Unione delle skill: quello che il tool tiene sul mostro (o quello salvato dalla sync).
  const merged = stored || recFromSkills(name, skills);
  const one = skills.map((sk) => recFromSkills(name, [sk]));
  const lost = (key, lbl) => {
    const have = one.map((r, i) => [i, r[key]]).filter(([, v]) => v != null && v !== false && v !== 0);
    // Due skill senza condizioni che fanno la stessa cosa: il tool deve saperle usare
    // entrambe (barra a uno: la S1 quando l'altra è in ricarica). Quelle a condizione
    // si mettono a mano in ADVANCED.
    const CK = { atbBoost: "atbBoostCond", atbOne: "atbOneCond" };
    const sure = have.filter(([i, v]) => !(CK[key] && one[i][CK[key]]) && !v?.cond);
    if (have.length && (merged[key] == null || merged[key] === false)) issues.push({ t: "unione", c: lbl, x: `S${have[0][0] + 1} lo fa ma il mostro nel tool no` });
    else if (sure.length > 1 && !(key === "atbOne" && merged.atbOneAlt) && !(key === "selfAtb" && merged.selfAtbMore) && !(key === "immGrant" && merged.immMore)) issues.push({ t: "unione", c: lbl, x: `più skill lo fanno (${sure.map(([i, v]) => `S${i + 1} ${JSON.stringify(v)}`).join(", ")}); il tool ne usa una sola` });
  };
  lost("spdBuff", "speed buff a tutti"); lost("atbBoost", "barra a tutti"); lost("atbOne", "barra a un alleato");
  lost("selfAtb", "barra a sé"); lost("immGrant", "immunità"); lost("selfBuff", "speed buff a sé");
  return { issues, special };
}

// Potenziamenti della skill al massimo, letti qui da soli.
const upsOf = (sk) => {
  const l = [].concat(sk?.level_progress_description || []).join("\n");
  const sum = (re) => [...l.matchAll(re)].reduce((a, m) => a + Number(m[1]), 0);
  return { bar: 1 + sum(/Attack Bar Recovery \+(\d+)%/g) / 100, rate: sum(/Effect Rate \+(\d+)%/g) };
};
// Terzo testimone: gli effetti ufficiali del bestiario. Se la skill ne ha uno che
// cambia i turni, almeno una frase letta deve parlarne.
const FX = [
  [/^Increase ATB$/, "Increase ATB", (c) => c.kind === "bar" || c.kind === "selfBar"],
  [/^Additional Turn$/, "Additional Turn", (c) => c.kind === "selfBar" || c.extra],
  [/^(?:Decrease|Absorb) ATB$/, "Decrease ATB", (c) => c.kind === "push" || c.kind === "selfBar" || c.kind === "bar"],
  [/^Decrease ATK SPD$/, "Decrease ATK SPD", (c) => c.kind === "slow"],
  [/^Increase ATK SPD$/, "Increase ATK SPD", (c) => c.kind === "buff"],
  [/^Stun$/, "Stun", (c) => c.kind === "stun" || c.kind === "selfstun"],
  [/^Immunity$/, "Immunity", (c) => c.kind === "imm"],
];
// Etichette del bestiario controllate a mano che non cambiano i turni in modo simulabile
// (o sbagliate): [effetto, pezzo di testo della skill].
const FX_KNOWN = [
  ["Additional Turn", /1 additional attack is added/i], // Crane: è un attacco in più, non un turno
  ["Decrease ATB", /^Gains Knowledge by the number/i], // Geldnir: conta solo il Knowledge
  ["Decrease ATB", /^Attacks the enemy 2 times to decrease Attack Power/i], // Seal 2A: è l'attacco, non la barra
  ["Decrease ATB", /^Attacks with claws and stuns the enemy if the attack lands/i], // Varus 2A: nel testo non c'è barra
  ["Increase ATB", /each attack decreases the Attack Bar by 15%/i], // Karnal: è la barra tolta
  ["Increase ATB", /^Balances the HP and the Attack Bar of the target ally/i], // Chasun: pareggia, dipende dalla barra del momento
  ["Decrease ATK SPD", /one of the following harmful effects/i], // Kiki: effetto a caso
  ["Increase ATK SPD", /^Spooky ghosts appear/i], // Devil Maiden Vento: è lo slow
  ["Immunity", /Revives with invincibility and Immunity/i], // Sian: solo quando muore
  ["Immunity", /ignores all harmful effects excluding the Oblivion/i], // Cayde
  ["Stun", /with Sleep, Increased chances of landing/i], // Akia: è il sonno
  ["Stun", /Once the Thunderer state ends, you become stunned/i], // a fine stato, non si sa quando
];
function effectGaps(sk, claims, tool = null) {
  const out = [];
  // Va bene anche se il tool ce l'ha già da accendere a mano (chip a condizione o ADVANCED).
  const adv = tool?.adv || [], hx = tool?.hostileAll || [];
  const byHand = { "Increase ATB": adv.includes("ally") || adv.includes("bar"), "Additional Turn": adv.includes("bar") || !!tool?.toggles.self, "Decrease ATB": adv.includes("push") || adv.includes("bar"), "Decrease ATK SPD": adv.includes("spd") || hx.some((h) => h.kind === "slow"), "Increase ATK SPD": adv.includes("spd") || adv.includes("buff"), Stun: hx.some((h) => h.kind === "stun"), Immunity: !!tool?.immune };
  for (const [re, name, ok] of FX) if ((sk.effects || []).some((e) => re.test(e.name || "")) && !claims.some(ok) && !byHand[name] && !FX_KNOWN.some(([n, t]) => n === name && t.test(sk.description || ""))) out.push(name);
  return out;
}

function checkOne(rec, claims, cd, ups = { bar: 1, rate: 0 }) {
  const tool = toolBehavior(rec);
  const issues = [];
  if (tool.special) return { claims, tool, issues, special: true };
  const used = new Set();
  const nAllies = (o) => Object.keys(o).filter((k) => k !== "gM").length;
  const sayMissing = (c, extra = "") => issues.push({ t: "manca", c: label(c), x: extra, text: c.text });
  for (const c of claims) {
    const live = !c.cond && (c.always || !c.passive || PASSIVE_EACH_TURN.test(c.text));
    if (live) {
      if (c.kind === "bar") {
        const got = nAllies(tool.seen.bar);
        if (c.who === "all" && got < 2) sayMissing(c, got ? "la dà solo a uno" : "non la dà");
        else if (c.who === "one" && got !== 1) sayMissing(c, got ? "la dà a tutti" : "non la dà");
        else if (c.who === "all" && !c.noSelf && !tool.seen.barSelf) { used.add("bar"); issues.push({ t: "bersaglio", c: label(c), x: "nel tool chi la lancia non la riceve", text: c.text }); }
        else if (c.who === "all" && c.noSelf && tool.seen.barSelf) { used.add("bar"); issues.push({ t: "bersaglio", c: label(c), x: "la skill esclude chi la lancia, il tool gliela dà", text: c.text }); }
        else if (c.extra && !tool.seen.allyExtra) { used.add("bar"); issues.push({ t: "manca", c: "turno extra all'alleato", x: "il tool gli riempie solo la barra", text: c.text }); }
        else { used.add("bar"); const v = Object.values(tool.seen.bar)[0]; const want = c.pct && c.pct < 100 ? c.pct * ups.bar : null; if (want && v && Math.abs(v - want) > 0.2) issues.push({ t: "valore", c: label(c), x: `al massimo ${Math.round(want * 10) / 10}%, nel tool ${v}%`, text: c.text }); }
      } else if (c.kind === "selfBar") {
        if (tool.seen.selfBar) {
          used.add("selfBar");
          if (c.pct && c.pct < 100 && Math.abs(tool.seen.selfBar - c.pct * ups.bar) > 0.2 && !claims.some((d) => d !== c && !d.cond && (d.kind === "selfBar" || d.absorb))) issues.push({ t: "valore", c: label(c), x: `al massimo ${Math.round(c.pct * ups.bar * 10) / 10}%, nel tool ${tool.seen.selfBar}%`, text: c.text });
          if (c.extra && !tool.seen.extra) issues.push({ t: "manca", c: "turno extra immediato", x: "il tool gli riempie solo la barra", text: c.text });
        }
        else if (c.pct == null && (tool.adv.includes("bar") || tool.hostileAll.some((h) => h.absorb))) used.add("selfBar"); // quantità non scritta: in ADVANCED
        else sayMissing(c);
      } else if (c.kind === "buff") {
        const got = nAllies(tool.seen.buff);
        if (c.who === "all" && got < 2) sayMissing(c, got ? "lo dà solo a uno" : "non lo dà");
        else if (c.who === "one" && got !== 1) sayMissing(c, got ? "lo dà a tutti" : "non lo dà");
        else if (c.who === "self" && !tool.selfBuff) sayMissing(c);
        else used.add(c.who === "self" ? "selfBuff" : "buff");
      } else if (c.kind === "selfstun") {
        if (!tool.seen.selfStun) sayMissing(c); else used.add("selfstun");
      } else if (c.kind === "push" || c.kind === "slow" || c.kind === "stun") {
        const o = tool.seen[c.kind]; const got = Object.keys(o).length;
        const hx = tool.hostileAll.filter((h) => h.kind === (c.kind === "push" ? "atb" : c.kind));
        if (!got && c.kind === "push" && c.pct == null && tool.adv.includes("push")) used.add("push"); // quantità non scritta: in ADVANCED
        else if (!got && !hx.length) sayMissing(c);
        else if (!got && hx.every((h) => h.cond)) issues.push({ t: "spento", c: label(c), x: "il tool la tiene a condizione", text: c.text });
        else {
          used.add(c.kind);
          // Probabilità: se la frase ne scrive una sola, il tool deve avere quella (al massimo).
          const ch = [...c.text.matchAll(/(\d+)%\s+chance/gi)].map((m) => Number(m[1]));
          if (ch.length === 1 && hx.length && !hx.some((h) => h.chance === Math.min(100, ch[0] + ups.rate) || h.chance === 100)) issues.push({ t: "probabilità", c: label(c), x: `scritta ${ch[0]}%, al massimo ${Math.min(100, ch[0] + ups.rate)}%, nel tool ${hx.map((h) => h.chance).join("/")}%`, text: c.text });
          if (c.who === "foeAll" && got === 1 && hx.every((h) => !h.aoe)) issues.push({ t: "bersaglio", c: label(c), x: "nel tool a un nemico solo", text: c.text });
          if (c.who === "foeOne" && got === 2 && hx.every((h) => h.aoe)) issues.push({ t: "bersaglio", c: label(c), x: "nel tool a tutti i nemici", text: c.text });
          if (c.kind === "push" && c.pct && hx.length && !hx.some((h) => h.pct === c.pct || (h.hits > 1 && h.pct * h.hits === c.pct))) issues.push({ t: "valore", c: label(c), x: `nel tool ${hx.map((h) => h.pct).join("/")}%`, text: c.text });
        }
      } else if (c.kind === "imm") {
        const got = Object.keys(tool.seen.imm).length;
        if (!got) sayMissing(c);
        else if (c.who === "one" && (got !== 1 || tool.seen.imm.gM)) { used.add("imm"); issues.push({ t: "bersaglio", c: label(c), x: tool.seen.imm.gM ? "nel tool se la dà lui" : "nel tool a tutti", text: c.text }); }
        else if (c.who === "self" && !tool.seen.imm.gM) { used.add("imm"); issues.push({ t: "bersaglio", c: label(c), x: "nel tool va a un altro", text: c.text }); }
        else { used.add("imm"); if (c.who === "all" && got < 3) issues.push({ t: "bersaglio", c: label(c), x: "nel tool solo a sé", text: c.text }); }
      } else if (c.kind === "cap") { if (!tool.cap) sayMissing(c); else used.add("cap"); }
    } else {
      // A condizione: nel tool spenta (chip da accendere) o in ADVANCED; mai accesa da sola.
      const advK = { bar: "ally", selfBar: "bar", buff: c.who === "self" ? "spd" : "buff", push: "push", slow: "push", stun: "push", imm: null, cap: null }[c.kind];
      const inAdv = (advK && tool.adv.includes(advK)) || ((c.kind === "bar" || c.kind === "selfBar") && (tool.adv.includes("ally") || tool.adv.includes("bar"))) || (c.kind === "buff" && (tool.adv.includes("spd") || tool.adv.includes("buff") || !!tool.stack));
      // A condizione ma il tool la fa da sola: come lo speed buff di Fern.
      const auto = (c.kind === "bar" && nAllies(tool.seen.bar) && !claims.some((d) => d.kind === "bar" && !d.cond)) || (c.kind === "selfBar" && tool.seen.selfBar && !claims.some((d) => !d.cond && (d.kind === "selfBar" || d.absorb))) && !tool.hostileAll.some((h) => h.absorb) || (c.kind === "buff" && c.who === "self" && !c.flat && tool.selfBuff && !claims.some((d) => d.kind === "buff" && !d.cond && !d.passive)) || (c.kind === "buff" && c.who !== "self" && nAllies(tool.seen.buff) && !claims.some((d) => d.kind === "buff" && !d.cond));
      if (auto) { issues.push({ t: "sempre acceso", c: label(c), x: "succede solo a condizione, il tool la fa sempre", text: c.text }); used.add({ bar: "bar", selfBar: "selfBar", buff: c.who === "self" ? "selfBuff" : "buff" }[c.kind]); }
      const toggle = (c.kind === "bar" && (c.who === "all" ? tool.toggles.bar : tool.toggles.one)) || (c.kind === "selfBar" && tool.toggles.self) || ((c.kind === "push" || c.kind === "slow" || c.kind === "stun") && tool.hostileAll.some((h) => h.kind === (c.kind === "push" ? "atb" : c.kind))); // si accende a mano
      if (!inAdv && !toggle && c.kind !== "stun" && c.kind !== "slow" && c.kind !== "imm") issues.push({ t: "condizione", c: label(c), x: "non c'è né spenta né in ADVANCED", text: c.text });
      if (c.kind === "bar") used.add("barCond");
      if (c.kind === "selfBar") used.add("selfBarCond");
      if (c.kind === "buff") used.add(c.who === "self" ? "selfBuffCond" : "buffCond");
      if (c.kind === "push" || c.kind === "slow" || c.kind === "stun") used.add(c.kind + "Cond");
    }
  }
  // Ricarica: quella del tool deve essere quella della skill maxata.
  if (cd != null) {
    const r = tool.raw;
    const cds = [r.b && ["speed buff", rec.spdBuffCd], r.a > 0 && ["barra a tutti", rec.atbBoostCd], r.o > 0 && ["barra a uno", rec.atbOneCd]].filter(Boolean);
    for (const [lbl, v] of cds) if (v != null && v !== cd) issues.push({ t: "ricarica", c: lbl, x: `skill ${cd}, nel tool ${v}` });
  }
  // Cose che il tool fa da solo e che la skill non dice (come Dova: buff a tutti).
  const s = tool.seen;
  if (nAllies(s.bar) && !used.has("bar")) issues.push({ t: "in più", c: `barra ${nAllies(s.bar) > 1 ? "a tutti" : "a un alleato"}`, x: "il tool la dà ma la skill non lo dice così" });
  if (nAllies(s.buff) && !used.has("buff")) issues.push({ t: "in più", c: `speed buff ${nAllies(s.buff) > 1 ? "a tutti" : "a un alleato"}`, x: "il tool lo dà ma la skill non lo dice così" });
  if (s.selfBar && !used.has("selfBar") && !tool.hostileAll.some((h) => h.absorb)) issues.push({ t: "in più", c: "barra a sé", x: "il tool la dà ma la skill non lo dice" });
  if (tool.selfBuff && !used.has("selfBuff") && !used.has("buff")) issues.push({ t: "in più", c: "speed buff a sé", x: "il tool lo dà ma la skill non lo dice" });
  for (const k of ["push", "slow", "stun"]) if (Object.keys(s[k]).length && !used.has(k) && !used.has(k + "Cond")) issues.push({ t: "in più", c: KIND[k], x: "il tool lo fa ma la skill non lo dice" });
  if (Object.keys(s.imm).length && !used.has("imm")) issues.push({ t: "in più", c: "immunità", x: "il tool la dà ma la skill non lo dice" });
  return { claims, tool, issues };
}
