import { NextResponse } from "next/server";
import { getCurrentUser, canManage } from "../../../../lib/auth";
import { getAliases, setAlias, removeAlias, findUnknownMonster } from "../../../../lib/monsters";
import { safeJson } from "../../../../lib/apiUtils";

// Nomignoli di gilda: { "Nomignolo": "Nome Ufficiale" }.
export async function GET() {
  return NextResponse.json({ aliases: await getAliases() });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || !canManage(user)) return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const { nickname, officialName } = data;
  if (!nickname?.trim() || !officialName?.trim()) return NextResponse.json({ error: "Servono il nomignolo e il mostro." }, { status: 400 });
  if ((await findUnknownMonster([officialName])) !== null) return NextResponse.json({ error: `"${officialName}" non è un mostro riconosciuto.` }, { status: 400 });
  return NextResponse.json({ ok: true, aliases: await setAlias(nickname, officialName) });
}

export async function DELETE(request) {
  const user = await getCurrentUser();
  if (!user || !canManage(user)) return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  return NextResponse.json({ ok: true, aliases: await removeAlias(data.nickname) });
}
