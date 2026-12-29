"use client";
// Build di UN mostro con la grafica "come in gioco" (Flora, 29/12/2026):
// statistiche della scheda a sinistra (base bianca + bonus verde come in
// gioco), esagono delle 6 rune a destra, set, artefatti, relic e note.
// Si usa ovunque si mostra una build: Difese, DEF BUILDS, ATK Deck.
import { useEffect, useState } from "react";
import { RuneHex, SetChip, StatPanel, ArtifactsStrip, runesForSets, monsterOf, useMonsterIndex, C } from "./deck/GameBits";
import { parseSets, parseMains, setsPieces } from "../lib/presetReq";

function sheetOf(cs) {
  if (!cs) return null;
  const o = {
    hp: cs.hp ?? cs.hpCombat, atk: cs.atk ?? cs.atkCombat, def: cs.def ?? cs.defCombat, spd: cs.spd ?? cs.spdCombat,
    critRate: cs.critRate ?? cs.critRateCombat, critDmg: cs.critDmg ?? cs.critDmgCombat, resistance: cs.resistance ?? cs.resistanceCombat, accuracy: cs.accuracy ?? cs.accuracyCombat,
  };
  return Object.values(o).some((v) => v != null) ? o : null;
}

function useNarrow(px = 420) {
  const [n, setN] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia(`(max-width: ${px}px)`);
    const f = () => setN(mq.matches);
    f(); mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, [px]);
  return n;
}

export default function GameBuild({ u, hexSize = 118 }) {
  const idx = useMonsterIndex();
  const narrow = useNarrow();
  if (!u) return null;
  const base = monsterOf(idx, u.name)?.maxStats || null;
  const sets = parseSets(u.runes);
  const main = parseMains(u.stats);
  const stats = sheetOf(u.combatStats);
  const pieces = setsPieces(sets);
  const hs = narrow ? Math.min(hexSize, 104) : hexSize;
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ background: C.panel, border: `1px solid rgba(211,169,79,.55)`, borderRadius: 10, padding: "8px 10px" }}>
        <div style={{ display: "flex", gap: 6, alignItems: "center", justifyContent: "space-between", flexWrap: stats || base ? "nowrap" : "wrap" }}>
          {(stats || base) && <StatPanel base={base} values={stats || {}} compact plainColor={C.green} />}
          <div style={{ flex: "0 0 auto", display: "flex", justifyContent: "center", margin: stats || base ? 0 : "0 auto" }}>
            <RuneHex runes={runesForSets(sets, main)} size={hs} />
          </div>
        </div>
        <div style={{ marginTop: 6, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap", fontSize: 11.5 }}>
          <span style={{ color: "var(--text-faint)", fontWeight: 700 }}>Set:</span>
          {sets.length ? <SetChip sets={sets} size={16} /> : <span style={{ color: "var(--text-faint)" }}>{u.runes?.trim() && u.runes.trim() !== "Set libero" ? u.runes : "Set libero"}</span>}
          {sets.length > 0 && pieces < 6 && <span style={{ color: "var(--text-faint)", fontSize: 10.5 }}>(+{6 - pieces} libere)</span>}
        </div>
        {u.statsFlexible && u.statsMinText && (
          <div style={{ marginTop: 4, textAlign: "center", fontSize: 11.5, color: C.yellow }}>Minimi: {u.statsMinText}</div>
        )}
        {!main && u.stats && !u.statsFlexible && (
          <div style={{ marginTop: 4, textAlign: "center", fontSize: 11, color: "var(--text-muted)" }}>Main 2/4/6: {u.stats}</div>
        )}
      </div>
      <ArtifactsStrip u={u} />
      {u.notes?.filter(Boolean).length > 0 && (
        <ul style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, color: "var(--text-muted)" }}>
          {u.notes.filter(Boolean).map((n, i) => <li key={i}>{n}</li>)}
        </ul>
      )}
    </div>
  );
}
