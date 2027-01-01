// Carta d'identità di un mostro per gli artefatti automatici (Flora, 1/1/2027), presa
// dalle sue skill: tipo, buff che dà agli alleati e a sé, e per ogni skill quanto picchia,
// su cosa scala, se cura e se mette debuff. Formato "tipo;alleati;sé;skill|skill|..."
// es. Lushen "1;;;36A|48Axe|122Ax": in fondo, se c'è, il CRI Rate in più che ha di suo; lettere dopo la forza = scala su A atk, D def, H hp, S spd,
// x = tutti i nemici, h = cura alleati, v = cura sé, e = debuff, b = bomba,
// g2 = quanti buff (SPD esclusa) dà agli alleati, c50 = CRI Rate in più solo con quella skill.
const STYLE = { attack: 1, defense: 2, hp: 3, support: 4 };
const BUFF = { "Increase ATK": "A", "Increase DEF": "D", "Increase ATK SPD": "S", "Increase CRI Rate": "C" };
const NEED_ACC = new Set(["Decrease ATB", "Absorb ATB", "Remove Buff", "Steal Buff", "Increase Cooltime"]);

// Valori tipici per confrontare formule diverse: conta solo il rapporto fra le skill.
const TYPICAL = { ATK: 2000, DEF: 1500, "MAX HP": 30000, SPD: 220, "Target MAX HP": 30000, "Current HP": 25000, "Missing HP": 5000, "Attacker's Level": 40, "Target SPD": 180, "Relative SPD": 0.3, "Alive Enemies": 2 };
// Conto semplice (+ - * / ** e parentesi), senza eseguire testo arrivato da fuori.
function calc(src) {
  const t = src.match(/\d+(?:\.\d+)?|\*\*|[-+*/()]/g) || [];
  let p = 0;
  const atom = () => {
    if (t[p] === "(") { p++; const v = sum(); p++; return v; }
    if (t[p] === "-") { p++; return -atom(); }
    return Number(t[p++]) || 0;
  };
  const pow = () => { const a = atom(); if (t[p] !== "**") return a; p++; return a ** pow(); };
  const mul = () => { let a = pow(); while (t[p] === "*" || t[p] === "/") { const op = t[p++], b = pow(); a = op === "*" ? a * b : b ? a / b : 0; } return a; };
  const sum = () => { let a = mul(); while (t[p] === "+" || t[p] === "-") { const op = t[p++], b = mul(); a = op === "+" ? a + b : a - b; } return a; };
  const v = sum();
  return Number.isFinite(v) ? v : 0;
}
const worth = (formula, zero) => calc(String(formula).replace(/\{([^}]+)\}/g, (_, k) => (k === zero ? "0" : String(TYPICAL[k] ?? 0.7))).replace(/\(Fixed\)/g, "").replace(/[A-Z_]{3,}\d*/g, "1"));

