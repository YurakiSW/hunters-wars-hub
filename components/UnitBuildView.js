"use client";
// Rune / Stat / Artefatti / Relic / Combat Stats di UN mostro. Stessa resa
// della pagina di una Difesa (app/defs/[id]/page.js, UnitBuildDetails): è
// una copia per non toccare quella pagina; DEF BUILDS la usa per le sue schede.
export default function UnitBuildView({ u }) {
  return (
    <>
      <div className="f-mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 2 }}>
        {/* Le rune ora possono essere indicate ANCHE con "set libero" spuntato
            (16/08/2026, Flora): se scritte si mostrano sempre, "Set libero"
            resta solo per quando il campo è vuoto. */}
        Rune: <span style={{ color: "var(--text)" }}>{u.runes?.trim() || (u.statsFlexible ? "Set libero" : "—")}</span>
      </div>
      <div className="f-mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 8 }}>
        Stat: <span style={{ color: "var(--text)" }}>{u.statsFlexible ? `+ ${u.statsMinText || "—"}` : (u.stats || "—")}</span>
      </div>
      {u.artifactLeft?.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", textTransform: "uppercase" }}>
            Art. Attributo{u.artifactLeftMainStat ? ` (${u.artifactLeftMainStat})` : ""}
          </div>
          <ol style={{ margin: "2px 0", paddingLeft: 16, fontSize: 11.5 }}>
            {u.artifactLeft.map((a, i) => <li key={i}>{a}</li>)}
          </ol>
        </div>
      )}
      {u.artifactRight?.length > 0 && (
        <div style={{ marginBottom: 6 }}>
          <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", textTransform: "uppercase" }}>
            Art. Tipo{u.artifactRightMainStat ? ` (${u.artifactRightMainStat})` : ""}
          </div>
          <ol style={{ margin: "2px 0", paddingLeft: 16, fontSize: 11.5 }}>
            {u.artifactRight.map((a, i) => <li key={i}>{a}</li>)}
          </ol>
        </div>
      )}
      {u.relicMainStat && (
        <div className="f-mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 6 }}>
          Relic: <span style={{ color: "var(--text)" }}>{u.relicMainStat}</span>
        </div>
      )}
      {u.combatStats && Object.values(u.combatStats).some((v) => v != null) && (
        <div style={{ marginBottom: 6 }}>
          <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", textTransform: "uppercase", marginBottom: 3 }}>Combat Stats</div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "1px 12px", fontSize: 11.5 }}>
            {[
              ["HP", u.combatStats.hp], ["ATK", u.combatStats.atk], ["DEF", u.combatStats.def],
              // Accanto alla SPD si mostra quanta ne arriva dalle rune: è il
              // pezzo su cui si lavora quando si fa speed tuning, il resto è
              // base del mostro e non si tocca (14/08/2026, Flora).
              ["SPD", u.combatStats.spd, u.combatStats.spdFromRunes],
              ["CRI Rate", u.combatStats.critRate != null ? `${u.combatStats.critRate}%` : null],
              ["CRI Dmg", u.combatStats.critDmg != null ? `${u.combatStats.critDmg}%` : null],
              ["Resistance", u.combatStats.resistance != null ? `${u.combatStats.resistance}%` : null],
              ["Accuracy", u.combatStats.accuracy != null ? `${u.combatStats.accuracy}%` : null],
            ].map(([label, val, daRune]) => val != null && (
              <div key={label} style={{ display: "flex", justifyContent: "space-between", color: "var(--text-muted)" }}>
                <span>{label}</span>
                <span style={{ color: "var(--text)" }}>
                  {val}
                  {daRune ? <span style={{ color: "var(--green)", opacity: 0.85 }}> (+{daRune})</span> : null}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
      {u.notes?.filter(Boolean).length > 0 && (
        <div>
          <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", textTransform: "uppercase" }}>Note</div>
          <ul style={{ margin: "2px 0", paddingLeft: 16, fontSize: 11.5, color: "var(--text-muted)" }}>
            {u.notes.filter(Boolean).map((n, i) => <li key={i}>{n}</li>)}
          </ul>
        </div>
      )}
    </>
  );
}
