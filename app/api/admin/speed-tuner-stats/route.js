import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { getStats } from "../../../../lib/speedTunerStats";

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  return NextResponse.json(await getStats(30));
}
