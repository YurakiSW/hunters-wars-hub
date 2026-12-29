import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../../lib/auth";
import { getOrCreateKey } from "../../../../lib/accountStore";

// POST {renew:true} = nuova chiave (quella vecchia smette di funzionare).
export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  let renew = false;
  try { renew = !!(await request.json())?.renew; } catch {}
  const key = await getOrCreateKey(user.id, { renew });
  return NextResponse.json({ ok: true, renewed: renew, hasKey: !!key });
}
