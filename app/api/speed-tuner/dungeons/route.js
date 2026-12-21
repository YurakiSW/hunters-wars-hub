import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { getDungeonsForSpeedTuner } from "../../../../lib/speedTunerData";

// Nemici fissi dei dungeon (Speed Tuner, modalità Dungeon). Letti dalla sync
// dei mostri con SWARFARM. Ammesso anche il rank Accademia.
export async function GET() {
  const user = await getCurrentUser({ allowAcademy: true });
  if (!user || user.status !== "approved") {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  }
  const { list, extra } = await getDungeonsForSpeedTuner();
  return NextResponse.json({ dungeons: list, extra }, { headers: { "Cache-Control": "private, max-age=600" } });
}
