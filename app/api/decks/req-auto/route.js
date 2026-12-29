import { NextResponse } from "next/server";
import { getCurrentUser, canManageDecks } from "../../../../lib/auth";
import { listDecks, updateDeck } from "../../../../lib/decks";
import { computeAutoReq, deckHasSiegeBuild } from "../../../../lib/deckReq";

// Calcola i requisiti in automatico per i deck nati dalla Siege che non li
// hanno ancora (quelli scritti a mano non si toccano mai).
export const maxDuration = 60;
export async function POST() {
  const user = await getCurrentUser();
  if (!user || !canManageDecks(user)) return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  const decks = await listDecks();
  let done = 0, skipped = 0;
  for (const d of decks) {
    if (d.req?.source === "manual" || !deckHasSiegeBuild(d)) { skipped++; continue; }
    if (d.req && d.req.source === "auto") { skipped++; continue; }
    try {
      const req = await computeAutoReq(d);
      if (req) { await updateDeck(d.id, { req }); done++; } else skipped++;
    } catch { skipped++; }
  }
  return NextResponse.json({ done, skipped });
}
