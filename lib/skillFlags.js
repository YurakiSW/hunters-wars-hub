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

export const ATB_COND = /\bif\b|\bfor each\b|\bper\b|\bwhen(?:ever)?\b|\bupon\b|\beach time\b|\bwith a\s+\d+%\s+chance\b/i;

export function flagsFromSkill(skill) {
  const desc = String(skill?.description || "");
  const effects = Array.isArray(skill?.effects) ? skill.effects : [];
  const effName = (e) => String(e?.effect?.name || e?.name || "");
  const out = { spdBuff: false, atbBoost: null, defIgnoreSpd: false, spdBuffCd: null, atbBoostCd: null, atbOne: null, atbOneCd: null };
  // Ricarica a skill MAXATA (Flora, 21/12/2026: Konamiya in gioco "Reusable in
  // 2 turns", SWARFARM base 4): si tolgono i "Cooltime Turn -1" degli skill-up.
  const prog = Array.isArray(skill?.level_progress_description) ? skill.level_progress_description.join("\n") : String(skill?.level_progress_description || "");
  const cdUps = (prog.match(/Cool\s*time\s*Turn\s*-\s*1/gi) || []).length;
  const cdTurns = typeof skill?.cooltime === "number" && skill.cooltime > 0 ? Math.max(1, skill.cooltime - cdUps) : null;
  // Passive o condizionate ("se...", "quando..."): non si simulano come skill usate a ogni turno.
  const passive = !!skill?.passive;

  // --- Speed buff agli alleati ---
  const spdText = new RegExp(`(?:increase|grant)s?\\s+(?:the\\s+)?Attack Speed\\s+of\\s+${ALLY}`, "i").test(desc)
    || new RegExp(`${ALLY}'?\\s*(?:'s\\s+)?Attack Speed`, "i").test(desc) && /increase/i.test(desc);
  const spdEff = effects.some((e) => /increase\s+(?:atk\s*spd|attack\s*speed)/i.test(effName(e)) && !e?.self_effect);
  if (spdText || (spdEff && /all(?:y|ies)/i.test(desc))) out.spdBuff = true;
  // Durata dello speed buff (Flora, 21/12/2026: non è infinito). "...Attack
  // Speed ... for 2 turns"; se non c'è scritto si assume 2 (il caso normale).
  if (out.spdBuff) {
    const d = desc.match(/Attack Speed[^.]*?for\s+(\d+)\s+turns?/i);
    out.spdBuffTurns = d ? Number(d[1]) : 2;
  }

  // --- Avanzamento barra degli alleati ---
  const m = desc.match(new RegExp(`Attack Bar\\s+of\\s+${ALLY}[^.]*?by\\s+(\\d+)%`, "i"))
    || desc.match(new RegExp(`(?:increase|fill|recover)s?\\s+${ALLY}'?\\s*(?:'s\\s+)?Attack Bar[^.]*?by\\s+(\\d+)%`, "i"));
  if (m) out.atbBoost = Number(m[1]);
  if (out.atbBoost == null) {
    const e = effects.find((x) => /(?:increase\s+atb|attack\s*bar)/i.test(effName(x)) && !x?.self_effect);
    // Senza una percentuale vera non si inventa niente (prima usciva "+0%").
    if (e && new RegExp(ALLY, "i").test(desc) && typeof e.quantity === "number" && e.quantity > 0) out.atbBoost = e.quantity;
  }

  // --- Barra a UN solo alleato (es. Konamiya: "Fills up an ally target's
  // Attack Bar" = la riempie al 100%; oppure "...of an ally by 50%").
  const one = desc.match(/Attack Bar\s+of\s+an?\s+ally(?:\s+target)?[^.]*?by\s+(\d+)%/i)
    || desc.match(/(?:increase|fill|recover)s?\s+an?\s+ally(?:\s+target)?'s\s+Attack Bar[^.]*?by\s+(\d+)%/i);
  if (one) out.atbOne = Number(one[1]);
  else if (/fills?\s+up\s+(?:the\s+)?(?:an?\s+)?ally(?:\s+target)?'s\s+Attack Bar|fills?\s+up\s+the\s+Attack Bar\s+of\s+an?\s+ally/i.test(desc)) out.atbOne = 100;
  if (out.atbOne != null) out.atbOneCd = cdTurns;

  // Effetti di squadra che arrivano da una passiva: dipendono da condizioni
  // (morte di un alleato, inizio battaglia...) che il tool non simula.
  if (passive) { out.spdBuff = false; out.atbBoost = null; out.atbOne = null; }
  if (out.atbOne != null) out.atbOneCd = cdTurns;
  if (out.spdBuff) out.spdBuffCd = cdTurns;
  // Frase della skill da cui si è capito che è un supporto (per controllarle tutte).
  if (out.spdBuff || out.atbBoost != null || out.atbOne != null) {
    out.supText = desc.split(/(?<=[.!])\s+/).filter((x) => /Attack Speed|Attack Bar/i.test(x)).map((x) => x.trim()).slice(0, 3);
  }
  if (out.atbBoost != null) out.atbBoostCd = cdTurns;
  // Barra data solo a una condizione (Flora, 21/12/2026: Mihyang dà il 15%
  // solo se col suo turno toglie buff). Si guarda la frase della barra:
  // "if", "for each", "per", "when"... -> nel tool parte spenta.
  // ("Removes harmful effects and increases the Attack Bar" NON è
  // condizionale: la barra arriva sempre.)
  const atbSents = desc.split(/(?<=[.!])\s+/).filter((x) => /Attack Bar/i.test(x));
  const isOne = (x) => /\ban?\s+ally\b/i.test(x);
  if (out.atbBoost != null) out.atbBoostCond = atbSents.filter((x) => !isOne(x)).some((x) => ATB_COND.test(x));
  if (out.atbOne != null) out.atbOneCond = atbSents.filter(isOne).some((x) => ATB_COND.test(x));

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
  for (const sent of desc.split(/(?<=[.!])\s+/)) {
    if (/increases?\s+your\s+Attack Speed\s+for\s+\d+\s+turns?/i.test(sent) && !/\bif\s+you\s+(?:get|are)|when\s+you\s+(?:get|are)\s+(?:attacked|hit)/i.test(sent)) {
      const d = sent.match(/for\s+(\d+)\s+turns?/i);
      out.selfBuff = { cd: passive ? 1 : cdTurns ?? 1, turns: d ? Number(d[1]) : 2 };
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

  // --- Ignora DEF in base alla differenza di speed (Ciri, Rigna...) ---
  if (/ignor\w*\s[^.]*Defense[^.]*difference[^.]*Attack Speed/i.test(desc)) out.defIgnoreSpd = true;
  return out;
}

// Unisce i flag di tutte le skill di un mostro.
export function mergeFlags(list) {
  const out = { spdBuff: false, atbBoost: null, defIgnoreSpd: false, spdBuffCd: null, atbBoostCd: null, atbOne: null, atbOneCd: null };
  for (const f of list) {
    if (!f) continue;
    if (f.spdBuff) { out.spdBuff = true; out.spdBuffTurns = Math.max(out.spdBuffTurns || 0, f.spdBuffTurns || 2); if (f.spdBuffCd != null) out.spdBuffCd = out.spdBuffCd == null ? f.spdBuffCd : Math.min(out.spdBuffCd, f.spdBuffCd); }
    if (f.atbBoost != null) {
      // Una barra sempre attiva vince su una condizionale.
      if (out.atbBoost == null || (out.atbBoostCond && !f.atbBoostCond)) out.atbBoostCond = !!f.atbBoostCond;
      if (f.atbBoost >= (out.atbBoost ?? 0)) out.atbBoostCd = f.atbBoostCd;
      out.atbBoost = Math.max(out.atbBoost ?? 0, f.atbBoost);
    }
    if (f.atbOne != null && f.atbOne >= (out.atbOne ?? 0)) { out.atbOne = f.atbOne; out.atbOneCd = f.atbOneCd; out.atbOneCond = !!f.atbOneCond; }
    if (f.defIgnoreSpd) out.defIgnoreSpd = true;
    if (f.selfSpd) out.selfSpd = [...(out.selfSpd || []), ...f.selfSpd];
    if (f.selfBuff && (!out.selfBuff || (f.selfBuff.cd ?? 99) < (out.selfBuff.cd ?? 99))) out.selfBuff = f.selfBuff;
    if (f.stack && !out.stack) out.stack = f.stack;
    if (f.supText) out.supText = [...(out.supText || []), ...f.supText];
  }
  return out;
}
