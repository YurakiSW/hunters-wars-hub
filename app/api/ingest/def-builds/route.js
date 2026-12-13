import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { safeJson } from "../../../../lib/apiUtils";
import { saveDefStats, saveDefTeams, saveDefEquip, reevaluate } from "../../../../lib/defBuilds";

// DEF BUILDS dal plugin SWEX (13/12/2026, Flora). Stessa autenticazione di
// /api/ingest/siege-defense (header x-ingest-token = SWEX_INGEST_TOKEN).
//
//   defStats : win rate di tutte le difese (scheda iniziale della siege)
//   defTeams : le squadre di un giocatore (si apre il giocatore in gioco)
//   defEquip : rune/artefatti/relic di una difesa (si tocca un mostro)
//   defOwn   : le difese di chi ha il plugin, dal login (squadre + rune insieme)
//
// Dopo ogni salvataggio si ricalcolano le schede (lib/defBuilds.reevaluate):
// è la sola parte che decide se creare, aggiornare o proporre.
export const maxDuration = 60;

function tokenOk(request) {
  const expected = process.env.SWEX_INGEST_TOKEN;
  if (!expected || expected.length < 16) return "not-configured";
  const got = request.headers.get("x-ingest-token") || "";
  const a = Buffer.from(got);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function POST(request) {
  const auth = tokenOk(request);
  if (auth === "not-configured") {
    return NextResponse.json({ error: "SWEX_INGEST_TOKEN non configurata su Vercel (almeno 16 caratteri)." }, { status: 503 });
  }
  if (!auth) return NextResponse.json({ error: "Chiave non valida." }, { status: 401 });

  const { data, error: parseError } = await safeJson(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  try {
    let saved;
    if (data.action === "defStats") saved = await saveDefStats(data);
    else if (data.action === "defTeams") saved = await saveDefTeams(data);
    else if (data.action === "defEquip") saved = await saveDefEquip(data);
    else if (data.action === "defOwn") {
      const teams = await saveDefTeams(data);
      const equip = await saveDefEquip(data);
      saved = { decks: equip.decks, teams: teams.decks };
    } else {
      return NextResponse.json({ error: "Azione sconosciuta." }, { status: 400 });
    }
    const result = await reevaluate({ force: true });
    return NextResponse.json({ ok: true, saved, ...result });
  } catch (err) {
    return NextResponse.json({ error: `Salvataggio fallito: ${String(err.message || err)}` }, { status: 500 });
  }
}
