import { NextResponse } from "next/server";
import { getCurrentUser, canManage, isAdmin } from "../../../../lib/auth";
import { findEquivalentDefs, mergeDefs, planDuplicateCounters, cleanupDuplicateCounters } from "../../../../lib/defs";
import { safeJson } from "../../../../lib/apiUtils";

// GET: difese doppie e counter doppi che ci sono ora, senza toccare nulla.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !canManage(user)) {
    return NextResponse.json({ error: "Solo Admin e Revisori." }, { status: 403 });
  }
  const [groups, counters] = await Promise.all([findEquivalentDefs(), planDuplicateCounters()]);
  return NextResponse.json({
    ok: true,
    defs: groups.map((g) => g.map((d) => ({ id: d.id, monsters: d.monsters, counters: d.counters.length }))),
    counters,
  });
}

// POST { action: "merge_defs", keepId }: unisce il gruppo di quella difesa, che
//   resta; le altre spariscono e i loro counter ci finiscono dentro. Il gruppo si
//   ricalcola QUI: se intanto è cambiato qualcosa non si unisce niente a caso.
// POST { action: "clean_counters" }: toglie i counter doppi (solo Admin).
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || !canManage(user)) {
    return NextResponse.json({ error: "Solo Admin e Revisori possono unire le Difese." }, { status: 403 });
  }
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });

  if (data.action === "merge_defs") {
    const group = (await findEquivalentDefs()).find((g) => g[0].id === data.keepId);
    if (!group) return NextResponse.json({ error: "Questo gruppo non c'è più: ricarica l'elenco." }, { status: 409 });
    const result = await mergeDefs(group[0].id, group.slice(1).map((d) => d.id));
    return NextResponse.json({ ok: true, ...result });
  }
  if (data.action === "clean_counters") {
    if (!isAdmin(user)) return NextResponse.json({ error: "Solo un Admin può togliere i counter doppi." }, { status: 403 });
    return NextResponse.json({ ok: true, ...(await cleanupDuplicateCounters()) });
  }
  return NextResponse.json({ error: "Azione non valida." }, { status: 400 });
}
