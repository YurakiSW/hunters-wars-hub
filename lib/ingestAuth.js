import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";

// Autenticazione del plugin SWEX, uguale per tutte le /api/ingest/*: non c'è il
// cookie di sessione (chiama il PC con SWEX, non un browser), quindi si usa la
// chiave segreta SWEX_INGEST_TOKEN di Vercel, mandata nell'header x-ingest-token.
// Restituisce null se va bene, altrimenti la risposta d'errore da dare.
export function ingestAuthError(request) {
  const expected = process.env.SWEX_INGEST_TOKEN;
  if (!expected || expected.length < 16) {
    return NextResponse.json({ error: "SWEX_INGEST_TOKEN non configurata su Vercel (almeno 16 caratteri)." }, { status: 503 });
  }
  const got = Buffer.from(request.headers.get("x-ingest-token") || "");
  const want = Buffer.from(expected);
  if (got.length === want.length && timingSafeEqual(got, want)) return null;
  return NextResponse.json({ error: "Chiave non valida." }, { status: 401 });
}
