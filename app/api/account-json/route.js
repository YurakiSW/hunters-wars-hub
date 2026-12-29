import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../lib/auth";
import { saveAccount, loadAccount, getAccountMeta, deleteAccount } from "../../../lib/accountStore";
import { safeJson } from "../../../lib/apiUtils";

export const maxDuration = 30;

// GET: il proprio account salvato (?meta=1 solo data e origine).
export async function GET(request) {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  if (new URL(request.url).searchParams.get("meta") === "1") return NextResponse.json({ meta: await getAccountMeta(user.id) });
  const acc = await loadAccount(user.id);
  return NextResponse.json(acc ? { account: acc.compact, meta: acc.meta } : { account: null, meta: null });
}

// POST: carica/aggiorna dal browser (il JSON viene già ridotto nel browser).
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  try {
    const meta = await saveAccount(user.id, data.account, "file");
    return NextResponse.json({ meta });
  } catch (e) {
    return NextResponse.json({ error: e.message || "Salvataggio fallito." }, { status: 400 });
  }
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  await deleteAccount(user.id);
  return NextResponse.json({ ok: true });
}
