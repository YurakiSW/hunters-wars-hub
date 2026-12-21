import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { findDuplicateCounters, cleanupDuplicateCounters, findEquivalentDefs, mergeEquivalentDefs } from "../../../../lib/defs";
import { syncMonstersFromSwarfarm } from "../../monsters/sync/route";
import { safeJson } from "../../../../lib/apiUtils";

// La sincronizzazione del bestiario scarica molte pagine da swarfarm: tempo
// massimo alto, se no Vercel la tronca a metà.
export const maxDuration = 300;

// GET: mostra quanti doppioni ci sono ora, senza cancellare nulla — utile
// per controllare prima di premere il pulsante di pulizia vera.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  }
  const dupGroups = await findDuplicateCounters();
  const equivDefs = await findEquivalentDefs();
  return NextResponse.json({
    ok: true,
    duplicateGroups: dupGroups.length,
    duplicateExtra: dupGroups.reduce((sum, g) => sum + g.length - 1, 0),
    equivalentDefGroups: equivDefs.length,
    equivalentDefExtra: equivDefs.reduce((sum, g) => sum + g.length - 1, 0),
    // Elenco di COSA verrebbe unito, per poterlo controllare prima di
    // premere: l'unione sposta counter tra Difese e non si annulla, e se
    // una coppia collab fosse registrata male accorperebbe difese diverse
    // (14/08/2026, Flora). Per ogni gruppo si segna quale resta (quella con
    // più counter, a parità la più vecchia — stessa regola di
    // mergeEquivalentDefs) e quali ci confluiscono dentro.
    equivalentDefDetails: equivDefs.map((g) => {
      const ordinate = [...g].sort(
        (a, b) => (b.counters?.length || 0) - (a.counters?.length || 0) || String(a.id).localeCompare(String(b.id))
      );
      return ordinate.map((d, i) => ({
        monsters: d.monsters,
        counters: d.counters?.length || 0,
        tenuta: i === 0,
      }));
    }),
  });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  }
  const { data, error: parseError } = await safeJson(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  if (data.action === "merge_equivalent_defs") {
    const result = await mergeEquivalentDefs();
    return NextResponse.json({ ok: true, ...result });
  }
  if (data.action === "cleanup_duplicates") {
    const result = await cleanupDuplicateCounters();
    return NextResponse.json({ ok: true, ...result });
  }
  if (data.action === "sync_monsters") {
    try {
      const result = await syncMonstersFromSwarfarm();
      return NextResponse.json({ ok: true, ...result });
    } catch (err) {
      return NextResponse.json({ error: `Sincronizzazione fallita: ${String(err.message || err)}` }, { status: 502 });
    }
  }
  return NextResponse.json({ error: "Azione non valida." }, { status: 400 });
}
