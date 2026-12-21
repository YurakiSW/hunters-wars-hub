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

export function flagsFromSkill(skill) {
  const desc = String(skill?.description || "");
  const effects = Array.isArray(skill?.effects) ? skill.effects : [];
  const effName = (e) => String(e?.effect?.name || e?.name || "");
  const out = { spdBuff: false, atbBoost: null, defIgnoreSpd: false, spdBuffCd: null, atbBoostCd: null, atbOne: null, atbOneCd: null };
  const cdTurns = typeof skill?.cooltime === "number" && skill.cooltime > 0 ? skill.cooltime : null;

  // --- Speed buff agli alleati ---
  const spdText = new RegExp(`(?:increase|grant)s?\\s+(?:the\\s+)?Attack Speed\\s+of\\s+${ALLY}`, "i").test(desc)
    || new RegExp(`${ALLY}'?\\s*(?:'s\\s+)?Attack Speed`, "i").test(desc) && /increase/i.test(desc);
  const spdEff = effects.some((e) => /increase\s+(?:atk\s*spd|attack\s*speed)/i.test(effName(e)) && !e?.self_effect);
  if (spdText || (spdEff && /all(?:y|ies)/i.test(desc))) out.spdBuff = true;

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

  if (out.spdBuff) out.spdBuffCd = cdTurns;
  // Frase della skill da cui si è capito che è un supporto (per controllarle tutte).
  if (out.spdBuff || out.atbBoost != null || out.atbOne != null) {
    out.supText = desc.split(/(?<=[.!])\s+/).filter((x) => /Attack Speed|Attack Bar/i.test(x)).map((x) => x.trim()).slice(0, 3);
  }
  if (out.atbBoost != null) out.atbBoostCd = cdTurns;

  // --- Speed che cambia da sola in battaglia (Chilling, Light Ciri...): si
  // salva la frase della skill per rivederle tutte e dare a ognuna la sua regola.
  const selfSpd = desc.split(/(?<=[.!])\s+/).filter((sent) =>
    /Attack Speed/i.test(sent)
    && /(?:your|own|this monster's|its)\s+Attack Speed\s+(?:increases|is increased|by)|increases\s+your\s+Attack Speed|Attack Speed\s+increases\s+(?:by|in proportion|according)|Attack Speed\s+(?:is\s+)?(?:increased|decreased)\s+(?:by|according|in proportion)/i.test(sent)
    && !new RegExp(ALLY, "i").test(sent));
  if (selfSpd.length) out.selfSpd = selfSpd.map((x) => x.trim()).slice(0, 3);

  // --- Ignora DEF in base alla differenza di speed (Ciri, Rigna...) ---
  if (/ignor\w*\s[^.]*Defense[^.]*difference[^.]*Attack Speed/i.test(desc)) out.defIgnoreSpd = true;
  return out;
}

// Unisce i flag di tutte le skill di un mostro.
export function mergeFlags(list) {
  const out = { spdBuff: false, atbBoost: null, defIgnoreSpd: false, spdBuffCd: null, atbBoostCd: null, atbOne: null, atbOneCd: null };
  for (const f of list) {
    if (!f) continue;
    if (f.spdBuff) { out.spdBuff = true; if (f.spdBuffCd != null) out.spdBuffCd = out.spdBuffCd == null ? f.spdBuffCd : Math.min(out.spdBuffCd, f.spdBuffCd); }
    if (f.atbBoost != null) {
      if (f.atbBoost >= (out.atbBoost ?? 0)) out.atbBoostCd = f.atbBoostCd;
      out.atbBoost = Math.max(out.atbBoost ?? 0, f.atbBoost);
    }
    if (f.atbOne != null && f.atbOne >= (out.atbOne ?? 0)) { out.atbOne = f.atbOne; out.atbOneCd = f.atbOneCd; }
    if (f.defIgnoreSpd) out.defIgnoreSpd = true;
    if (f.selfSpd) out.selfSpd = [...(out.selfSpd || []), ...f.selfSpd];
    if (f.supText) out.supText = [...(out.supText || []), ...f.supText];
  }
  return out;
}
