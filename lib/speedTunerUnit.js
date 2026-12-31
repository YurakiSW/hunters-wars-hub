// Dal mostro sincronizzato all'unità della timeline (Flora, 31/12/2026: "deve
// essere PERFETTO"). Stesso codice per lo Speed Tuner e per il controllo
// automatico delle skill: quello che il controllo prova è quello che vede chi
// usa il tool. Funzioni pure, niente rete.
import { ATB_COND, barNoSelf } from "./skillFlags";
import { defBossOnlyFor, defFullAtFor, isChilling, isElsharion } from "./speedTunerCalc";

// Barra data SOLO a una condizione (Mihyang: 15% solo se toglie buff).
export const condOf = (m) => {
  const sents = (m.supText || []).filter((x) => /Attack Bar/i.test(x));
  const one = sents.filter((x) => /\ban?\s+ally\b/i.test(x));
  const all = sents.filter((x) => !/\ban?\s+ally\b/i.test(x));
  return {
    ax: (m.atbBoostCond != null ? m.atbBoostCond : all.some((x) => ATB_COND.test(x))) ? 1 : 0,
    ox: (m.atbOneCond != null ? m.atbOneCond : one.some((x) => ATB_COND.test(x))) ? 1 : 0,
  };
};

// Skill-up della barra (Andrei, 31/12/2026): { effetto: { b: % base, u: [gradini] } }.
// Arrivano dalla sincronizzazione; questi valgono finché il bestiario salvato non li ha.
const BAR_UPS = {
  11034: { all: { b: 30, u: [10] } }, // Belladeon 2A
  11533: { all: { b: 30, u: [5, 10] } }, // Bernard 2A
  15931: { all: { b: 20, u: [10] } }, // Megan 2A
  11731: { all: { b: 50, u: [10] } }, // Purian 2A
  12132: { all: { b: 15, u: [10] } }, // Colleen 2A
  12033: { one: { b: 30, u: [10, 10] } }, // Moria 2A
  10131: { one: { b: 25, u: [20] } }, // Elucia 2A
};
// Quanti skill-up ha il mostro sulla carta e che % ne esce. Le 2A partono da 0 (in
// gioco quasi nessuno le potenzia: Flora, 31/12/2026), gli altri da skill maxata.
function barUpsOf(m, u) {
  const is2A = m.aw === 2 || / 2A$/.test(m.n || "");
  return Object.entries(m.bu || {}).map(([k, { b, u: steps }]) => {
    const want = Number(u.barLv?.[k] ?? (is2A ? 0 : steps.length));
    const lv = Math.max(0, Math.min(steps.length, Math.floor(want) || 0));
    return { k, lv, max: steps.length, pct: Math.round(b * (100 + steps.slice(0, lv).reduce((x, y) => x + y, 0))) / 100 };
  });
}

// Mostro sincronizzato -> dati compatti dell'endpoint dello Speed Tuner.
export function tunerShape(m) {
  const ls = /attack\s*speed|^spd$/i.test(String(m.leaderSkill?.attribute || "")) ? m.leaderSkill : null;
  return {
    n: m.name, c: m.com2usId ?? null, e: m.element || null, s: m.baseSpeed ?? null, i: m.iconUrl || null,
    f: m.family ?? null, aw: m.awaken ?? null,
    hx: Array.isArray(m.hostile) && m.hostile.length ? m.hostile.map((h) => ({ k: h.kind, ab: h.absorb ? 1 : 0, p: h.pct ?? null, t: h.turns ?? null, c: h.chance, a: h.aoe ? 1 : 0, r: h.resist === false ? 0 : 1, q: h.cond ? 1 : 0, h: h.hits || 1, cd: h.cd ?? null, ph: h.perHit ? 1 : 0, ii: h.ignImm ? 1 : 0, sk: h.sk ?? null, pa: h.passive ? 1 : 0, ss: h.selfStun || 0, al: h.alliesToo ? 1 : 0 })) : null,
    l: ls ? { amount: ls.amount, area: ls.area, element: ls.element || null } : null,
    b: m.spdBuff ? 1 : 0, a: m.atbBoost ?? null, bu: m.barUps ?? BAR_UPS[m.com2usId] ?? null, d: m.defIgnoreSpd ? 1 : 0, cap: m.spdCap ? 1 : 0, ob: m.atbOneBuff ?? null, oa: m.atbOneAlt ?? null, oe: m.oneExtra ? 1 : 0, bn: m.spdBuffNoSelf ? 1 : 0, sk: m.supSk || null, sm: m.selfAtbMore || null, z: m.allZero || null, i2: m.immMore || null, iu: m.immune || null, ap: m.atbPassive ? 1 : 0, an: (m.atbBoostNoSelf != null ? m.atbBoostNoSelf : (m.supText || []).some(barNoSelf)) ? 1 : 0, im: m.immGrant || null, dm: m.spdDmgMax ?? null, sa: m.selfAtb ?? null, ev: m.spdEvent ?? null, ae: m.advEv ?? null, bc: m.spdBuffCd ?? null, ac: m.atbBoostCd ?? null, o: m.atbOne ?? null, oc: m.atbOneCd ?? null, sb: m.selfBuff ?? null, st: m.spdStack ?? null, bt: m.spdBuffTurns ?? null, or: m.atbOneRule ?? null, ...condOf(m),
  };
}

