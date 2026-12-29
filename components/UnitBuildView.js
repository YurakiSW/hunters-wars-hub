"use client";
// Build di un mostro: ora con la grafica "come in gioco" (29/12/2026, Flora),
// la stessa di ATK Deck. Vedi components/GameBuild.js.
import GameBuild from "./GameBuild";
export default function UnitBuildView({ u }) {
  return <GameBuild u={u} />;
}
