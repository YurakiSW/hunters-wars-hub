import { NextResponse } from "next/server";
import { getCurrentUser, canManageDecks } from "../../../../lib/auth";
import { listDecks, updateDeck } from "../../../../lib/decks";
import { computeAutoReq, deckHasSiegeBuild, allVariantKeys } from "../../../../lib/deckReq";

// Calcola i requisiti in automatico per i deck nati dalla Siege che non li
// hanno ancora (quelli scritti a mano non si toccano mai).
export const maxDuration = 60;
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || !canManageDecks(user)) return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  // ?all=1 ricalcola anche quelli già calcolati in automatico (mai i manuali)
  const all = new URL(request.url).searchParams.get("all") === "1";
  const decks = await listDecks();
  const keysCache = await allVariantKeys();
  let done = 0, skipped = 0, noBuild = 0;
  const started = Date.now();
  for (const d of decks) {
    if (d.req?.source === "manual") { skipped++; continue; }
    if (d.req && d.req.source === "auto" && !all) { skipped++; continue; }
    if (!deckHasSiegeBuild(d)) { noBuild++; continue; }
    if (Date.now() - started > 50000) break; // il resto al prossimo clic
    try {
      const req = await computeAutoReq(d, { keysCache });
      if (req) { await updateDeck(d.id, { req }); done++; } else skipped++;
    } catch { skipped++; }
  }
  const left = decks.filter((d) => !d.req && deckHasSiegeBuild(d)).length - done;
  return NextResponse.json({ done, skipped, noBuild, left: Math.max(0, left) });
}
