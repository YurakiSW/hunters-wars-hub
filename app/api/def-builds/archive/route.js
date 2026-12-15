import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { listArchive } from "../../../../lib/defBuilds";

// Archivio DEF BUILDS: difese eliminate in gioco dai giocatori. Visibile a tutti i membri approvati.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  }
  return NextResponse.json(await listArchive());
}
