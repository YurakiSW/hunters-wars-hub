import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { trackOpen, trackMode } from "../../../../lib/speedTunerStats";

// Conteggio utilizzo dello Speed Tuner (pubblico: lo usano anche gli esterni).
// Non deve MAI dare fastidio alla pagina: qualsiasi errore -> 204 e basta.
export async function POST(request) {
  try {
    const body = await request.json().catch(() => ({}));
    const ev = body?.ev;
    if (ev === "mode") { await trackMode(String(body.mode || "")); return new NextResponse(null, { status: 204 }); }
    if (ev !== "open") return new NextResponse(null, { status: 204 });
    const vid = typeof body.vid === "string" ? body.vid.slice(0, 40).replace(/[^\w-]/g, "") : "";
    let nickname = null;
    try {
      const u = await getCurrentUser({ allowAcademy: true });
      if (u && u.status === "approved") nickname = u.nickname || null;
    } catch { /* anonimo */ }
    if (!nickname && !vid) return new NextResponse(null, { status: 204 });
    await trackOpen({ nickname, vid });
  } catch { /* solo statistiche */ }
  return new NextResponse(null, { status: 204 });
}
