import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../lib/auth";
import { listDefTeams } from "../../../lib/teams";

// Difese consigliate: team di difesa dei membri approvati da un Admin.
export async function GET() {
  const user = await getCurrentUser();
  if (user?.status !== "approved") return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  return NextResponse.json({ teams: await listDefTeams() });
}
