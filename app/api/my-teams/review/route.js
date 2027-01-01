import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { listPending } from "../../../../lib/teams";

// Team proposti dai membri, in attesa di un Admin.
export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  return NextResponse.json({ pending: await listPending() });
}
