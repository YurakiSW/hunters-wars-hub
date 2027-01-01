import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { canManageDefBuilds } from "../../../../lib/defBuilds";
import { deleteDefTeam } from "../../../../lib/teams";

export async function DELETE(_request, { params }) {
  const user = await getCurrentUser();
  if (user?.status !== "approved" || !canManageDefBuilds(user)) return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  await deleteDefTeam(params.id);
  return NextResponse.json({ ok: true });
}
