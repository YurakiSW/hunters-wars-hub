import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { ingestCounterLogText } from "../../../../lib/counterIngest";
import { listLogImports, recordLogImport } from "../../../../lib/logImportHistory";
import { safeJson } from "../../../../lib/apiUtils";

// Caricamento a mano di un log SWEX/SWProxy: serve per i log di chi non ha il
// plugin. Stessa elaborazione dei dati del plugin (lib/counterIngest.js).
export const maxDuration = 60;

const denied = (user) => (!user || !isAdmin(user) ? NextResponse.json({ error: "Solo Admin." }, { status: 403 }) : null);

// GET: i log già caricati.
export async function GET() {
  return denied(await getCurrentUser()) || NextResponse.json({ history: await listLogImports() });
}

// POST { logText }: importa un pezzo di log (il browser spezza quelli grandi).
// POST { record: { fingerprint, size, stats } }: a import finito, lo segna in cronologia.
export async function POST(request) {
  const user = await getCurrentUser();
  const no = denied(user);
  if (no) return no;
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });

  if (data.record) {
    if (typeof data.record.fingerprint !== "string") return NextResponse.json({ error: "Dati mancanti." }, { status: 400 });
    await recordLogImport({ ...data.record, nickname: user.nickname });
    return NextResponse.json({ ok: true });
  }
  if (!data.logText || typeof data.logText !== "string") return NextResponse.json({ error: "Manca il testo del log." }, { status: 400 });
  const result = await ingestCounterLogText(data.logText);
  if (result.error) return NextResponse.json({ error: result.error }, { status: 400 });
  return NextResponse.json({ ok: true, ...result });
}
