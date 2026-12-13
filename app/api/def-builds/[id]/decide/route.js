import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../../lib/auth";
import { safeJson } from "../../../../../lib/apiUtils";
import { decideProposal, canManageDefBuilds } from "../../../../../lib/defBuilds";

// Decisione su una proposta automatica collegata a una scheda modificata a
// mano: { choice: "both" | "auto" | "manual" }.
export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!user || !canManageDefBuilds(user)) return NextResponse.json({ error: "Solo Admin, Revisori e Siege Leader." }, { status: 403 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const r = await decideProposal(params.id, data.choice);
  if (r.error) return NextResponse.json({ error: r.error }, { status: 400 });
  return NextResponse.json({ ok: true });
}
