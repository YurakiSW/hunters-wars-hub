import { NextResponse } from "next/server";
import { getSyncedMonsters } from "../../../../lib/monsters";

// Dati per lo speed tuner (21/12/2026): solo quello che serve al tool, così
// anche il rank Accademia lo può leggere senza vedere altro del sito.
// Arriva dalla sync dei mostri con SWARFARM (si aggiorna con le patch).
export async function GET(request) {
  // Pubblico (Speed Tuner aperto a tutti): sono solo dati di gioco da SWARFARM.
  const synced = await getSyncedMonsters();
  // ?selfspeed=1 -> elenco dei mostri la cui speed cambia da sola in battaglia,
  // con la frase della skill (per decidere le regole del tool).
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
      l: ls ? { amount: ls.amount, area: ls.area, element: ls.element || null } : null,
      b: m.spdBuff ? 1 : 0, a: m.atbBoost ?? null, d: m.defIgnoreSpd ? 1 : 0, bc: m.spdBuffCd ?? null, ac: m.atbBoostCd ?? null, o: m.atbOne ?? null, oc: m.atbOneCd ?? null,
    });
  }
  monsters.sort((a, b) => a.n.localeCompare(b.n));
  return NextResponse.json(
    { monsters, hasSpeed: monsters.some((m) => m.s != null), hasSkills: withSkills > 0 },
    { headers: { "Cache-Control": "public, max-age=300, s-maxage=600, stale-while-revalidate=86400" } },
  );
}
