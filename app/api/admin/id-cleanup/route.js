import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { runIdCleanup, undoIdCleanup } from "../../../../lib/idNameCleanup";
import { safeJson } from "../../../../lib/apiUtils";

export const maxDuration = 300;

// Pulizia dei nomi "Nome (ID x)" doppioni nei dati salvati (Flora, 29/12/2026).
// action: check (solo conta) | apply (pulisce, si può ripetere finché done) | undo
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    if (data.action === "undo") return NextResponse.json(await undoIdCleanup());
    const r = await runIdCleanup({ apply: data.action === "apply", cursor: data.cursor || "0", undoId: data.undoId || null });
    return NextResponse.json({ ok: true, ...r });
  } catch (err) {
    return NextResponse.json({ error: String(err.message || err) }, { status: 500 });
  }
}
