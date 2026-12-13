import { NextResponse } from "next/server";
import { timingSafeEqual } from "crypto";
import { safeJson } from "../../../../lib/apiUtils";
import { ingestCounterLogText } from "../../../../lib/counterIngest";

// Counter dal plugin SWEX (13/12/2026, Flora). Stessa autenticazione di
// /api/ingest/siege-defense (header x-ingest-token = SWEX_INGEST_TOKEN).
//
//   action "attackLog": risposta GetGuildSiegeBattleLog della scheda ATTACCHI
//                       (log_type 1), già ridotta dal plugin.
//   action "replay":    un replay completo aperto in gioco
//                       (GetGuildSiegeBattleReplayData) + la riga della
//                       scheda ATTACCHI a cui appartiene (esito e squadre).
//
// Il lavoro vero lo fa lib/counterIngest.js, che riusa i parser e il sistema
// cross-player esistenti: i duplicati si scartano da soli (battleId e
// captureId), quindi rimandare lo stesso dato è innocuo.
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
    if (data.action === "attackLog") {
      const resp = data.response;
      if (!resp || resp.command !== "GetGuildSiegeBattleLog" || !Array.isArray(resp.log_list)) {
        return NextResponse.json({ error: "Risposta non valida (serve GetGuildSiegeBattleLog con log_list)." }, { status: 400 });
      }
      const text = `API Command: GetGuildSiegeBattleLog - plugin\nResponse:\n${JSON.stringify(resp)}\n\n`;
      const result = await ingestCounterLogText(text);
      if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true, ...result });
    }

    if (data.action === "replay") {
      const { row, replay } = data;
      if (!row || !replay || typeof replay.replay_data !== "string") {
        return NextResponse.json({ error: "Replay non valido (servono row e replay.replay_data)." }, { status: 400 });
      }
      // La riga della scheda ATTACCHI dà esito e squadre (è quello che il
      // parser usa per il win rate); il replay aggiunge le rune. Si
      // ricostruisce lo stesso formato del log completo con le due parti.
      const battleLog = { command: "GetGuildSiegeBattleLog", log_list: [{ battle_log_list: [row] }] };
      const replayResp = { command: "GetGuildSiegeBattleReplayData", replay_data: replay.replay_data };
      const text =
        `API Command: GetGuildSiegeBattleLog - plugin\nResponse:\n${JSON.stringify(battleLog)}\n\n` +
        `API Command: GetGuildSiegeBattleReplayData - plugin\nResponse:\n${JSON.stringify(replayResp)}\n\n`;
      const result = await ingestCounterLogText(text);
      if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
      return NextResponse.json({ ok: true, ...result });
    }

    return NextResponse.json({ error: "Azione sconosciuta." }, { status: 400 });
  } catch (err) {
    return NextResponse.json({ error: `Import fallito: ${String(err.message || err)}` }, { status: 500 });
  }
}