// skills: come arrivano da swarfarm (/api/v2/skills).
export function artProfile(archetype, skills) {
  const give = new Set(), self = new Set(), parts = [];
  // CRI Rate in più: sempre (passiva) o solo con una skill; "?" = ne ha anche a condizione
  // (Mina: 100% se il nemico non ha debuff), "+" = oltre 100 diventa CRI Dmg (Reyka).
  let always = 0, maybe = false, over = false;
  const crits = [];
  for (const s of [...skills].sort((a, b) => (a.slot || 0) - (b.slot || 0))) {
    const text = s.description || "", fx = (Array.isArray(s.effects) ? s.effects : []).map((e) => ({ n: e?.effect?.name || "", type: e?.effect?.type || "", self: !!e?.self_effect, aoe: !!e?.aoe, chance: e?.chance }));
    // Il bestiario a volte segna come "di tutti" un buff che la skill dà solo a sé (Jumaline)
    // o una passiva che alza la propria SPD (Miles): decide il testo.
    const mates = /\ball(?:y|ies)\b/i.test(text) && !(s.passive && /increases your attack speed/i.test(text));
    for (const e of fx) {
      const b = BUFF[e.n];
      if (!b) continue;
      if (!e.self && mates) give.add(b); else if (!s.passive && /\byour?\b|increases? the /i.test(text)) self.add(b);
    }
    const has = (...l) => fx.some((e) => l.includes(e.n)), f = s.multiplier_formula || "";
    const hits = !(has("Heal", "Shield") && !/\battacks?\b(?! (?:power|speed|bar))|inflicts?\b[^.]*damage|deals?\b[^.]*damage/i.test(text));
    let pow = 0, scale = "";
    if (f && hits && !/\(Fixed\)/.test(f)) {
      const all = worth(f);
      for (const [k, l] of [["ATK", "A"], ["DEF", "D"], ["MAX HP", "H"], ["SPD", "S"]]) if (f.includes(`{${k}}`) && all > 0 && 1 - worth(f, k) / all >= 0.3) scale += l;
      const ign = fx.find((e) => e.n === "Ignore DEF");
      // Bethony: +20% di ignorare la DEF per ogni buff addosso; in siege ne ha almeno 3-4.
      const per = Number(text.match(/increases the chance by (\d+)% for each beneficial effect/i)?.[1]) || 0;
      // Contro tutti vale di più, e ancora di più se ignora la difesa.
      pow = (all / 2000) * Math.max(1, s.hits || 1) * (s.aoe ? 2 : 1) * (ign ? 1 + (1.2 * Math.min(100, (ign.chance ?? 100) + 4 * per)) / 100 : 1);
    }
    const debuff = fx.some((e) => !e.self && (e.type === "Debuff" || NEED_ACC.has(e.n)));
    for (const line of text.split(/(?<=[.!])\s+/)) {
      const p = line.match(/increases? your (?:Attack Power by \d+% and )?Critical Rate by (\d+)%|your Critical Rate is increased by (\d+)%/i);
      const cond = /\bif\b|when (?:attacking|you)|for the next|for \d+ turn/i.test(line);
      if (s.passive && p && !cond) always += Number(p[1] || p[2]);
      else if ((p && cond) || /critical rate (?:will be at|increases to|to) 100%|with 100% critical rate|critical rate will be increased/i.test(line) || (s.passive && /% critical rate bonus/i.test(line))) maybe = true;
      if (/your Critical Rate exceeds 100%/i.test(line)) over = true;
    }
    const c = text.match(/(?:with a|receives a|has) (\d+)%(?: additional)? Critical Rate|increases your critical rate by (\d+)%/i), plus = s.passive ? 0 : Number(c?.[1] || c?.[2]) || 0;
    crits.push([pow, plus]);
    const gives = new Set(fx.filter((e) => mates && e.type === "Buff" && !e.self && e.aoe && e.n !== "Increase ATK SPD").map((e) => e.n)).size;
    parts.push(`${Math.min(999, Math.round(pow * 10)) || ""}${scale}${s.aoe ? "x" : ""}${has("Heal", "Revive") ? "h" : ""}${has("Self-Heal", "Recovery") ? "v" : ""}${debuff ? "e" : ""}${has("Bomb") ? "b" : ""}${gives ? `g${gives}` : ""}${plus ? `c${plus}` : ""}`);
  }
  const crit = always + (crits.sort((a, b) => b[0] - a[0])[0]?.[1] || 0);
  return `${STYLE[String(archetype || "").toLowerCase()] || ""};${[...give].join("")};${[...self].filter((x) => !give.has(x)).join("")};${parts.slice(0, 4).join("|")}${crit || maybe || over ? `;${crit || ""}${maybe ? "?" : ""}${over ? "+" : ""}` : ""}`;
}

// Testo -> oggetto: { style, give, self, skills: [{ pow, scale, aoe, heal, drain, debuff, bomb }] }
export function readProfile(text) {
  const [style, give = "", self = "", sk = "", crit = ""] = String(text || "").split(";");
  return {
    style: Number(style) || null, give, self, crit: parseInt(crit, 10) || 0, critMaybe: crit.includes("?"), critOver: crit.includes("+"),
    skills: sk ? sk.split("|").map((x) => { const m = x.match(/^(\d*)([ADHS]*)(.*)$/); return { pow: Number(m[1]) || 0, scale: m[2], aoe: m[3].includes("x"), heal: m[3].includes("h"), drain: m[3].includes("v"), debuff: m[3].includes("e"), bomb: m[3].includes("b"), buffs: Number(m[3].match(/g(\d)/)?.[1]) || 0, crit: Number(m[3].match(/c(\d+)/)?.[1]) || 0 }; }) : [],
  };
}
