import { ATB_COND } from "../../../../lib/skillFlags";
import { NextResponse } from "next/server";
import { getSyncedMonsters, getTwins } from "../../../../lib/monsters";
import { normalizeMonsterName } from "../../../../lib/textUtils";
import { getEffectIcons } from "../../../../lib/speedTunerData";

const FX_BASE = "https://swarfarm.com/static/herders/images/buffs/";

// Dati per lo speed tuner (21/12/2026): solo quello che serve al tool, così
// anche il rank Accademia lo può leggere senza vedere altro del sito.
// Arriva dalla sync dei mostri con SWARFARM (si aggiorna con le patch).
// Barra data SOLO a una condizione (Flora, 21/12/2026: Mihyang dà il 15%
// solo se col suo turno toglie buff, e solo con la seconda skill). Si
// riconosce dalla frase della skill: "if", "for each", "when"... Questi
// effetti nel tool partono spenti e si accendono a mano.
// Dato dalla sincronizzazione (atbBoostCond/atbOneCond); se manca (bestiario
// sincronizzato prima) si ricava dal testo della skill salvato.
const condOf = (m) => {
  const sents = (m.supText || []).filter((x) => /Attack Bar/i.test(x));
  const one = sents.filter((x) => /\ban?\s+ally\b/i.test(x));
  const all = sents.filter((x) => !/\ban?\s+ally\b/i.test(x));
  return {
    ax: (m.atbBoostCond != null ? m.atbBoostCond : all.some((x) => ATB_COND.test(x))) ? 1 : 0,
    ox: (m.atbOneCond != null ? m.atbOneCond : one.some((x) => ATB_COND.test(x))) ? 1 : 0,
  };
};

async function fxIcons() {
  try {
    const fx = await getEffectIcons();
    if (!fx) return null;
    return { speed: fx.speed ? FX_BASE + fx.speed : null, immunity: fx.immunity ? FX_BASE + fx.immunity : null, shield: fx.shield ? FX_BASE + fx.shield : null };
  } catch { return null; }
}

