import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin, canManageDecks } from "../../../../../lib/auth";
import { getTeam, setShared, propose, withdraw, review } from "../../../../../lib/teams";
import { safeJson } from "../../../../../lib/apiUtils";

// share / unshare / propose / withdraw: il proprietario. approve / reject: solo Admin.
// Chi può già creare deck da solo (Admin; Deck Builder per l'attacco) proponendo
// pubblica subito, senza passare dalla revisione.
export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (user?.status !== "approved") return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const team = await getTeam(params.id);
  const act = data?.action;
  let r;
  if (act === "approve" || act === "reject") {
    if (!isAdmin(user)) return NextResponse.json({ error: "Solo gli Admin approvano i team." }, { status: 403 });
    if (!team) return NextResponse.json({ error: "Team non trovato: forse è stato eliminato." }, { status: 404 });
    r = await review(team, { ok: act === "approve", reason: data.reason, by: user.nickname });
  } else {
    if (team?.ownerId !== user.id) return NextResponse.json({ error: "Team non trovato." }, { status: 404 });
    if (act === "share" || act === "unshare") r = await setShared(team, act === "share");
    else if (act === "withdraw") r = await withdraw(team);
    else if (act === "propose") {
      r = await propose(team);
      if (r.team && (isAdmin(user) || (team.kind === "atk" && canManageDecks(user)))) r = await review(r.team, { ok: true, by: user.nickname });
    } else return NextResponse.json({ error: "Azione non valida." }, { status: 400 });
  }
  if (r.error) return NextResponse.json({ error: r.error }, { status: r.status || 400 });
  return NextResponse.json(team.ownerId === user.id ? { team: r.team } : { ok: true });
}
