import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { safeJson } from "../../../../lib/apiUtils";
import { editCard, deleteCard, canManageDefBuilds } from "../../../../lib/defBuilds";

// Modifica ed eliminazione: solo Admin e Revisori, come per i Counter.
export async function PATCH(request, { params }) {
  const user = await getCurrentUser();
  if (!user || !canManageDefBuilds(user)) return NextResponse.json({ error: "Solo Admin, Revisori e Siege Leader." }, { status: 403 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const card = await editCard(params.id, data, user.nickname);
  if (!card) return NextResponse.json({ error: "Scheda non trovata." }, { status: 404 });
  return NextResponse.json({ card });
}

export async function DELETE(request, { params }) {
  const user = await getCurrentUser();
  if (!user || !canManageDefBuilds(user)) return NextResponse.json({ error: "Solo Admin, Revisori e Siege Leader." }, { status: 403 });
  const ok = await deleteCard(params.id);
  if (!ok) return NextResponse.json({ error: "Scheda non trovata." }, { status: 404 });
  return NextResponse.json({ ok: true });
}
