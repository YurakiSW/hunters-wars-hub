import { NextResponse } from "next/server";
import { getDungeonsForSpeedTuner } from "../../../../lib/speedTunerData";

// Nemici fissi dei dungeon (Speed Tuner, modalità Dungeon). Letti dalla sync
// dei mostri con SWARFARM. Ammesso anche il rank Accademia.
export async function GET() {
  // Pubblico (Speed Tuner aperto a tutti): sono solo dati di gioco da SWARFARM.
  const { list, extra } = await getDungeonsForSpeedTuner();
  return NextResponse.json({ dungeons: list, extra }, { headers: { "Cache-Control": "public, max-age=600, s-maxage=3600, stale-while-revalidate=86400" } });
}
