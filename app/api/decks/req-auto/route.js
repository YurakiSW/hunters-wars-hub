import { NextResponse } from "next/server";
import { getCurrentUser, canManageDecks } from "../../../../lib/auth";
import { listDecks, updateDeck } from "../../../../lib/decks";
import { computeAutoReq, allVariantKeys } from "../../../../lib/deckReq";
import { listDefs } from "../../../../lib/defs";
import { mergeReq } from "../../../../lib/presetReq";

// Calcola i requisiti in automatico per i deck nati dalla Siege che non li
// hanno ancora (quelli scritti a mano non si toccano mai).
export const maxDuration = 60;
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || !canManageDecks(user)) return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  // ?all=1 ricalcola anche quelli già calcolati in automatico (mai i manuali)
  const all = new URL(request.url).searchParams.get("all") === "1";
  const decks = await listDecks();
  const [keysCache, defsCache] = await Promise.all([allVariantKeys(), listDefs()]);
  let done = 0, skipped = 0, noBuild = 0, left = 0;
  const started = Date.now();
  // prima quelli senza requisiti, poi gli automatici più vecchi: premendo di
  // nuovo si va sempre avanti, anche se una volta sola non basta
  const todo = decks
    .filter((d) => all || !d.req)
    .sort((a, b) => (a.req ? a.req.updatedAt || 1 : 0) - (b.req ? b.req.updatedAt || 1 : 0));
  skipped = decks.length - todo.length;
  for (let i = 0; i < todo.length; i++) {
    const d = todo[i];
    if (Date.now() - started > 50000) { left = todo.length - i; break; }
    try {
      const auto = await computeAutoReq(d, { keysCache, defsCache });
      // le soglie messe a mano restano: si aggiorna solo il resto
      if (auto) { await updateDeck(d.id, { req: mergeReq(d.req, auto) }); done++; } else noBuild++;
    } catch { noBuild++; }
  }
  return NextResponse.json({ done, skipped, noBuild, left });
}
