import { NextResponse } from "next/server";
import { getCurrentUser, canManage } from "../../../../../lib/auth";
import { getDef, createCounter } from "../../../../../lib/defs";
import { findUnknownMonster } from "../../../../../lib/monsters";
import { validateCounterPayload } from "../../../../../lib/gameData";
import { safeJson } from "../../../../../lib/apiUtils";

export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!user || user.status !== "approved") {
    return NextResponse.json({ error: "Non autorizzato." }, { status: 401 });
  }

  const def = await getDef(params.id);
  if (!def) return NextResponse.json({ error: "Difesa non trovata." }, { status: 404 });

  const { data: payload, error: parseError } = await safeJson(request);
  if (parseError) return NextResponse.json({ error: parseError }, { status: 400 });

  const errors = validateCounterPayload(payload);
  if (errors.length) {
    return NextResponse.json({ error: "Campi mancanti o non validi: " + errors.join("; ") }, { status: 400 });
  }

  const unknown = await findUnknownMonster(payload.units.map((u) => u.name));
  if (unknown !== null) return NextResponse.json({ error: `"${unknown}" non è un mostro riconosciuto.` }, { status: 400 });
  for (const targetName of payload.focus) {
    if (!def.monsters.some((m) => m.toLowerCase() === targetName.toLowerCase())) {
      return NextResponse.json({ error: `"${targetName}" non è tra i mostri di questa Difesa.` }, { status: 400 });
    }
  }

  const counter = await createCounter(
    def.id,
    {
      offense: payload.units.slice(0, 3).map((u) => u.name),
      lead: payload.units.slice(0, 3).find((u) => u.lead)?.name || payload.units[0].name,
      turnOrder: payload.turnOrder,
      units: payload.units,
      focus: payload.focus,
      strategy: payload.strategy,
      warning: payload.warning,
      tag: payload.tag === "alternative" ? "alternative" : "main",
      video: payload.video,
      images: payload.images,
    },
    { authorId: user.id, authorNickname: user.nickname, autoApprove: canManage(user) }
  );

  return NextResponse.json({ counter });
}
