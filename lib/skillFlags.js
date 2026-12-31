// Speed tuner (21/12/2026, Flora + Roberto): dagli effetti delle skill di
// SWARFARM si capisce da soli chi può dare SPEED BUFF agli alleati e chi
// AVANZA LA BARRA (ATB) degli alleati, e chi ignora la DEF in base alla
// differenza di speed (Ciri/Rigna). Così nel tool le opzioni compaiono solo
// se un mostro della squadra le ha davvero, senza liste scritte a mano.
//
// Si legge sia la descrizione (testo in inglese del gioco) sia, se c'è, la
// lista "effects" della skill: SWARFARM non è sempre uniforme, quindi uno
// dei due basta. Funzioni pure: nessuna chiamata di rete qui.

const ALLY = "(?:all\\s+)?(?:your\\s+)?(?:ally|allies|ally monsters|allied monsters)";

// Barra (ATB) agli alleati, frase per frase (Flora, 21/12/2026: la lista
// ?supports=1 mostrava errori: Nezuko/Horus "riempie la barra di UN alleato"
// letta come +100% a tutti, Twin Angels +12% a uno come a tutti...).
// Per ogni "aumenta/riempie/recupera ... Attack Bar" si capisce:
//  - a chi: tutti gli alleati / un alleato (bersaglio, barra più bassa/alta)
//    / solo sé stesso (ignorato);
//  - quanto: "by N%", "N% of the Attack Bar", "fills up" = 100;
//  - se è condizionale: frase che inizia con "If/When...", oppure "per",
//    "for each", "every time", "in proportion", "allies with full HP"...
export const ATB_COND = /\bwinning\b|\blosing\b|\bat random\b|\bif\b|\bfor each\b|\bper\b|\bwhen(?:ever)?\b|\bupon\b|\beach time\b|\bevery time\b|\bwith an?\s+\d+%\s+chance\b|\bin proportion\b|\baccording to\b|\ballies\s+(?:with|without)\b/i;
export function atbFromDesc(desc) {
  const res = { all: [], one: [] };
  const sents = normDesc(desc).split(/(?<=[.!])\s+/);
  for (const [iSent, sent] of sents.entries()) {
    if (/\b(?:winning|losing)\s+side\b/i.test(sent)) continue; // duello (Drakan Buio): si mette in ADVANCED
    const prevAll = /\ball(?:\s+other)?\s+allies\b/i.test(sents[iSent - 1] || "") && !/\benem|\bally\b/i.test(sent);
    // Il verbo più vicino prima di "Attack Bar" (non uno di un effetto prima).
    const re = /\b(?:increas(?:e|es|ed|ing)|fill(?:s|ed|ing)?|recover(?:s|ed|ing)?)\b((?:(?!\b(?:increas|fill|recover))[^.]){0,90}?)Attack Bars?\b/gi;
    const hits = [];
    let m;
    while ((m = re.exec(sent))) hits.push({ i: m.index, end: re.lastIndex, span: m[0] });
    const pv = /Attack Bars?\b([^.]{0,60}?)\bwill be (?:increased|recovered)\b/gi;
    while ((m = pv.exec(sent))) hits.push({ i: m.index, end: pv.lastIndex, span: sent.slice(Math.max(0, m.index - 40), pv.lastIndex), passive: true });
    for (const h of hits) {
      // span must not cross another effect (e.g. "increases the Attack Speed ... Attack Bar")
      const between = h.span.replace(/Attack Bars?$/i, "");
      // "Attack Power for 3 turns and Attack Bar by 30%": va bene se la barra è subito dopo "and".
      if (!h.passive && /Attack Speed|Defense|Attack Power|cooldown|cool time|Critical/i.test(between) && !/\band\s+(?:the\s+|their\s+)?$/i.test(between)) continue;
      // "increase their chance of landing a Glancing Hit ... and decrease their Attack Bar": la barra va GIÙ ai nemici (Fern/Ruhe Buio S3).
      if (/\b(?:decreas|reduc|absorb|steal)\w*\b|\bchance\b|\benem/i.test(between)) continue;
      const rest = sent.slice(h.end);
      // percent
      let pct = null;
      const pm = rest.match(/^([^.]*?)\bby\s+(?:up\s+to\s+)?(\d+)%/i);
      // "...Attack Bar of an ally and recovers HP by 50%": quel 50% è degli HP.
      if (pm && !/\brecovers?\b|\band\s+(?:grants|removes|decreases|increases)\b/i.test(pm[1])) pct = Number(pm[2]);
      const pre = h.span.match(/(\d+)%\s+of\s+the\s+Attack Bar/i);
      if (pre) pct = Number(pre[1]);
      if (pct == null && /\bfill|fully|to the MAX/i.test(h.span + rest.slice(0, 40))) pct = 100;
      if (pct == null) continue;
      // target
      const tgtText = (h.span + " " + rest.split(/\bby\s+(?:up\s+to\s+)?\d+%/i)[0]).slice(0, 160);
      const sentAllyTarget = /ally targets?|target ally|the ally target/i.test(sent);
      let kind = null, rule = null;
      if (/all(?:\s+other)?\s+allies|allies'|other allies|allies\s+(?:with|without)|\bthe allies\b/i.test(tgtText)) kind = "all";
      else if (/\btheir\b/i.test(tgtText) && !sentAllyTarget && (/allies/i.test(sent) || prevAll)) kind = "all"; // Kovarci: "Additionally, increases their Attack Bar"
      else if (/\ban?\s+ally\b|ally target|target ally|the ally\b|the ally's|the ally’s|the target's|\bits\b|ally targets|\btheir\b/i.test(tgtText)) kind = "one";
      else if (/all allies/i.test(sent) && !/your Attack Bar/i.test(tgtText)) kind = "all";
      else continue; // solo "your Attack Bar", o nemici
      if (/lowest Attack Bar/i.test(tgtText)) rule = "lowest";
      else if (/highest Attack Bar/i.test(tgtText)) rule = "highest";
      // condition: sentence opens with a condition, or the clause after has one
      const clauseEnd = rest.split(/,|;|\band\s+(?:recovers|increases|grants|removes|decreases|creates|reduces|revives)\b/i)[0];
      const cond = /^\s*(?:if|when|whenever|each time|every time)\b/i.test(sent);
      const condAll = cond || ATB_COND.test(tgtText) || ATB_COND.test(clauseEnd);
      res[kind].push({ pct, cond: condAll, rule });
    }
  }
  return res;
}


// Speed buff alla squadra, anche scritto in mezzo ad altri effetti
// (Flora, 26/12/2026: Adrian "Increases the Attack Speed and Critical Rate of
// all allies", Adriana "Grants Increase Attack Power, Increase Attack Speed,
// and Immunity on all allies").
export function spdBuffAllyIn(text) {
  const sents = String(text || "").split(/(?<=[.!])\s+/);
  return sents.some((sent, i) => {
    if (/\bdecreas\w*\s+(?:the\s+)?(?:\w+'s\s+)?Attack Speed/i.test(sent) && !/increas\w*[^.]*Attack Speed/i.test(sent)) return false;
    const prev = sents[i - 1] || "";
    return new RegExp(`\\b(?:increase|grant)s?\\s+(?:the\\s+)?(?:[A-Za-z ]{3,40}?(?:,\\s*|\\s+and\\s+))?Attack Speed\\b[^.]{0,70}?\\b(?:of|on|to)\\s+${ALLY}`, "i").test(sent)
      || new RegExp(`\\bgrants?\\b[^.]{0,80}?\\bIncrease(?:d)?\\s+Attack Speed\\b[^.]{0,80}?\\b(?:on|to)\\s+${ALLY}`, "i").test(sent)
      // "Increases all allies' Attack Speed for 2 turns."
      || /\b(?:increase|grant)s?\s+(?:the\s+)?all(?:\s+other)?\s+allies'\s+(?:[A-Za-z ]{3,30}?\s+and\s+)?Attack Speed/i.test(sent)
      // "Increases the Defense of all allies for 1 turn and Attack Speed for 1 turn."
      || /\b(?:increase|grant)s?\s+the\s+[A-Za-z ]{3,30}?\s+of\s+all(?:\s+other)?\s+allies\b[^.]{0,40}?\band\s+(?:their\s+)?Attack Speed\b/i.test(sent)
      // "...of all allies by 15% each and increases their Attack Speed", o "Also increases their Attack Speed" dopo una frase sugli alleati.
      || (/\b(?:increase|grant)s?\s+their\s+(?:Attack Power\s+and\s+)?Attack Speed\b/i.test(sent) && /\ball(?:\s+other)?\s+allies\b/i.test(sent + " " + prev) && !/enem/i.test(sent));
  });
}

// Speed buff a sé stesso: "increases your (Attack Power and) Attack Speed for
// 2 turns", "grants yourself Increase Attack Speed and Immunity for 2 turns".
const SELF_SPD_BUFF = /increases?\s+your\s+(?:[A-Za-z ]{3,30}?\s+and\s+)?Attack Speed\s+for\s+\d+\s+turns?|grants?\s+yourself\s+[^.]{0,40}?Increase(?:d)?\s+Attack Speed[^.]{0,40}?for\s+\d+\s+turns?/i;
// Anche senza "your", se la frase non nomina alleati né nemici: "Increases the
// Attack Speed for 2 turns with quick footwork" (Lo), "...to increase the Attack
// Power and Attack Speed for 3 turns" (Zephicus), "Also grants Vampire and
// Increase Attack Speed for 2 turns" dopo "on yourself" (Gollum).
export function isSelfSpdBuff(sent, prev = "") {
  if (SELF_SPD_BUFF.test(sent)) return true;
  if (/\ball(?:y|ies)\b|enem|target|their/i.test(sent)) return false;
  if (/^(?:also\s+)?increases?\s+the\s+(?:[A-Za-z ]{3,30}?\s+and\s+)?Attack Speed\s+for\s+\d+\s+turns?/i.test(sent)) return true;
  if (/^(?:also\s+)?your\s+Attack Speed\s+will\s+be\s+increased\b[^.]*for\s+\d+\s+turns?/i.test(sent)) return true;
  if (/\bto\s+increase\s+the\s+(?:[A-Za-z ]{3,30}?\s+and\s+)?Attack Speed\s+for\s+\d+\s+turns?/i.test(sent)) return true;
  if (/^also\s+grants?\s+[^.]{0,40}?Increase(?:d)?\s+Attack Speed\s+for\s+\d+\s+turns?/i.test(sent) && /\byourself\b/i.test(prev)) return true;
  return false;
}

// Passiva in più frasi: "When an ally takes fatal damage..., Afterwards, increases
// your Attack Speed" (Fern): vale solo se succede l'evento della frase prima.
const afterEvent = (sents, i) => /^(?:afterwards|in addition|also|additionally|then|at this time)\b/i.test(sents[i] || "")
  && sents.slice(0, i).some((x) => /\bif\b|\bwhen(?:ever)?\b|\beach\s+time\b/i.test(x.replace(/\bwhen(?:ever)?\s+you\s+attack(?:\s+the\s+enemy)?(?:\s+on\s+your\s+turn)?\b|\bwhenever\s+your\s+turn\s+ends\b/gi, "")));

// Somma dei potenziamenti della skill al massimo.
export function skillUps(skill) {
  const p = skill?.level_progress_description;
  const list = Array.isArray(p) ? p : String(p || "").split("\n");
  const sum = (re) => list.reduce((a, x) => a + (re.test(x) ? Number((x.match(/\+\s*(\d+)\s*%/) || [])[1] || 0) : 0), 0);
  const barSteps = list.filter((x) => /Attack Bar Recovery/i.test(x)).map((x) => Number((x.match(/\+\s*(\d+)\s*%/) || [])[1] || 0)).filter(Boolean);
  return { barMul: 1 + sum(/Attack Bar Recovery/i) / 100, rateUp: sum(/Effect Rate/i), barSteps };
}

// Turno in più: "gains a turn instantly", "gets another turn", "get an extra turn"...
// Non quando è un nemico o un alleato a prenderlo.
export function extraTurnIn(sent) {
  const m = /\b(?:gain(?:s|ing)?|gets?|acquires?|recovers?|grants?\s+you)\s+(?:(?:an?\s+)?(?:another|extra|additional)\s+turn\b|an?\s+turn\s+(?:instantly|immediately)\b)|\b(?:instantly|immediately)\s+(?:gains?|gets?|recovers?|grants?\s+you)\s+(?:an?|another)\s+(?:extra\s+|additional\s+)?turn\b|^gains?\s+a\s+turn\s+with\s+an?\s+\d+%\s+chance|\brecovers?\s+(?:a|your)\s+turn\b/i.exec(sent);
  return !!m && !/\b(?:enem(?:y|ies)|all(?:y|ies)|target)\s*$/i.test(sent.slice(0, m.index));
}

// Barra alla squadra MENO chi la lancia: "all allies, excluding yourself", "other allies".
export const barNoSelf = (x) => /Attack Bars?\b/i.test(x) && /\ballies\b[^.]*?\b(?:excluding|except)\s+yourself\b|\bother\s+allies\b/i.test(x);

// Stesse parole per le stesse cose: "attack gauge" = Attack Bar (Dona), "by at least 15%" = 15%.
export const normDesc = (d) => String(d || "").replace(/\battack\s+gauge\b/gi, "Attack Bar").replace(/\bby\s+at\s+least\s+(?=\d)/gi, "by ");

// Turno regalato a un alleato: "grants a turn instantly" con un alleato bersaglio (Elenoa,
// Jaduel, Dark Undine). cond = solo se lo resuscita o lo si usa su un vivo (Dark Undine).
function allyTurnIn(desc) {
  const hit = desc.split(/(?<=[.!])\s+/).filter((t) => /\bgrants?\s+a\s+turn\s+(?:instantly|immediately)\b/i.test(t) && /\bally\b/i.test(t));
  if (!hit.length) return null;
  return { cond: hit.every((t) => /\bdead\s+ally\b|\brevives?\b|\bif\b|\bwhen\b/i.test(t)) };
}

export function flagsFromSkill(skill) {
  const desc = normDesc(skill?.description);
  const effects = Array.isArray(skill?.effects) ? skill.effects : [];
  const effName = (e) => String(e?.effect?.name || e?.name || "");
  const out = { spdBuff: false, atbBoost: null, defIgnoreSpd: false, spdBuffCd: null, atbBoostCd: null, atbOne: null, atbOneCd: null };
  // Ricarica a skill MAXATA (Flora, 21/12/2026: Konamiya in gioco "Reusable in
  // 2 turns", SWARFARM base 4): si tolgono i "Cooltime Turn -1" degli skill-up.
  const prog = Array.isArray(skill?.level_progress_description) ? skill.level_progress_description.join("\n") : String(skill?.level_progress_description || "");
  const cdUps = (prog.match(/Cool\s*time\s*Turn\s*-\s*1/gi) || []).length;
  const cdTurns = typeof skill?.cooltime === "number" && skill.cooltime > 0 ? Math.max(1, skill.cooltime - cdUps) : null;
  // Skill maxate (31/12/2026): "Attack Bar Recovery +5%" si moltiplica sul valore base
  // (Bernard 2A 30% -> 34,5%), "Effect Rate +10%" si somma alla probabilità.
  const { barMul, rateUp, barSteps } = skillUps(skill);
  // Skill-up della barra: base e gradini, per scegliere nel tool quanti ne ha il mostro
  // (Andrei, 31/12/2026). I valori letti qui restano a skill maxata.
  const steps = (kind, base) => {
    if (barSteps.length && base > 0 && base < 100) out.barUps = { ...out.barUps, [kind]: { b: base, u: barSteps } };
    else if (out.barUps) delete out.barUps[kind];
  };
  const up = (p) => (p >= 100 ? p : Math.round(p * barMul * 100) / 100);
  // Passive o condizionate ("se...", "quando..."): non si simulano come skill usate a ogni turno.
  const passive = !!skill?.passive;

  // --- Speed buff agli alleati ---
  const spdText = spdBuffAllyIn(desc)
    || new RegExp(`${ALLY}'?\\s*(?:'s\\s+)?Attack Speed`, "i").test(desc) && /increase/i.test(desc) && !/decreas\w*\s+(?:the\s+)?(?:\w+'s\s+)?Attack Speed/i.test(desc);
  // Anche senza effetti del bestiario: frase con "all allies" + aumento Attack Speed
  // senza condizioni (Berenice, Wayne, Craig…).
  const spdSent = desc.split(/(?<=[.!])\s+/).some((t) => /\ball\s+(?:other\s+)?allies\b|\ballies'/i.test(t)
    && /increas\w*[^.]*Attack Speed/i.test(t) && !/decreas\w*[^.]*Attack Speed|enem(?:y|ies)'?s?\s+Attack Speed|effects of|one of the following|random|for each|whenever|\bif\b|\bwhen\b|proportion|according/i.test(t));
  const spdEff = effects.some((e) => /increase\s+(?:atk\s*spd|attack\s*speed)/i.test(effName(e)) && !e?.self_effect);
  // Speed buff a UN solo alleato, quello che riceve la barra (Dova: "Fills up an
  // ally's Attack Bar to the MAX and increases the target's Attack Speed"): non è
  // un buff di squadra, va con "ATK bar 1" (Flora, 31/12/2026).
  const oneSpd = !/\ball\s+(?:other\s+)?allies\b|\ballies'/i.test(desc)
    && /\ban?\s+ally\b|\bally\s+target\b|\btarget\s+ally\b/i.test(desc)
    && /\b(?:increase|grant)s?\s+(?:the\s+target's|its|the)\s+Attack Speed|Increase(?:d)?\s+Attack Speed/i.test(desc);
  if (oneSpd && (spdEff || /Attack Speed/i.test(desc)) && !spdBuffAllyIn(desc)) {
    const d = desc.match(/Attack Speed[^.]*?for\s+(\d+)\s+turns?/i);
    out.oneBuff = d ? Number(d[1]) : 2;
  } else if (spdText || spdSent || (spdEff && /\ball\s+(?:other\s+)?allies\b|\ballies'|\ballies\b(?![^.]*\bexcept\b)/i.test(desc))) out.spdBuff = true;
  // Effetto "speed buff" del bestiario ma su UN alleato (senza barra): resta per ADVANCED.
  // Durata dello speed buff (Flora, 21/12/2026: non è infinito). "...Attack
  // Speed ... for 2 turns"; se non c'è scritto si assume 2 (il caso normale).
  if (out.spdBuff) {
    // "all allies, excluding yourself" / "all other allies except yourself" (Mirinae, Dice Magician Luce).
    if (desc.split(/(?<=[.!])\s+/).some((x) => /Attack Speed/i.test(x) && /\b(?:excluding|except)\s+yourself\b/i.test(x))) out.spdBuffNoSelf = true;
    const d = desc.match(/Attack Speed[^.]*?for\s+(\d+)\s+turns?/i);
    out.spdBuffTurns = d ? Number(d[1]) : 2;
  }

  // --- Barra agli alleati (vedi atbFromDesc) ---
  {
    const r = atbFromDesc(desc);
    const pick = (list) => {
      if (!list.length) return null;
      const sure = list.filter((x) => !x.cond);
      const pool = sure.length ? sure : list;
      return pool.reduce((a, b) => (b.pct > a.pct ? b : a));
    };
    const all = pick(r.all), one = pick(r.one);
    if (all) { steps("all", all.pct); out.atbBoost = up(all.pct); out.atbBoostCond = !!all.cond; }
    if (one) { steps("one", one.pct); out.atbOne = up(one.pct); out.atbOneCond = !!one.cond; out.atbOneRule = one.rule || null; }
  }
  {
    const at = allyTurnIn(desc);
    if (at) { out.atbOne = 100; out.atbOneCond = at.cond; out.atbOneRule = null; out.oneExtra = true; }
    // "increases the ally's Attack Bar by 25%" in un attacco a nemici a caso (Bounty Hunter
    // Vento): non si sceglie nessun alleato e il bestiario lo segna a tutta la squadra.
    else if (out.atbOne != null && out.atbBoost == null && !/\bally\s+targets?\b|\btarget\s+ally\b|\bally\s+with\b|\bto\s+an?\s+ally\b|\bof\s+an?\s+ally\b/i.test(desc) && /\brandom\s+enem/i.test(desc) && effects.some((e) => /^Increase ATB$/i.test(effName(e)) && e.aoe)) {
      out.atbBoost = out.atbOne; out.atbBoostCond = out.atbOneCond; out.atbOne = null;
    }
  }
  if (out.atbOne != null) out.atbOneCd = cdTurns ?? 1;

  // Effetti di squadra che arrivano da una passiva: dipendono da condizioni
  // (morte di un alleato, inizio battaglia...) che il tool non simula.
  if (passive) {
    out.spdBuff = false; out.atbBoost = null; out.atbOne = null;
    // Eccezione: barra agli alleati a fine di OGNI tuo turno (Horus Luce, Wedjat).
    for (const sent of desc.split(/(?<=[.!])\s+/)) {
      const mm = sent.match(/^Increases\s+the\s+Attack Bar\s+of\s+(?:all\s+)?allies\s+by\s+(\d+)%\s+whenever\s+your\s+turn\s+ends\.?$/i);
      if (mm) { out.atbBoost = Number(mm[1]); out.atbBoostCond = false; out.atbBoostCd = 1; out.atbPassive = true; }
    }
  }
  if (out.atbOne != null) out.atbOneCd = cdTurns ?? 1;
  if (out.spdBuff) out.spdBuffCd = cdTurns;
  // Frase della skill da cui si è capito che è un supporto (per controllarle tutte).
  if (out.spdBuff || out.atbBoost != null || out.atbOne != null) {
    out.supText = desc.split(/(?<=[.!])\s+/).filter((x) => /Attack Speed|Attack Bar/i.test(x)).map((x) => x.trim()).slice(0, 3);
  }
  if (out.atbBoost != null && desc.split(/(?<=[.!])\s+/).some((x) => barNoSelf(x))) out.atbBoostNoSelf = true;
  if (out.atbBoost != null && !out.atbPassive) out.atbBoostCd = cdTurns ?? 1;

  // --- Speed che cambia da sola in battaglia (Chilling, Light Ciri...): si
  // salva la frase della skill per rivederle tutte e dare a ognuna la sua regola.
  const selfSpd = desc.split(/(?<=[.!])\s+/).filter((sent) =>
    /Attack Speed/i.test(sent)
    && /(?:your|own|this monster's|its)\s+Attack Speed\s+(?:increases|is increased|by)|increases\s+your\s+Attack Speed|Attack Speed\s+increases\s+(?:by|in proportion|according)|Attack Speed\s+(?:is\s+)?(?:increased|decreased)\s+(?:by|according|in proportion)/i.test(sent)
    && !new RegExp(ALLY, "i").test(sent));
  if (selfSpd.length) out.selfSpd = selfSpd.map((x) => x.trim()).slice(0, 3);

  // --- Speed buff a SÉ STESSO ("increases your Attack Speed for 2 turns"):
  // si usa al proprio turno quando la skill è pronta (passiva = ogni turno).
  // Esclusi i casi con condizione ("if you get a harmful effect"...).
  const sentsSB = desc.split(/(?<=[.!])\s+/);
  for (const [iS, sent] of sentsSB.entries()) {
    if (passive && afterEvent(sentsSB, iS)) continue;
    if (isSelfSpdBuff(sent, sentsSB[iS - 1] || "") && !/\bif\b|\bwhen\b|\bwhile\b|\bwhenever\b/i.test(sent.replace(/\bwhen(?:ever)?\s+you\s+attack(?:\s+the\s+enemy)?(?:\s+on\s+your\s+turn)?\b/gi, ""))) {
      const d = sent.match(/for\s+(\d+)\s+turns?/i);
      out.selfBuff = { cd: passive ? 1 : cdTurns ?? 1, turns: d ? Number(d[1]) : 2, ...(passive ? { passive: true } : {}) };
    }
  }
  // --- Speed che si accumula, solo le regole con numeri chiari:
  //  Light Ciri/Birgitta: "attacks 2 more times ... Attack Speed by 50 each, up to 250"
  //  Light Hwoarang/Taebaek: "+15%, up to 150%, whenever you are attacked or attacking"
  //  Light Jack-o'-lantern/Misty: "+15%, up to 150%, whenever an enemy's turn ends"
  //  Light Beast Rider/Narsha: "+20% for each time an enemy gains a turn, up to 5 times"
  let mm;
  if ((mm = desc.match(/attacks?\s+(\d+)\s+more\s+times[^.]*?Attack Speed\s+by\s+(\d+)\s+each,\s+up\s+to\s+(\d+)/i))) {
    out.stack = { on: "own", flat: Number(mm[1]) * Number(mm[2]), cap: Number(mm[3]) };
  } else if ((mm = desc.match(/Attack Speed\s+by\s+(\d+)%,\s+up\s+to\s+(\d+)%,\s+whenever\s+you\s+are\s+attacked\s+or\s+attacking/i))) {
    out.stack = { on: "own", pct: Number(mm[1]), cap: Number(mm[2]) };
  } else if ((mm = desc.match(/Attack Speed\s+is\s+increased\s+by\s+(\d+)%,\s+up\s+to\s+(\d+)%,\s+whenever\s+an\s+enemy's\s+turn\s+ends/i))) {
    out.stack = { on: "enemy", pct: Number(mm[1]), cap: Number(mm[2]) };
  } else if ((mm = desc.match(/Attack Speed\s+increases\s+by\s+(\d+)%\s+for\s+each\s+time\s+an\s+enemy\s+gains\s+a\s+turn,\s+up\s+to\s+(\d+)\s+times/i))) {
    out.stack = { on: "enemy", pct: Number(mm[1]), cap: Number(mm[1]) * Number(mm[2]) };
  }

  // --- Effetti sui nemici: pushback (barra giù) e stun (Flora, 25/12/2026) ---
  if (!passive) {
    const h = hostileFromDesc(desc);
    if (h.length) out.hostile = h.map((x) => ({ ...x, cd: cdTurns }));
  } else {
    // Passiva che toglie/ruba barra a ogni tuo attacco, senza altre condizioni
    // (Cadiz, Cow Girl Luce, Rakshasa Fuoco...): succede a ogni turno, si simula.
    const ON_ATK = /\bwith\s+each\s+attack\b|\bwhen(?:ever)?\s+you\s+attack(?:\s+on\s+your\s+turn)?\b|\bwith\s+an\s+attack\b|\bafter\s+(?:the|each)\s+attack\b/i;
    const EXTRA = /\bif\b|\bwhen\b|\bwhenever\b|\bwhile\b|\bunder\b|stunned|\bper\b|\bfor\s+each\b|\blower\b|\bhigher\b|\bwhose\b|\bwho\b/i;
    const hs = [];
    for (const sent of desc.split(/(?<=[.!])\s+/)) {
      if (!ON_ATK.test(sent) || EXTRA.test(sent.replace(ON_ATK, ""))) continue;
      for (const x of hostileFromDesc(sent)) if (x.kind === "atb" || x.kind === "slow" || x.kind === "stun") hs.push({ ...x, cond: false, hits: 1, cd: 1, passive: true });
    }
    if (hs.length) out.hostile = hs;
  }

  // --- Ignora DEF in base alla differenza di speed (Ciri, Rigna...) ---
  // Barra a sé (Flora, 29/12/2026): "your Attack Bar is increased by 50% after
  // the attack", "gains a turn instantly". Senza condizioni si simula da sola;
  // con condizioni (critico, uccisione, probabilità, "se/quando") parte spenta.
  const sentsSA = desc.split(/(?<=[.!])\s+/);
  for (const [iA, sent] of sentsSA.entries()) {
    if (/\ball(?:y|ies)\b|\ban?\s+ally\b|ally target/i.test(sent) && !/\byour\s+and\s+the\s+target's\s+Attack Bar/i.test(sent) && !extraTurnIn(sent)) continue;
    let pct = null, mm, extra = false;
    if ((mm = sent.match(/\b(?:increases?|increasing|fills?|recovers?)\s+(?:up\s+)?your\s+(?:own\s+)?Attack Bar\s+by\s+(\d+)%/i))
      || (mm = sent.match(/\byour\s+Attack Bar\s+(?:is|will\s+be|gets)\s+(?:increased|recovered|filled)\s+by\s+(\d+)%/i))
      || (mm = sent.match(/^(?:In addition,\s+|Also,\s+|Additionally,\s+)?(?:the\s+)?Attack Bar\s+(?:is|will\s+be)\s+(?:increased|recovered)\s+by\s+(\d+)%/i))
      || (mm = sent.match(/\byour\s+Attack Bar\s+(?:increases|will\s+increase|is\s+filled\s+up|will\s+be\s+filled\s+up)\s+by\s+(\d+)%/i))
      || (mm = sent.match(/\brecovers?\s+your\s+HP\s+and\s+Attack Bar\s+by\s+(\d+)%/i))
      || (mm = sent.match(/\bincreases?\s+your\s+and\s+the\s+target's\s+Attack Bar\s+by\s+(\d+)%/i))
      || (mm = sent.match(/^increases?\s+your\s+[A-Za-z ]{3,20}?\s+for\s+\d+\s+turns?\s+and\s+Attack Bar\s+by\s+(\d+)%/i))
      || (mm = sent.match(/\brecovers?\s+(\d+)%\s+of\s+(?:your\s+|the\s+)?Attack Bar(?!\s+of)/i))) pct = Number(mm[1]);
    else if (/\bfills?\s+up\s+your\s+Attack Bar\b/i.test(sent)) pct = 100;
    else if (extraTurnIn(sent)) { pct = 100; extra = true; }
    if (pct == null) continue;
    const sentNoAtk = sent.replace(/\bwhen(?:ever)?\s+you\s+attack(?:\s+the\s+enemy)?(?:\s+on\s+your\s+turn)?\b|\bwith\s+each\s+attack\b|\bafter\s+(?:the|each)\s+attack\b|\bwhenever\s+your\s+turn\s+ends\b/gi, "");
    const onAtk = sentNoAtk !== sent;
    // Probabilità, critici ecc. contano solo se stanno nella parte di frase della
    // barra (Monkey King Vento: il 75% è della DEF giù, la barra è sicura).
    const part = sentNoAtk.split(/,\s+(?:and\s+)?|\s+and\s+(?=(?:recovers|increases|fills|gains|instantly)\b)/i).find((x) => /your\s+(?:own\s+)?Attack Bar|\b(?:gain|get|acquire|recover|grant)\w*\b[^.]*\bturn\b/i.test(x)) || sentNoAtk;
    const condSelf = (passive && (!onAtk || afterEvent(sentsSA, iA))) || /\bif\b|\bwhen\b(?!\s+used\s*(?:\.|$))|whenever|each\s+time|every\s+time|\bon\s+critical|\bper\s+battle\b|\bonce\b|\bthat\s+may\s+cause\b/i.test(sentNoAtk.replace(/\bwhen\s+used(?=\s*(?:\.|$))/i, "")) || /critical|\bkill|\bdies?\b|\bchance\b|\bper\b|for\s+(?:each|every)|in\s+proportion|depending|\bup\s+to\b/i.test(part);
    if (!out.selfAtb || (out.selfAtb.cond && !condSelf) || pct > out.selfAtb.pct) { steps("self", pct); out.selfAtb = {
      pct: up(pct),
      // Un turno extra "se succede" senza ricarica (20% di probabilità, passive): una volta, se no non finisce più.
      cd: condSelf && pct >= 100 && (passive || cdTurns == null) ? null : passive ? 1 : cdTurns ?? 1,
      ...(extra ? { extra: true } : {}), cond: condSelf, ...(passive ? { passive: true } : {}) }; }
  }
  // Speed propria legata a un evento di battaglia (Berserk, Thunderer, sonno,
  // HP, debuff addosso...): il tool non la simula da sola, ma in ADVANCED si
  // può dire da che turno vale (Flora, 29/12/2026). Qui solo il numero.
  for (const sent of desc.split(/(?<=[.!])\s+/)) {
    if (out.spdEvent) break;
    if (/\ball(?:y|ies)\b|\ban?\s+ally\b|\benem(?:y|ies)'s\s+Attack Speed|target's\s+Attack Speed|for\s+\d+\s+turns?/i.test(sent)) continue;
    let mm, ev = null;
    if ((mm = sent.match(/Attack Speed\s+(?:is\s+|will\s+be\s+)?(increased|increases|decreased|decreases)\s+by\s+(\d+)(%?)/i))
      || (mm = sent.match(/(increases?|decreases?)\s+(?:your\s+|the\s+)?Attack Speed\s+by\s+(\d+)(%?)/i))) {
      const sign = /decreas/i.test(mm[1]) ? -1 : 1;
      ev = mm[3] ? { pct: sign * Number(mm[2]) } : { flat: sign * Number(mm[2]) };
    } else if (/Attack Speed\s+(?:is\s+)?decreased\s+by\s+half/i.test(sent)) ev = { pct: -50 };
    if (ev) out.spdEvent = { ...ev, text: sent.slice(0, 200) };
  }
  // "Fills up the Attack Bar of an ally target and yourself" (Sky Dancer Luce).
  if (!passive && /\bfills?\s+up\s+the\s+Attack Bar\s+of\s+an\s+ally\s+target\s+and\s+yourself\b/i.test(desc)) out.selfAtb = { pct: 100, cd: cdTurns ?? 1, cond: false };
  if (/ignor\w*\s[^.]*Defense[^.]*(?:difference[^.]*Attack Speed|Attack Speed\s+difference)/i.test(desc)) out.defIgnoreSpd = true;
  // Leo (Dragon Knight Vento): speed di tutti limitata alla sua.
  if (/attack\s+speed\s+of\s+all\s+enemies\s+and\s+allies\s+is\s+limited\s+to\s+your\s+attack\s+speed/i.test(desc)) out.spdCap = true;
  // Danno che sale se sei più veloce del nemico (Chun-Li Luce: "up to 200%").
  { const m = desc.match(/damage\s+increases\s+up\s+to\s+(\d+)%\s+as\s+your\s+Attack Speed\s+is\s+faster\s+than\s+the\s+enemy/i); if (m) out.spdDmgMax = Number(m[1]); }
  // Immunità data (Flora, 29/12/2026: "niente bypassa l'Immunità, a meno che la
  // skill lo dica"): a tutta la squadra o a sé, per N turni, quando la skill è pronta.
  for (const sent of desc.split(/(?<=[.!])\s+/)) {
    // "becomes immune to harmful effects for 3 turns" (Giselle): è l'Immunità, a sé.
    const bi = !passive && sent.match(/\bbecomes?\s+immune\s+to\s+(?:all\s+)?harmful\s+effects\s+for\s+(\d+)\s+turns?/i);
    if (bi && !/\ball(?:y|ies)\b/i.test(sent)) { out.immGrant = { who: "self", turns: Number(bi[1]), cd: cdTurns ?? 1 }; break; }
    // A caso ("one of the following"), a chi è morto, o solo a chi aveva malus: non è sicura.
    if (/\bone\s+of\s+the\s+following\b|\bdead\s+ally\b|\ballies\s+with\s+harmful\b|\brevives?\b/i.test(sent)) continue;
    // Solo la parte di frase che dà l'immunità: "Attacks all enemies, and then
    // grants yourself ... Immunity" è un'immunità tua, non dei nemici.
    const im = sent.match(/\b(?:grant(?:s|ing)?|gains?|gives?)\b((?:(?!\b(?:grants?|granting|gains?|attacks|attacking)\b)[^.])*?)\bimmunity\b(?!\s+against\s+(?!(?:all\s+)?harmful\s+effects))([^.]*)/i);
    if (!im || /\bignores?\s+(?:the\s+)?immunity|\bremov\w*\s+(?:the\s+)?Immunity|cannot\s+be\s+granted|^\s*(?:Decreases|Afterwards, decreases)\s+the\s+chances/i.test(sent) || /\benem/i.test(im[1]) || /^[^.]*?\bon\s+(?:all\s+)?(?:the\s+)?enem/i.test(im[2])) continue;
    const tm = sent.match(/Immunity[^.]*?for\s+(\d+)\s+turns?/i) || sent.match(/for\s+(\d+)\s+turns?[^.]*?Immunity/i);
    const turns = tm ? Number(tm[1]) : 1;
    const who = /\byourself\b|\byou\b/i.test(im[0]) ? "self" : /\b(?:the\s+)?ally\s+target\b|\btarget\s+ally\b|\bthe\s+ally\b|\ban\s+ally\b/i.test(sent) && !/\ballies\b/i.test(sent) ? "one" : /\ball\s+allies\b|\bthem\b|\ballies\b/i.test(sent) ? "all" : /\byourself\b|\bGains?\s+Immunity\b|\byou\s+gain\b/i.test(sent) || !/\ball(?:y|ies)\b|\benem/i.test(im[1] + im[2].split(/\band\s+(?:reflects|removes|recovers|deals|attacks)\b/i)[0]) ? "self" : null;
    if (!who) continue;
    const condI = /\bif\b|\bwhen\b|\bwhenever\b|\bwhile\b/i.test(sent.replace(/\bwhen(?:ever)?\s+you\s+attack(?:\s+the\s+enemy)?(?:\s+on\s+your\s+turn)?\b/gi, ""));
    if (condI) continue;
    out.immGrant = { who, turns, cd: passive ? 1 : cdTurns ?? 1, ...(passive ? { passive: true } : {}) };
    break;
  }
  // Immune di suo, sempre (passiva senza condizioni): "Gains immunity against inability
  // effects" = niente stun, "...against Attack Bar decreasing effects" = niente barra tolta.
  if (passive) for (const sent of desc.split(/(?<=[.!])\s+/)) {
    if (/\bif\b|\bwhen\b|\bwhile\b|\bunder\b|\bstate\b|\ball(?:y|ies)\b|\bduring\b/i.test(sent.replace(/\bwhenever\b[^.]*/i, ""))) continue;
    const m = sent.match(/\b(?:gain(?:s|ing)?\s+immunity\s+against|becomes?\s+immune\s+(?:to|against))\s+([^.]*)/i);
    if (!m) continue;
    if (/inability|\bstun/i.test(m[1])) out.immune = { ...out.immune, stun: true };
    if (/^(?:all\s+)?(?:harmful\s+)?effects/i.test(m[1])) out.immune = { stun: true, atb: true, slow: true };
    if (/Attack Bar\s+(?:decreas|reduc)/i.test(m[1])) out.immune = { ...out.immune, atb: true };
  }
  // Probabilità con la skill al massimo (si somma, tetto 100).
  if (rateUp && out.hostile) for (const h of out.hostile) if (h.chance < 100) h.chance = Math.min(100, h.chance + rateUp);
  // Si stunna da solo: "stuns yourself for 1 turn", "you will be stunned for 1 turn" (Bulldozer, Dr. Matteo).
  for (const sent of desc.split(/(?<=[.!])\s+/)) {
    const m = sent.match(/\bstuns?\s+yourself\b(?:\s+for\s+(\d+)\s+turns?)?|\byou\s+(?:will\s+be|are\s+guaranteed\s+to\s+be)\s+stunned\b(?:\s+for\s+(\d+)\s+turns?)?/i);
    if (!m || passive || /\bif\b|\bwhen\b|\bonce\b/i.test(sent)) continue;
    out.selfStun = Number(m[1] || m[2] || 1);
  }
  // Dice Magician Luce: barra di tutti a 0 (non si resiste, ignora l'Immunità), buff agli altri, lei stunnata: una cosa sola.
  if (!passive && /Attack Bars?\s+of\s+all\s+enemies\s+and\s+all\s+allies\s+change\s+to\s+0/i.test(desc) && out.spdBuff) {
    out.allZero = { stun: out.selfStun || 0 }; delete out.selfStun;
    out.hostile = (out.hostile || []).filter((h) => h.kind !== "atb"); if (!out.hostile.length) delete out.hostile;
  } else if (out.selfStun) {
    if (out.hostile?.length) out.hostile[0].selfStun = out.selfStun;
    else out.hostile = [{ kind: "selfstun", turns: out.selfStun, chance: 100, aoe: false, resist: false, cond: false, hits: 1, cd: cdTurns }];
  }
  return out;
}

// Pushback e stun sui nemici, frase per frase:
//  atb : "decreases the Attack Bar (of all enemies) by 30% (with a 50% chance)",
//        "resets their Attack Bar" = 100%
//  stun: "stuns (the target / all enemies) (for 1 turn) (with an 80% chance)"
// chance = probabilità scritta (100 se non c'è); aoe = tutti i nemici;
// resist = false se la frase dice che ignora la resistenza; cond = la frase
// ha una condizione ("if ...").
// Slow scritto in altri modi: "decreasing the Attack Speed and Defense for 2 turns",
// "decreasing 30% of their Attack Bar and also their Attack Speed by 2 turns",
// "reducing the enemy's Attack Speed with a 30% chance", "Attack Speed Decrease".
function slowAnyForm(sent) {
  // Scritta per intero apposta: montata a pezzi, il compilatore del sito la rompeva
  // (qui funzionava, online no; 31/12/2026).
  const ok = /\b(?:decreas|reduc)(?:e|es|ed|ing)\b(?:(?!\b(?:increas|damage|if|when|whenever|while|grant|slower|lower)\w*\b)[^.]){0,70}?\bAttack Speed\b(?!\s+(?:is|than|difference))/i.exec(sent)
    || /\bgrants?\b(?![^.]*\brandom)[^.]*\bAttack Speed Decrease\b/i.exec(sent);
  if (!ok || /\byour\s+Attack Speed\b/i.test(ok[0]) || /\b(?:effects?|amount)\s+of\b/i.test(ok[0]) || /\bgranted\s+with\b[^.]*$|\b(?:under|with|has|have|suffering)\s+(?:the\s+|an?\s+)?$/i.test(sent.slice(0, ok.index))) return null;
  const tail = sent.slice(ok.index + ok[0].length);
  const t = tail.match(/^[^.]*?\b(?:for|by)\s+(\d+)\s+turns?/i);
  return [ok[0], t ? t[1] : "2"];
}

// Probabilità di UN effetto dentro la frase: "has a 25% chance to stun", "stunning ...
// with an 80% chance", "with a 50% chance, decreases...". Quella di un altro effetto non conta.
function chanceAt(sent, effRe) {
  const m = effRe.exec(sent);
  if (!m) return 100;
  const before = sent.slice(0, m.index), after = sent.slice(m.index + m[0].length);
  // Verbo all'infinito/-ing dopo "N% chance to/of": è governato da quella probabilità.
  const pre = [...before.matchAll(/(\d+)%\s+chance\s+(?:to|of)\b/gi)].pop();
  if (pre && /^(?:decrease|reduce|slow|absorb|steal|stun|reset|set|decreasing|reducing|absorbing|stealing|stunning)\b/i.test(m[0])) return Number(pre[1]);
  // "...when you attack, and strikes again with a 25% chance" (Hwa): il 25% è del colpo in più.
  const post = after.match(/\b(\d+)%\s+chance\b(?!\s+(?:to|of)\b)/i);
  // "decrease the bar by 25% on each hit, and attacks once more to freeze with a 75% chance":
  // il 75% è dell'altro effetto. Vale per tutti solo se dice "each" / "respectively".
  const between = post ? after.slice(0, post.index) : "";
  const shared = post && /^\s*(?:each|respectively)\b/i.test(after.slice(post.index + post[0].length));
  const other = /\b(?:strikes?|attacks?)\s+(?:again|once)\b|\bcounterattack|\band\s+(?:then\s+|also\s+)?(?:their\s+|its\s+)?(?:Attack Speed|Attack Bar|[a-z]+s\s+(?:the|their|its|them|it|an?|\d)\b)/i;
  if (post && (shared || !other.test(between))) return Number(post[1]);
  const lead = before.match(/\bwith\s+an?\s+(\d+)%\s+chance,\s*$/i);
  return lead ? Number(lead[1]) : 100;
}
// A tutti i nemici? "Each hit stuns them" dopo "Attacks all enemies" vale per tutti.
export function aoeAt(sents, i) {
  const s = sents[i] || "";
  if (/\brandom\s+enem|\benem\w*\s+(?:randomly|at\s+random)/i.test(s) || /\bto\s+the\s+enemy\s+with\b|\bthe\s+enemy\s+with\s+the\b/i.test(s)) return false;
  if (/\ball\s+(?:the\s+)?(?:remaining\s+)?enemies\b|\beach\s+enemy\b|\benemies'/i.test(s)) return true;
  if (/\b(?:attacks|strikes|kicks|hits)\s+(?:the|an?|another)\s+(?:\w+\s+)?(?:enemy|target)\b|\bthe\s+(?:enemy\s+target|target\s+enemy|selected)\b/i.test(s)) return false;
  if (/\bstuns\s+all\s+Monsters\b/i.test(s)) return true;
  if (/\benemies\b/i.test(s.replace(/\bdamage\s+(?:dealt\s+)?to\s+enemies\b/gi, ""))) return true;
  return i > 0 ? aoeAt(sents, i - 1) : false;
}

export function hostileFromDesc(desc) {
  const out = [];
  // "This effect ignores (the) immunity" (Tablo, Dice Magician Luce, Vivachel, Hwoarang/Taebaek Acqua).
  const ignImm = /\bignores?\s+(?:the\s+)?immunity\b/i.test(String(desc || ""));
  // "This effect can't be resisted" nella frase dopo (Einheri).
  const noResist = /\bThis\s+effect\s+(?:can't|cannot|can’t)\s+be\s+resisted\b/i.test(String(desc || ""));
  const sents = String(desc || "").split(/(?<=[.!])\s+/);
  for (const [iS, sent] of sents.entries()) {
    if (/\ball(?:y|ies)\b|\byour Attack Bar\b/i.test(sent) && !/enem|target/i.test(sent)) continue;
    if (/effects?\s+of\s+(?:the\s+)?(?:skills?\s+that\s+)?(?:decreas|reduc)\w*\s+(?:the\s+)?Attack Bar|Attack Bar\s+(?:decreasing|reducing)\s+(?:skills|effects)/i.test(sent)) continue;
    const aoe = aoeAt(sents, iS);
    const resist = !/ignor\w*\s+(?:the\s+)?(?:enemy's\s+)?resist|can(?:no|')t be resisted|unresistable|regardless of resistance/i.test(sent);
    // Condizione: in testa alla frase, oppure nella stessa parte di frase
    // dell'effetto (Chun-Li S2: "...barra −50% each, and deals damage ... when
    // the target's Attack Bar is 0" = il "when" è del danno). "Quando attacchi
    // nel tuo turno" non è una condizione.
    const ON_ATK = /\bwhen(?:ever)?\s+you\s+attack(?:\s+the\s+enemy)?(?:\s+on\s+your\s+turn)?\b|\bwith\s+each\s+attack\b|\bafter\s+(?:the|each)\s+attack\b/gi;
    const COND = /\bif\b|\bwhen\b|\bwhenever\b|\bper\b|\bwhile\b|\bunder\s+\[?[A-Z]\w*\]?\s+state|\bunless\b|critical|\bfor\s+each\b|\bin\s+proportion\b|\baccording\s+to\b|\bwinning\b|\blosing\b/i;
    // Non sono condizioni: "per ogni colpo/bersaglio", "danno in base a...", "colpisce sempre di critico".
    const s2 = sent.replace(ON_ATK, "")
      .replace(/\bfor\s+each\s+(?:attack|hit|target|strike)\b/gi, "")
      .replace(/\b(?:damage|deals?|inflicts?|dealing)\b[^.,]*?\b(?:proportionate|proportional|in\s+proportion)\s+to\s+(?:your|the\s+target's|the\s+enemy's|its|their)\s+(?:MAX\s+HP|Defense|Attack Power|Attack Speed|HP)\b/gi, "")
      .replace(/\b(?:dealing|deals?|inflicts?)\s+damage\s+in\s+proportion\s+to\b[^.,]*/gi, "")
      .replace(/\balways\s+lands?\s+as\s+a\s+Critical\s+Hit\b/gi, "");
    const lead = /^\s*(?:In addition,\s+|Also,\s+|Additionally,\s+)?(?:if|when|whenever|while|under|critical|on critical)\b/i.test(s2);
    const clauseCond = (idx) => {
      const parts = s2.split(/,\s+(?:and\s+)?|;\s+|\s+and\s+(?=(?:deals|inflicts|grants|stuns|removes|recovers|increases|decreases|leaves|puts|attacks|absorbs)\b)/i);
      let pos = 0;
      for (const p of parts) { const at = s2.indexOf(p, pos); if (at <= idx && idx <= at + p.length) return COND.test(p); pos = at + p.length; }
      return COND.test(s2);
    };
    // Per slow e stun resta la regola di prima (condizione nella frase).
    const cond = lead || /\bif\b|\bwhen\b|\bper\b|\bwhile\b|\bunder\s+\[?[A-Z]\w*\]?\s+state|\bunless\b/i.test(s2);
    // Più colpi con probabilità "each": la probabilità sale (1 − (1−p)^colpi).
    const hitsM = /chance each|each hit/i.test(sent) ? (desc.match(/(\d+)(?:\s+to\s+\d+)?\s+(?:times|hits)/i) || [])[1] : null;
    const hits = hitsM ? Math.min(10, Number(hitsM)) : 1;
    let m;
    // Barra dei nemici giù (Flora, 26/12/2026: tutte le forme trovate nel bestiario).
    const ATB_FOE = "(?:the\\s+)?(?:target's\\s+|enemy's\\s+|enemies'\\s+|their\\s+|its\\s+|the\\s+target's\\s+)?Attack Bars?";
    const selfOnly = /\b(?:decreas|reduc)\w*\s+your\s+Attack Bar/i.test(sent) && !/enem|target/i.test(sent.replace(/your Attack Bar/i, ""));
    let pct = null;
    if (!selfOnly) {
      if ((m = sent.match(new RegExp(`\\b(?:decreas|reduc)\\w*\\s+${ATB_FOE}(?:\\s+of\\s+[^.]*?)?\\s+by\\s+(\\d+)%`, "i")))) pct = Number(m[1]);
      else if ((m = sent.match(/\b(?:decreas|reduc)\w*\s+(\d+)%\s+of\s+(?:the\s+|their\s+|its\s+|the target's\s+|the enemy's\s+)?Attack Bar/i))) pct = Number(m[1]);
      else if (/\b(?:decreas|reduc)\w*\b/i.test(sent) && (m = sent.match(/\band\s+(?:their\s+|its\s+|the\s+)?Attack Bars?\s+by\s+(\d+)%/i))) pct = Number(m[1]);
      else if (new RegExp(`\\b(?:reduc|decreas|set)\\w*\\s+${ATB_FOE}\\s+to\\s+0\\b`, "i").test(sent) || /\bsets?\s+(?:the\s+)?(?:enemy's|target's|their|its)\s+Attack Bars?\s+to\s+0\b/i.test(sent) || /\bresets?\s+(?:the\s+|their\s+|its\s+|the target's\s+|the enemy's\s+)?Attack Bar/i.test(sent)
        || /Attack Bars?\s+of\s+all\s+enemies[^.]*\bchange\s+to\s+0\b|\bdeplet\w*\s+(?:its|their|the target's|the enemy's)\s+Attack Bar|\bsets?\s+the\s+Attack Bars?\s+of\s+(?:all\s+)?(?:the\s+)?enem\w*\s+to\s+0\b|Attack Bars?\s+drops?\s+to\s+0\b|making\s+the\s+target's\s+Attack Bar\s+drop\s+to\s+0/i.test(sent)) pct = 100;
    }
    if (pct != null) {
      const ab = s2.search(/Attack Bar/i);
      out.push({ kind: "atb", each: /\bby\s+\d+%\s+(?:each|on\s+each\s+hit|with\s+each\s+(?:attack|hit))|\beach\s+(?:hit|attack|strike|blade|arrow)\b[^.]*Attack Bar|with\s+each\s+(?:hit|attack)|on\s+each\s+hit/i.test(sent), pct, chance: chanceAt(sent, /\b(?:decreas|reduc|set|reset|deplet|mak)\w*\b(?:(?!\b(?:decreas|reduc|set|reset|deplet)\w*\b)[^.])*?Attack Bars?/i), aoe: aoe && !/Attack Bars?\s+of\s+the\s+(?:enemy\s+target|target\s+enemy)/i.test(sent), resist, cond: lead || clauseCond(ab >= 0 ? ab : 0), hits: /\beach\b/i.test(sent) ? Math.max(hits, Math.min(10, Number((desc.match(/(\d+)(?:\s+to\s+\d+)?\s+(?:times|blades|arrows|projectiles)/i) || [])[1] || 1))) : hits });
    }
    // Ruba barra (Flora, 29/12/2026): al nemico la toglie, a te la dà.
    if ((m = sent.match(/\b(?:absorb|steal)(?:s|ing)?\s+(?:the\s+)?(?:target's\s+|their\s+|its\s+|the enemy's\s+|enemy's\s+)?Attack Bars?(?:\s+of\s+(?:all\s+)?(?:the\s+)?(?:enem(?:y|ies)|target)(?:\s+target)?)?\s+by\s+(\d+)%/i))
      || (m = sent.match(/\b(?:absorb|steal)(?:s|ing)?\s+(?:the\s+)?Attack Bars?\s+randomly\s+between\s+(\d+)%/i)) || (m = sent.match(/\b(?:absorb|steal)s?\s+(\d+)%\s+of\s+(?:the\s+)?(?:target's\s+|their\s+|its\s+|enemy's\s+)?Attack Bar/i))) {
      out.push({ kind: "atb", absorb: true, each: /\bby\s+\d+%\s+each|\beach\s+(?:hit|attack|strike)\b[^.]*Attack Bar|with\s+each\s+(?:hit|attack)|on\s+each\s+hit|absorbing\s+the\s+Attack Bar\s+by\s+\d+%\s+each/i.test(sent), pct: Number(m[1]), chance: chanceAt(sent, /\b(?:absorb|steal)\w*\b(?:(?!\b(?:absorb|steal)\w*\b)[^.])*?Attack Bars?/i), aoe, resist, cond: lead || clauseCond(Math.max(0, s2.search(/absorb|steal/i))), hits: /\beach\b/i.test(sent) ? Math.max(hits, Math.min(10, Number((desc.match(/(\d+)(?:\s+to\s+\d+)?\s+(?:times|blades|arrows|projectiles)/i) || [])[1] || 1))) : hits });
    }
    else if (/\babsorbs?\s+all\s+(?:of\s+)?(?:the\s+|its\s+)?(?:(?:enemy|target)'s\s+)?Attack Bar\b/i.test(sent)) out.push({ kind: "atb", absorb: true, pct: 100, chance: chanceAt(sent, /\babsorbs?\s+all\b/i), aoe, resist, cond: lead, hits: 1 });
    // "Absorbs the target's Attack Bar by 25% to increase the Attack Bar of all allies": non va a lui.
    if (/\bto\s+increase\s+the\s+Attack Bars?\s+of\s+all\s+allies/i.test(sent)) for (const x of out) if (x.kind === "atb") x.absorb = false;
    // "increases your Attack Bar by the amount you decreased" (Hwoarang Acqua, Bayek, Oliver): la barra tolta va a lui.
    if (/\b(?:increases?\s+your\s+Attack Bar\s+by\s+the\s+amount\s+(?:you\s+)?decreased|your\s+Attack Bar\s+increases\s+by\s+the\s+enemy's\s+Attack Bar\s+decreased)/i.test(sent) && !lead) for (const x of out) if (x.kind === "atb") x.absorb = true;
    // Slow (Flora, 29/12/2026): "decreases the Attack Speed for 2 turns".
    if (!/your\s+Attack Speed\s+(?:is\s+)?(?:decreased|reduced)|decreasing\s+effects\s+granted\s+on\s+yourself/i.test(sent)
      && (m = sent.match(/\b(?:decreas|reduc|slow)\w*\s+(?:the\s+)?(?:target's\s+|enemy's\s+|their\s+|its\s+|enemies'\s+)?(?:(?:Attack Power|Defense)\s*(?:,|and)\s+(?:the\s+)?)?Attack Speed(?:\s+of\s+[^.]*?)?\s+for\s+(\d+)\s+turns?/i)
        || sent.match(/\b(?:decreas|reduc)\w*\b[^.]*\band\s+(?:their\s+|its\s+|the\s+)?Attack Speed\s+for\s+(\d+)\s+turns?/i)
        || sent.match(/\b(?:its|their|the\s+target's|the\s+enemy's)\s+Attack Speed\s+(?:is|will\s+be)\s+(?:decreased|reduced)\s+for\s+(\d+)\s+turns?/i)
        || slowAnyForm(sent))) {
      out.push({ kind: "slow", turns: Number(m[1]) || 2, chance: chanceAt(sent, /\b(?:decreas|reduc|slow)\w*\b(?:(?!\b(?:decreas|reduc|slow)\w*\b)[^.])*?Attack Speed|Attack Speed Decrease/i), aoe, resist, cond, hits });
    }
    if (/\bstuns\b|\bto\s+stun\b|\bstun\s+(?:the|all|each|them|an?\s|for\s+\d)|\bstunning\s+(?:the|all|each|them|it|an?)\b/i.test(sent) && !/immun\w*[^.]*stun|remov\w*\s+(?:the\s+|all\s+)?(?:[\w-]+\s+){0,2}stun|stunned (?:enem|target)/i.test(sent) && !/\bstuns?\s+yourself\b/i.test(sent)) {
      const t = sent.match(/\bstun(?:s|ning)?\b(?:(?!\band\b)[^.,])*?for\s+(\d+)\s+turn/i);
      out.push({ kind: "stun", turns: t ? Number(t[1]) : 1, chance: chanceAt(sent, /\bstun(?:s|ning)?\b/i), aoe: aoe && !/\bstuns?\s+the\s+(?:target|enemy)\s+and\s+attacks\s+all\b/i.test(sent), resist, cond, hits });
    }
  }
  // Calo di barra "each" con più colpi: ogni colpo toglie la sua parte (Chun-Li S2: 3 × 50%).
  for (const x of out) {
    if (ignImm) x.ignImm = true;
    if (noResist) x.resist = false;
    // "the second attack decreases the Attack Bar by 15%" (Tian Lang): un colpo solo.
    if (x.kind === "atb" && /\b(?:first|second|third|fourth|fifth|last|\d+th)\s+(?:hit|attack|strike)\b[^,.]*Attack Bar/i.test(String(desc))) { x.hits = 1; x.each = false; }
    if (x.kind === "stun" && /\b(?:first|second|third|fourth|fifth|last|\d+th)\s+(?:hit|attack|strike)\s+stuns\b/i.test(String(desc))) x.hits = 1;
    // Colpi a caso ("attack the enemies randomly 6 times"): di sicuro su uno solo, un colpo.
    if (/\brandom\s+enem|\benem\w*\s+(?:randomly|at\s+random)|\battacks?\s+randomly\b/i.test(String(desc)) && !/\battacks?\s+(?:the|an)\s+enemy\b|\ball\s+enemies\b/i.test(String(desc))) { x.hits = 1; x.each = false; x.aoe = false; }
    // Einheri: "Stuns all Monsters", anche gli alleati.
    if (x.kind === "stun" && /\bstuns\s+all\s+Monsters\b/i.test(String(desc))) x.alliesToo = true;
    if (x.kind === "atb" && (x.hits || 1) > 1 && x.each) x.perHit = true;
    // "the second and third hits decrease ... by 20% each" (Megumi/Tetsuya Buio): 2 colpi, non 4.
    if (x.kind === "atb" && /\b(?:first|second|third|fourth|last)\s+and\s+(?:first|second|third|fourth|last)\s+hits\b[^.]*Attack Bar/i.test(String(desc))) { x.hits = 2; x.perHit = true; }
    delete x.each;
  }
  return out;
}

// Unisce i flag di tutte le skill di un mostro.
export function mergeFlags(list) {
  const out = { spdBuff: false, atbBoost: null, defIgnoreSpd: false, spdBuffCd: null, atbBoostCd: null, atbOne: null, atbOneCd: null };
  // sk = numero della skill da cui viene ogni effetto: in un turno se ne usa UNA sola.
  const sk = {}; out.sk = sk;
  // Gli skill-up della barra seguono la skill scelta per ogni effetto.
  const ups = (kind, f) => {
    const m = { ...out.barUps };
    if (f.barUps?.[kind]) m[kind] = f.barUps[kind]; else delete m[kind];
    out.barUps = Object.keys(m).length ? m : null;
  };
  for (const [n, f] of list.entries()) {
    if (!f) continue;
    if (f.allZero) out.allZero = f.allZero;
    if (f.spdBuff && (!out.spdBuff || (f.spdBuffCd ?? 99) < (out.spdBuffCd ?? 99))) sk.buff = n;
    if (f.spdBuff) { out.spdBuff = true; out.spdBuffNoSelf = !!f.spdBuffNoSelf; out.spdBuffTurns = Math.max(out.spdBuffTurns || 0, f.spdBuffTurns || 2); if (f.spdBuffCd != null) out.spdBuffCd = out.spdBuffCd == null ? f.spdBuffCd : Math.min(out.spdBuffCd, f.spdBuffCd); }
    // Una barra sempre attiva vince su una condizionale; poi la più alta.
    if (f.atbBoost != null && (out.atbBoost == null || (out.atbBoostCond && !f.atbBoostCond) || (f.atbBoost >= out.atbBoost && !(f.atbBoostCond && !out.atbBoostCond)))) {
      out.atbBoost = f.atbBoost; out.atbBoostCd = f.atbBoostCd; out.atbBoostCond = !!f.atbBoostCond; out.atbPassive = !!f.atbPassive; out.atbBoostNoSelf = !!f.atbBoostNoSelf; sk.all = n; ups("all", f);
    }
    if (f.atbOne != null) {
      const cur = { pct: out.atbOne, cd: out.atbOneCd, cond: out.atbOneCond, rule: out.atbOneRule, sk: sk.one };
      const neu = { pct: f.atbOne, cd: f.atbOneCd, cond: !!f.atbOneCond, rule: f.atbOneRule || null, sk: n, extra: !!f.oneExtra };
      const win = out.atbOne == null || (cur.cond && !neu.cond) || (neu.pct >= cur.pct && !(neu.cond && !cur.cond));
      const lose = win ? cur : neu;
      if (win) { out.atbOne = neu.pct; out.atbOneCd = neu.cd; out.atbOneCond = neu.cond; out.atbOneRule = neu.rule; out.atbOneBuff = f.oneBuff || null; out.oneExtra = neu.extra; sk.one = n; ups("one", f); }
      // Due skill che danno barra a uno (Dova: S3 piena, S1 +15%): la S1 si usa
      // nei turni in cui l'altra è in ricarica.
      if (lose.pct != null && !lose.cond && lose.cd === 1) { out.atbOneAlt = { pct: lose.pct, rule: lose.rule }; sk.alt = lose.sk; }
    }
    if (f.defIgnoreSpd) out.defIgnoreSpd = true;
    if (f.spdCap) out.spdCap = true;
    { const R = { self: 0, one: 1, all: 2 }; if (f.immGrant && (!out.immGrant || R[f.immGrant.who] > R[out.immGrant.who])) { if (out.immGrant) out.immMore = { ...out.immGrant, sk: sk.imm }; out.immGrant = f.immGrant; sk.imm = n; } else if (f.immGrant) out.immMore = { ...f.immGrant, sk: n }; }
    if (f.immune) out.immune = { ...out.immune, ...f.immune };
    if (f.spdDmgMax) out.spdDmgMax = Math.max(out.spdDmgMax || 0, f.spdDmgMax);
    if (f.selfAtb) {
      const cur = out.selfAtb, neu = { ...f.selfAtb, sk: n };
      const win = !cur || (cur.cond && !neu.cond) || (neu.cond === cur.cond && neu.pct > cur.pct);
      const lose = win ? cur : neu;
      if (win) { out.selfAtb = neu; ups("self", f); }
      // Due barre a sé sicure (Gollum Buio S2 e S3, Helena passiva + S3): si usano entrambe.
      if (lose && !lose.cond) out.selfAtbMore = lose;
    }
    if (f.spdEvent && !out.spdEvent) out.spdEvent = f.spdEvent;
    if (f.selfSpd) out.selfSpd = [...(out.selfSpd || []), ...f.selfSpd];
    if (f.selfBuff && (!out.selfBuff || (f.selfBuff.cd ?? 99) < (out.selfBuff.cd ?? 99))) { out.selfBuff = f.selfBuff; sk.sb = n; }
    if (f.stack && !out.stack) out.stack = f.stack;
    if (f.supText) out.supText = [...(out.supText || []), ...f.supText];
    if (f.hostile) out.hostile = [...(out.hostile || []), ...f.hostile.map((h) => ({ ...h, sk: n }))].slice(0, 8);
  }
  return out;
}
