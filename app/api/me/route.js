import { NextResponse } from "next/server";
import { getCurrentUser } from "../../../lib/auth";

export async function GET() {
  const user = await getCurrentUser({ allowAcademy: true });
  if (!user) return NextResponse.json({ user: null });
  const { passwordHash, ...safe } = user;
  return NextResponse.json({ user: safe });
}
