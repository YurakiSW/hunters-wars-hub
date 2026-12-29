import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { getSkillAudit, getSkillRaw } from "../../../../lib/speedTunerData";

export async function GET(request) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  if (new URL(request.url).searchParams.get("full")) {
    const raw = await getSkillRaw();
    if (!raw) return NextResponse.json({ error: "Lancia prima Sincronizza bestiario." }, { status: 404 });
    return new NextResponse(JSON.stringify(raw), { headers: { "content-type": "application/json", "content-disposition": 'attachment; filename="skill-tutti-i-mostri.json"' } });
  }
  return NextResponse.json((await getSkillAudit()) || { counts: null, list: [] });
}
