"use client";
// Le rune (e gli artefatti) di un mostro da cercare in gioco: si tocca quella nel disegno e
// si apre solo lei, niente colonna infinita (Flora, 1/1/2027). Usato da "I miei team" e dai
// deck pubblici. ✓ = ce l'ha già addosso.
import { useState } from "react";
import { RuneHex, SetIcon, C } from "./GameBits";
import { statLine } from "../../lib/runeOptimizer";
import { STAT_CODE_LABEL } from "../../lib/presetReq";
import { fxText, ART_MAIN_NAME, SIDES } from "../../lib/artifacts";

const box = { background: "rgba(0,0,0,.25)", border: "1px solid rgba(211,169,79,.45)", borderRadius: 9, padding: "9px 11px", fontSize: 13, lineHeight: 1.45, marginTop: 8 };
const where = (x, idx) => { const o = x.onMid != null ? idx?.byComId?.get(x.onMid)?.name : null; return x.already ? "Ce l'ha già addosso ✓" : o ? <>Ora su: <b style={{ color: "var(--text)" }}>{o}</b></> : "Nell'inventario"; };
const line = (s) => `${s.label} +${s.value}${s.pct ? "%" : ""}`;

function RuneInfo({ r, idx }) {
  const main = statLine(r.pri), pre = statLine(r.pre);
  return (
    <div style={box}>
      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        <SetIcon name={r.set} size={18} /><b style={{ fontSize: 14 }}>{r.set}, slot {r.slot}</b>{r.as && <span style={{ color: C.gold, fontSize: 12 }}>fa da {r.as}</span>}<span style={{ color: "var(--text-faint)" }}>+{r.up}</span>
        {r.usedElsewhere && <span title="È anche in altri team salvati o in difesa: se la cambi, cambia anche lì." style={{ marginLeft: "auto", fontSize: 10.5, color: C.yellow, border: `1px solid ${C.yellow}`, borderRadius: 4, padding: "0 5px" }}>usata altrove</span>}
      </div>
      {main && <div style={{ fontWeight: 800, color: C.gold }}>{line(main)}{pre && <span style={{ color: "#cdb6ff", fontWeight: 600 }}> · {line(pre)}</span>}</div>}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", columnGap: 10 }}>
        {(r.sec || []).map((e, i) => {
          const s = statLine(e);
          if (!s) return null;
          const now = e.length > 4 ? statLine([e[0], e[1], e[2], e[4]]) : null; // prima del grind
          return <div key={i} style={{ color: now ? C.green : "var(--text-muted)" }}>{now ? <>{line(now)} → <b>{s.value}{s.pct ? "%" : ""}</b></> : line(s)}{s.gem ? <span style={{ color: "#cdb6ff", fontSize: 11, whiteSpace: "nowrap" }}> gemma</span> : null}{!now && s.grind ? <span style={{ color: C.yellow, fontSize: 11, whiteSpace: "nowrap" }}> grind {s.grind}</span> : null}</div>;
        })}
      </div>
      {(r.sec || []).some((e) => e.length > 4) && <div style={{ color: C.green, fontSize: 11.5 }}>In verde: da grindare.</div>}
      <div style={{ color: "var(--text-faint)", marginTop: 3 }}>{where(r, idx)}</div>
    </div>
  );
}

function ArtInfo({ a, label, fx, idx }) {
  if (!a) return <div style={box}><b>Artefatto {label}</b><div style={{ color: "var(--text-faint)" }}>Nessuno adatto libero.</div></div>;
  return (
    <div style={box}>
      <b style={{ fontSize: 14 }}>Artefatto {label}</b> <span style={{ color: "var(--text-faint)" }}>+{a.up}</span>
      <div style={{ fontWeight: 800, color: C.gold }}>{ART_MAIN_NAME[a.m]} +{a.v}</div>
      {a.s.map(([c, v], k) => <div key={k} style={{ color: fx.includes(c) ? C.green : "var(--text-muted)", fontWeight: fx.includes(c) ? 700 : 400 }}>{fxText(c, v)}</div>)}
      <div style={{ color: "var(--text-faint)", marginTop: 3 }}>{where(a, idx)}{a.siege ? " · usato in difesa" : ""}</div>
    </div>
  );
}

// stats: il pannello delle statistiche, a sinistra del disegno. between: righe fra il
// disegno e la runa aperta. fx: effetti degli artefatti da evidenziare.
export default function GearView({ u, idx, size = 118, stats, between = null, fx = [], gap = 4 }) {
  const [sel, setSel] = useState(null); // 1-6 = runa, "left"/"right" = artefatto
  const pick = (k) => setSel((x) => (x === k ? null : k));
  const rune = u.runes.find((r) => r.slot === sel), side = SIDES.findIndex((s) => s.key === sel);
  const move = [...u.runes, ...(u.arts || []), u.relic].filter((x) => x && !x.already).length;
  return (
    <>
      <div style={{ display: "flex", gap, alignItems: "center", justifyContent: "space-between", flexWrap: size > 130 ? "wrap" : "nowrap" }}>
        {stats}
        <div style={{ flexShrink: 0, display: "flex", flexDirection: "column", alignItems: "center", gap: 6 }}>
          <RuneHex size={size} selected={sel} onSlot={pick} runes={u.runes.map((r) => ({ slot: r.slot, set: r.set, done: r.already, main: [2, 4, 6].includes(r.slot) ? STAT_CODE_LABEL[r.pri?.[0]] : null }))} />
          {u.arts && (
            <div style={{ display: "flex", gap: 5 }}>
              {SIDES.map((s, k) => (
                <button key={s.key} onClick={() => pick(s.key)} aria-pressed={sel === s.key} aria-label={`Artefatto ${s.label}`}
                  style={{ borderRadius: 7, padding: "5px 7px", fontSize: 10.5, fontWeight: 800, lineHeight: 1.2, border: `1px solid ${sel === s.key ? C.gold : "rgba(211,169,79,.45)"}`, background: sel === s.key ? "rgba(211,169,79,.3)" : "rgba(0,0,0,.25)", color: "var(--text)" }}>
                  {s.label}<br /><span style={{ color: u.arts[k]?.already ? C.green : C.gold }}>{u.arts[k] ? ART_MAIN_NAME[u.arts[k].m] : "—"}{u.arts[k]?.already ? " ✓" : ""}</span>
                </button>
              ))}
            </div>
          )}
          {u.relic && <div style={{ borderRadius: 7, padding: "4px 9px", fontSize: 10.5, fontWeight: 800, border: "1px solid rgba(211,169,79,.45)", background: "rgba(0,0,0,.25)" }}>Relic <span style={{ color: u.relic.already ? C.green : C.gold }}>{u.relic.main} +{u.relic.v}%{u.relic.already ? " ✓" : ""}</span></div>}
        </div>
      </div>
      {between}
      {rune ? <RuneInfo r={rune} idx={idx} /> : side >= 0 ? <ArtInfo a={u.arts[side]} label={SIDES[side].label} fx={fx} idx={idx} />
        : <div style={{ fontSize: 12, color: "var(--text-faint)", marginTop: 8 }}>{move ? `Tocca una runa${u.arts ? " o un artefatto" : ""} per vedere quale cercare. ✓ = già addosso.` : "Ha già addosso tutto ✓"}</div>}
    </>
  );
}
