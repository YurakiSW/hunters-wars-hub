import { NextResponse } from "next/server";
import { userIdForKey, saveAccount } from "../../../../lib/accountStore";
import { safeJson } from "../../../../lib/apiUtils";

// Aggiornamento automatico dell'account dal plugin personale di SWEX:
// header x-account-key = chiave personale del giocatore (vale solo per lui).
export const maxDuration = 30;
export async function POST(request) {
  const userId = await userIdForKey(request.headers.get("x-account-key"));
  if (!userId) return NextResponse.json({ error: "Chiave personale non valida: riscarica il plugin dal sito." }, { status: 401 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    const meta = await saveAccount(userId, data.account, "swex");
    return NextResponse.json({ ok: true, meta });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Salvataggio fallito." }, { status: 400 });
  }
}
