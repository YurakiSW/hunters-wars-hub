import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { getSyncedMonsters } from "../../../../lib/monsters";

// Dati per lo speed tuner (21/12/2026): solo quello che serve al tool, così
// anche il rank Accademia lo può leggere senza vedere altro del sito.
// Arriva dalla sync dei mostri con SWARFARM (si aggiorna con le patch).
export async function GET() {
  const user = await getCurrentUser({ allowAcademy: true });
  if (!user || user.status !== "approved") {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  }
  const synced = await getSyncedMonsters();
  const monsters = [];
  let withSkills = 0;
  for (const m of synced) {
    if (m.spdBuff != null) withSkills++;
    const ls = m.leaderSkill?.attribute === "Attack Speed" ? m.leaderSkill : null;
    monsters.push({
      n: m.name, c: m.com2usId ?? null, e: m.element || null, s: m.baseSpeed ?? null, i: m.iconUrl || null,
      l: ls ? { amount: ls.amount, area: ls.area, element: ls.element || null } : null,
      b: m.spdBuff ? 1 : 0, a: m.atbBoost ?? null, d: m.defIgnoreSpd ? 1 : 0,
    });
  }
  monsters.sort((a, b) => a.n.localeCompare(b.n));
  return NextResponse.json(
    { monsters, hasSpeed: monsters.some((m) => m.s != null), hasSkills: withSkills > 0 },
    { headers: { "Cache-Control": "private, max-age=300" } },
  );
}
