import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../../lib/auth";
import { syncMonstersFromSwarfarm } from "../../../monsters/sync/route";

// Pulsante "Sincronizza bestiario" dell'Admin: stesso lavoro del cron
// (/api/monsters/sync). Scarica molte pagine da swarfarm: tempo massimo alto,
// se no Vercel la tronca a metà.
export const maxDuration = 300;

export async function POST() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) {
    return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  }
  try {
    const result = await syncMonstersFromSwarfarm();
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    return NextResponse.json({ error: `Sincronizzazione fallita: ${String(err.message || err)}` }, { status: 502 });
  }
}