export async function GET(request) {
  // Pubblico (Speed Tuner aperto a tutti): sono solo dati di gioco da SWARFARM.
  const synced = await getSyncedMonsters();
  // ?selfspeed=1 -> elenco dei mostri la cui speed cambia da sola in battaglia,
  // con la frase della skill (per decidere le regole del tool).
  // ?supports=1 -> tutti i mostri che il tool tratta come supporti (speed buff,
  // barra a tutti, barra a un alleato), con ricarica e frase della skill.
  if (new URL(request.url).searchParams.get("supports")) {
    const list = synced.filter((m) => m.spdBuff || m.atbBoost > 0 || m.atbOne > 0).map((m) => ({
      nome: m.name,
      speedBuff: m.spdBuff ? { ricarica: m.spdBuffCd ?? null, turni: m.spdBuffTurns ?? null } : null,
      barraATutti: m.atbBoost > 0 ? { percento: m.atbBoost, ricarica: m.atbBoostCd ?? null, soloSeCondizione: !!condOf(m).ax } : null,
      barraAUno: m.atbOne > 0 ? { percento: m.atbOne, ricarica: m.atbOneCd ?? null, soloSeCondizione: !!condOf(m).ox, aChi: m.atbOneRule === "highest" ? "barra più alta" : m.atbOneRule === "lowest" ? "barra più bassa" : "bersaglio" } : null,
      skill: m.supText || null,
    }));
    list.sort((a, b) => a.nome.localeCompare(b.nome));
    return NextResponse.json({ totale: list.length, mostri: list });
  }
  // Controllo icone effetti: ?effects=1 elenca nomi, file e indirizzi.
  if (new URL(request.url).searchParams.get("effects")) {
    const fx = await getEffectIcons();
    return NextResponse.json({
      scelte: fx ? { speed: fx.speed && FX_BASE + fx.speed, immunity: fx.immunity && FX_BASE + fx.immunity, shield: fx.shield && FX_BASE + fx.shield } : null,
      tutti: (fx?.raw || []).map(([n, f, b]) => ({ nome: n, buff: !!b, icona: FX_BASE + f })),
    });
  }
  if (new URL(request.url).searchParams.get("selfspeed")) {
    const list = synced.filter((m) => m.selfSpd?.length).map((m) => ({ nome: m.name, speedBase: m.baseSpeed ?? null, skill: m.selfSpd }));
    list.sort((a, b) => a.nome.localeCompare(b.nome));
    return NextResponse.json({ totale: list.length, mostri: list });
  }
  const monsters = [];
  let withSkills = 0;
  for (const m of synced) {
    if (m.spdBuff != null) withSkills++;
    const ls = /attack\s*speed|^spd$/i.test(String(m.leaderSkill?.attribute || "")) ? m.leaderSkill : null;
    monsters.push({
      n: m.name, c: m.com2usId ?? null, e: m.element || null, s: m.baseSpeed ?? null, i: m.iconUrl || null,
      f: m.family ?? null, aw: m.awaken ?? null,
      // Pushback / stun sui nemici (opzione "Effetti" dello Speed Tuner).
      hx: Array.isArray(m.hostile) && m.hostile.length ? m.hostile.map((h) => ({ k: h.kind, ab: h.absorb ? 1 : 0, p: h.pct ?? null, t: h.turns ?? null, c: h.chance, a: h.aoe ? 1 : 0, r: h.resist === false ? 0 : 1, q: h.cond ? 1 : 0, h: h.hits || 1, cd: h.cd ?? null, ph: h.perHit ? 1 : 0, ii: h.ignImm ? 1 : 0 })) : null,
      l: ls ? { amount: ls.amount, area: ls.area, element: ls.element || null } : null,
      b: m.spdBuff ? 1 : 0, a: m.atbBoost ?? null, d: m.defIgnoreSpd ? 1 : 0, cap: m.spdCap ? 1 : 0, ob: m.atbOneBuff ?? null, im: m.immGrant || null, dm: m.spdDmgMax ?? null, sa: m.selfAtb ?? null, ev: m.spdEvent ?? null, ae: m.advEv ?? null, bc: m.spdBuffCd ?? null, ac: m.atbBoostCd ?? null, o: m.atbOne ?? null, oc: m.atbOneCd ?? null, sb: m.selfBuff ?? null, st: m.spdStack ?? null, bt: m.spdBuffTurns ?? null, or: m.atbOneRule ?? null, ...condOf(m),
    });
  }
  // Coppie collab <-> normale (Flora, 22/12/2026): le stesse dell'Admin che
  // fanno l'icona mezza e mezza nei counter. Nello Speed Tuner una voce sola
  // (nome canonico), con "alt" = l'altro nome e "ai" = la sua icona. Solo
  // coppie segnate in Admin: niente unioni "a occhio".
  try {
    const twins = await getTwins();
    const byNorm = new Map(monsters.map((m) => [normalizeMonsterName(m.n), m]));
    const drop = new Set();
    for (const [altNorm, canonical] of Object.entries(twins || {})) {
      const alt = byNorm.get(altNorm);
      const can = byNorm.get(normalizeMonsterName(canonical));
      if (!alt || !can || alt === can) continue;
      can.alt = [...(can.alt || []), alt.n];
      if (!can.ai && alt.i) can.ai = alt.i;
      drop.add(alt);
    }
    if (drop.size) { const keep = monsters.filter((m) => !drop.has(m)); monsters.length = 0; monsters.push(...keep); }
  } catch { /* senza coppie si mostra tutto separato, come prima */ }
  monsters.sort((a, b) => a.n.localeCompare(b.n));
  return NextResponse.json(
    { monsters, hasSpeed: monsters.some((m) => m.s != null), hasSkills: withSkills > 0, fx: await fxIcons() },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" } },
  );
}