// Homunculus Luce: Fast Pace si sceglie con l'evoluzione (Nicola, 29/12/2026).
export function isFastPaceMon(name) { return /^light homunculus\b/i.test(String(name || "")); }
// Jamire (drago Vento): Illusion of Time azzera le ricariche di tutti gli alleati.
export function isJamire(name) { return /^(wind dragon\b|jamire\b)/i.test(String(name || "")); }
// Altre skill a scelta dell'Homunculus che cambiano i turni (al massimo delle skill-up).
const HOMO_SKILLS = {
  light: [
    { id: "alphaAcc", label: "Alpha-Accelerate", tip: "Operation Alpha - Accelerate: riempie la barra di un alleato. Ricarica 3.", atbOne: 100, atbOneCd: 3 },
    { id: "betaAcc", label: "Beta-Accelerate", tip: "Operation Beta - Accelerate: barra +20% a tutti gli alleati. Ricarica 3.", atbAll: 20, atbAllCd: 3 },
  ],
  dark: [
    { id: "unbalanced", label: "Unbalanced Field", tip: "Unbalanced Field: speed buff a tutti gli alleati per 2 turni (lo slow sui nemici non è simulato). Ricarica 4.", buff: true, buffCd: 4 },
  ],
};
export function homoSkillsOf(name) {
  const m = String(name || "").match(/^(light|dark)\s+homunculus\b/i);
  return m ? HOMO_SKILLS[m[1].toLowerCase()] : null;
}

