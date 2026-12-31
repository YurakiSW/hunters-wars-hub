import { NextResponse } from "next/server";
import { getCurrentUser, canManage } from "../../../../lib/auth";
import { getMonsterListForClient, getManualMonsters, addManualMonster, removeManualMonster } from "../../../../lib/monsters";
import { safeJson } from "../../../../lib/apiUtils";

// Elenco mostri per icone, menu e build: lo usano tutte le pagine del sito.
export async function GET(request) {
  const { searchParams } = new URL(request.url);
  if (searchParams.get("manualOnly") === "1") {
    const manual = await getManualMonsters();
    return NextResponse.json({ manual });
  }
  return NextResponse.json({ monsters: await getMonsterListForClient() });
}

export async function POST(request) {
  const user = await getCurrentUser();
  if (!user || !canManage(user)) {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  }
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const { name, iconUrl } = data;
  if (!name?.trim()) return NextResponse.json({ error: "Nome mancante." }, { status: 400 });
  const list = await addManualMonster({ name, iconUrl, addedBy: user.nickname });
  return NextResponse.json({ manual: list });
}

export async function DELETE(request) {
  const user = await getCurrentUser();
  if (!user || !canManage(user)) {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 403 });
  }
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const list = await removeManualMonster(data.name);
  return NextResponse.json({ manual: list });
}
