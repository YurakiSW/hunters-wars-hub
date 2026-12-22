import { ATB_COND } from "../../../../lib/skillFlags";
import { NextResponse } from "next/server";
import { getSyncedMonsters } from "../../../../lib/monsters";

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
      l: ls ? { amount: ls.amount, area: ls.area, element: ls.element || null } : null,
      b: m.spdBuff ? 1 : 0, a: m.atbBoost ?? null, d: m.defIgnoreSpd ? 1 : 0, bc: m.spdBuffCd ?? null, ac: m.atbBoostCd ?? null, o: m.atbOne ?? null, oc: m.atbOneCd ?? null, sb: m.selfBuff ?? null, st: m.spdStack ?? null, bt: m.spdBuffTurns ?? null, or: m.atbOneRule ?? null, ...condOf(m),
    });
  }
  // Doppioni "Nome (ID n)" (Flora, 22/12/2026: "Light Werner" e "Light
  // Werner (ID 30904)"): nel bestiario restano, ma nello Speed Tuner se il
  // gemello senza ID ha stesso elemento, stessa speed base e stesse skill di
  // supporto sono lo stesso mostro per la speed -> si mostra una volta sola.
  const sig = (m) => JSON.stringify([m.e, m.s, m.b, m.a, m.d, m.o, m.sb, m.st, m.l]);
  const byName = new Map(monsters.map((m) => [m.n, m]));
  const shown = monsters.filter((m) => {
    const mm = m.n.match(/^(.*) \(ID \d+\)$/);
    if (!mm) return true;
    const twin = byName.get(mm[1]);
    return !(twin && sig(twin) === sig(m));
  });
  monsters.length = 0; monsters.push(...shown);
  monsters.sort((a, b) => a.n.localeCompare(b.n));
  return NextResponse.json(
    { monsters, hasSpeed: monsters.some((m) => m.s != null), hasSkills: withSkills > 0 },
    { headers: { "Cache-Control": "public, max-age=60, s-maxage=60, stale-while-revalidate=300" } },
  );
}
