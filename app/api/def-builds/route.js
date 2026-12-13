import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../lib/auth";
import { listCards } from "../../../lib/defBuilds";

// Elenco delle schede DEF BUILDS: visibile a tutti i membri approvati.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  }
  return NextResponse.json(await listCards());
}
