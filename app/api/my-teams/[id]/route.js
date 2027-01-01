import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { getTeam, saveTeam, deleteTeam } from "../../../../lib/teams";
import { publicView } from "../../../../lib/teamModel";
import { safeJson } from "../../../../lib/apiUtils";

const member = async () => { const u = await getCurrentUser(); return u?.status === "approved" ? u : null; };
const gone = () => NextResponse.json({ error: "Team non trovato, o non è più condiviso." }, { status: 404 });

// Il proprietario vede tutto; gli altri solo se il link è attivo, e senza le rune.
export async function GET(_request, { params }) {
  const user = await member();
  if (!user) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const team = await getTeam(params.id);
  if (!team) return gone();
  if (team.ownerId === user.id) return NextResponse.json({ team, mine: true });
  return team.shared ? NextResponse.json({ team: publicView(team), mine: false }) : gone();
}

export async function PUT(request, { params }) {
  const user = await member();
  if (!user) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const team = await getTeam(params.id);
  if (team?.ownerId !== user.id) return gone();
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  return NextResponse.json(await saveTeam(team, data?.team));
}

export async function DELETE(_request, { params }) {
  const user = await member();
  if (!user) return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const team = await getTeam(params.id);
  if (team?.ownerId !== user.id) return gone();
  await deleteTeam(team);
  return NextResponse.json({ ok: true });
}
