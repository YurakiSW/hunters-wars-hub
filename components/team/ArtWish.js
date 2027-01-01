"use client";
// Artefatti di un mostro: di base li sceglie il tool a logica (e dice cosa cerca), se si
// scrive un effetto o un main comandano quelli (Flora, 1/1/2027).
import { C } from "../deck/GameBits";
import { FX_GROUPS, SIDES, ART_MAIN, MAX_FX, fxName, fxShort, fxSide, autoFx, mainAuto } from "../../lib/artifacts";

// I buff che rendono più forti servono solo se nel team (o il mostro stesso) li dà qualcuno.
const NEEDS = { 206: ["S", "SPD"], 204: ["A", "ATK"], 205: ["D", "DEF"], 207: ["C", "CRI Rate"] };

export default function ArtWish({ u, i, profiles, onChange }) {
  const art = u.art || { left: null, right: null, fx: [] }, fx = art.fx || [];
  const set = (p) => onChange({ ...u, art: { ...art, fx, ...p } });
  const auto = mainAuto(autoFx(u, i, profiles)).slice(0, 4);
  const useless = profiles.every(Boolean) ? fx.filter((c) => NEEDS[c] && !profiles[i].self.includes(NEEDS[c][0]) && !profiles.some((p) => p.give.includes(NEEDS[c][0]))) : [];
  const field = { fontSize: 12, padding: "4px 4px", minWidth: 0 };
  return (
    <div style={{ borderTop: "1px solid rgba(211,169,79,.3)", marginTop: 8, paddingTop: 8 }}>
      <div style={{ display: "grid", gridTemplateColumns: "auto minmax(0, 1fr) minmax(0, 1fr)", gap: 5, alignItems: "center" }}>
        <b style={{ fontSize: 12, color: C.gold, marginRight: 3 }}>Artefatti</b>
        {SIDES.map(({ key, label }) => (
          <select key={key} value={art[key] || ""} onChange={(e) => set({ [key]: e.target.value || null })} style={field} aria-label={`Main dell'artefatto ${label} di ${u.name}`}>
            <option value="">{label}: libero</option>
            {Object.keys(ART_MAIN).map((m) => <option key={m} value={m}>{label}: {m}</option>)}
          </select>
        ))}
      </div>
      <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 6, alignItems: "center" }}>
        {fx.map((c, n) => (
          <button key={c} onClick={() => set({ fx: fx.filter((x) => x !== c) })} aria-label={`Togli ${fxName(c)}`} title="Tocca per toglierlo"
            style={{ display: "inline-flex", alignItems: "center", gap: 5, maxWidth: "100%", height: 28, borderRadius: 7, padding: "0 8px", fontSize: 11.5, fontWeight: 700, border: `1px solid ${C.gold}`, background: "rgba(211,169,79,.14)", color: "var(--text)" }}>
            <b style={{ color: C.gold }}>{n + 1}</b><span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{fxName(c)}</span><span style={{ color: "var(--text-faint)" }}>✕</span>
          </button>
        ))}
        {fx.length < MAX_FX && (
          <select value="" onChange={(e) => e.target.value && set({ fx: [...fx, Number(e.target.value)] })} style={{ ...field, width: fx.length ? 92 : "100%", height: 28 }} aria-label={`Aggiungi un effetto degli artefatti di ${u.name}`}>
            <option value="">{fx.length ? "+ altro" : "Effetti: scelti a logica"}</option>
            {FX_GROUPS.map((g) => (
              <optgroup key={g.label} label={g.label}>
                {g.ids.filter((c) => !fx.includes(c)).map((c) => <option key={c} value={c}>{fxName(c)}{fxSide(c) ? ` (solo ${fxSide(c) === 1 ? "Attributo" : "Tipo"})` : ""}</option>)}
              </optgroup>
            ))}
          </select>
        )}
      </div>
      {!fx.length && auto.length > 0 && <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4, lineHeight: 1.4 }}>Cerco: {auto.map(fxShort).join(" · ")}</div>}
      {fx.length > 1 && <div style={{ fontSize: 10.5, color: "var(--text-faint)", marginTop: 4 }}>L'1 conta di più.</div>}
      {useless.map((c) => <div key={c} style={{ fontSize: 11.5, color: C.yellow, marginTop: 4 }}>Nel team nessuno dà il buff di {NEEDS[c][1]}: {fxName(c)} qui non serve.</div>)}
    </div>
  );
}