// Parte "automatica" dell'unità: speed buff, barre, immunità, effetti sui nemici.
// u = scheda (toggle dell'utente), ctx = { mode, adv } (adv = Effetti/ADVANCED acceso).
export function unitFromShape(m, u, ctx = {}) {
  const mode = ctx.mode || "siege";
  const adv = !!ctx.adv;
  const fixed = u.fixed != null || u.fixedSpeed;
  const barUps = fixed ? [] : barUpsOf(m, u);
  if (barUps.length) {
    const p = Object.fromEntries(barUps.map((x) => [x.k, x.pct]));
    m = { ...m, a: p.all ?? m.a, o: p.one ?? m.o, sa: m.sa && p.self ? { ...m.sa, pct: p.self } : m.sa };
  }
  const support = fixed ? null : (m.b || m.a > 0 || m.o > 0 || m.sa || m.im || isFastPaceMon(u.name) || isJamire(u.name) || homoSkillsOf(u.name))
    ? {
      // Ogni effetto si può spegnere/accendere a mano (Roberto, 21/12/2026);
      // quelli condizionali (Mihyang) partono spenti.
      buff: !!m.b && u.buffOn !== false, buffCd: m.bc ?? null, buffHas: !!m.b, buffTurns: m.bt || 2, buffNoSelf: !!m.bn,
      imm: m.im || null, immMore: m.i2 || null, immTarget: u.immTarget || null,
      // Da che skill viene ogni effetto: in un turno se ne usa una sola.
      sk: m.sk || null,
      // Dice Magician Luce: insieme al buff la barra di TUTTI va a 0 e lei resta stunnata.
      allZero: m.z || null,
      atbAll: m.a > 0 && (u.atbAllOn ?? !m.ax) ? m.a : null, atbAllCd: m.ac ?? null,
      atbOne: m.o > 0 && (u.atbOneOn ?? !m.ox) ? m.o : null, atbOneCd: m.oc ?? null,
      atbAllPct: m.a > 0 ? m.a : null, atbAllCond: !!m.ax, atbOnePct: m.o > 0 ? m.o : null, atbOneCond: !!m.ox,
      oneTarget: u.oneTarget || null, oneRule: m.or || null, oneBuff: m.ob || null, oneExtra: !!m.oe, oneAlt: m.o > 0 ? m.oa || null : null, atbAllPassive: !!m.ap, atbAllNoSelf: !!m.an, selfAtbPassive: !!m.sa?.passive, selfAtbSk: m.sa?.sk ?? null, selfExtra: !!m.sa?.extra, selfMore: m.sm && u.selfAtbOn !== false ? m.sm : null,
      fastPaceHas: isFastPaceMon(u.name), fastPace: isFastPaceMon(u.name) && !!u.fastPaceOn, fastPaceCd: 4, fastPaceTarget: u.fastPaceTarget || null, fastPaceTarget2: adv ? u.fastPaceTarget2 || null : null,
      resetHas: isJamire(u.name), resetCdTurn: adv && isJamire(u.name) && u.resetOn ? (u.resetTurn || 2) : null,
      homo: homoSkillsOf(u.name),
      selfAtbPct: m.sa?.pct ?? null, selfAtbCond: !!m.sa?.cond,
      selfAtb: m.sa && (u.selfAtbOn ?? !m.sa.cond) ? m.sa.pct : null, selfAtbCd: m.sa?.cd ?? null,
      ...(() => {
        const on = (homoSkillsOf(u.name) || []).filter((x) => u.homoOn?.[x.id]);
        const o = {};
        if (on.length) o.sk = { ...(m.sk || {}) };
        for (const x of on) {
          o.sk[x.atbOne ? "one" : x.atbAll ? "all" : "buff"] = x.id; // ognuna è una skill a sé
          if (x.atbOne) { o.atbOne = x.atbOne; o.atbOneCd = x.atbOneCd; o.atbOnePct = x.atbOne; }
          if (x.atbAll) { o.atbAll = x.atbAll; o.atbAllCd = x.atbAllCd; o.atbAllPct = x.atbAll; }
          if (x.buff) { o.buff = true; o.buffCd = x.buffCd; o.buffHas = true; o.buffTurns = 2; }
        }
        return o;
      })(),
    }
    : null;
  return {
    selfBuff: u.fixedSpeed || (defBossOnlyFor(u.name) && mode !== "dungeon") || !m.sb ? null : { ...m.sb, sk: m.sk?.sb ?? null },
    stack: u.fixedSpeed ? null : m.st || null,
    support,
    defIgnoreSpd: (!!m.d || /\b(ciri|rigna)\b/i.test(u.name) && !/^fire\s/i.test(u.name)) && !(defBossOnlyFor(u.name) && mode !== "dungeon"),
    defFullAt: defFullAtFor(u.name),
    defBossOnly: defBossOnlyFor(u.name),
    dungeonMode: mode === "dungeon",
    spdDmgMax: m.dm || null,
    hostileAll: fixed || !m.hx ? null : m.hx.map((h, i) => ({ id: i, kind: h.k, absorb: !!h.ab, pct: h.p, turns: h.t, chance: h.c, aoe: !!h.a, resist: h.r !== 0, cond: !!h.q, hits: h.h || 1, cd: h.cd })),
    hostile: !adv || fixed ? null : [
      ...(m.hx || []).map((h, i) => ({ id: i, kind: h.k, absorb: !!h.ab, pct: h.p, turns: h.t, aoe: !!h.a, cd: h.cd, hits: h.ph ? h.h || 1 : 1, ignImm: !!h.ii, sk: h.sk, passive: !!h.pa, selfStun: h.ss || 0, alliesToo: !!h.al, target: u.hxTarget?.[i] || null })).filter((h) => u.hxOn?.[h.id]),
      // Set Despair (Flora, 25/12/2026): 25% di stun a ogni attacco, niente ricarica.
      ...(u.despair ? [{ id: "despair", kind: "stun", turns: 1, aoe: false, cd: null, target: u.despairTarget || null }] : []),
    ],
    // Immune di suo a stun o barra tolta (passiva).
    immune: u.fixed != null ? null : m.iu || null,
    chilling: isChilling(u.name),
    elsharion: !fixed && isElsharion(u.name),
    // La barra a sé solo se è accesa: quasi sempre è a condizione e parte spenta.
    barUps: barUps.filter((x) => x.k !== "self" || support?.selfAtb != null),
    spdCap: u.fixed == null && (!!m.cap || /^(?:leo|wind dragon knight)$/i.test(String(u.name || ""))),
  };
}

// Flag delle skill (mergeFlags) -> campi salvati sul mostro dalla sync.
// Lo usa la sync e lo usa il controllo: stessa strada.
export function fieldsFromFlags(f, advEv) {
  return {
    spdBuff: f.spdBuff, atbBoost: f.atbBoost, defIgnoreSpd: f.defIgnoreSpd, spdCap: !!f.spdCap,
    immGrant: f.immGrant || null, spdDmgMax: f.spdDmgMax ?? null, selfAtb: f.selfAtb ?? null, spdEvent: f.spdEvent ?? null,
    advEv: advEv ?? null, selfSpd: f.selfSpd || null, supText: f.supText || null, selfBuff: f.selfBuff || null, spdStack: f.stack || null,
    atbOne: f.atbOne, atbOneCd: f.atbOneCd, spdBuffCd: f.spdBuffCd, atbBoostCd: f.atbBoostCd,
    atbBoostCond: !!f.atbBoostCond, atbOneCond: !!f.atbOneCond, spdBuffTurns: f.spdBuffTurns ?? null,
    atbOneRule: f.atbOneRule ?? null, atbOneBuff: f.atbOneBuff ?? null, atbOneAlt: f.atbOneAlt ?? null, oneExtra: !!f.oneExtra, atbPassive: !!f.atbPassive, atbBoostNoSelf: !!f.atbBoostNoSelf, supSk: f.sk || null, selfAtbMore: f.selfAtbMore || null, allZero: f.allZero || null, immMore: f.immMore || null, immune: f.immune || null, barUps: f.barUps || null, spdBuffNoSelf: !!f.spdBuffNoSelf, hostile: f.hostile ?? null,
  };
}
