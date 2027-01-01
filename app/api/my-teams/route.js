import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../lib/auth";
import { listTeams, createTeam } from "../../../lib/teams";
import { safeJson } from "../../../lib/apiUtils";

const member = async () => { const u = await getCurrentUser(); return u?.status === "approved" ? u : null; };

// I propri team. Le rune salvate le vede solo il proprietario.
export async function GET() {
  const user = await member();
  if (!user) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  return NextResponse.json({ teams: await listTeams(user.id) });
}

export async function POST(request) {
  const user = await member();
  if (!user) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const r = await createTeam(user, data?.team);
  return NextResponse.json(r, { status: r.status || 200 });
}
