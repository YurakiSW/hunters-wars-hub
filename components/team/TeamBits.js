"use client";
// Pezzi comuni di "I miei team": riquadro del team, stato, testo per la chat.
import { GameMonster, SetChip, C } from "../deck/GameBits";
import { STAT_KEYS, STAT_LABEL, STAT_PCT } from "../../lib/presetReq";
import { teamTitle, toDeck, KIND_LABEL } from "../../lib/teamModel";
import { formatTeamForChat } from "../../lib/textUtils";

export const fmt = (k, v) => (v == null ? "—" : `${Math.round(v).toLocaleString("it-IT")}${STAT_PCT[k] ? "%" : ""}`);
export const minsText = (u) => STAT_KEYS.filter((k) => u.mins?.[k]).map((k) => `${STAT_LABEL[k]} ${fmt(k, u.mins[k])}`).join(" · ");
export const teamLink = (id) => `${window.location.origin}/miei-team/${id}`;

// Testo pronto per WhatsApp, con il link in fondo.
export function chatText(team) {
  const deck = toDeck(team);
  deck.units.forEach((u, i) => { const m = minsText(team.units[i]); if (m) u.notes = [`Minimi: ${m}`]; });
  return `${team.kind === "def" ? "🛡 *Difesa*\n" : ""}${formatTeamForChat(deck)}${team.notes?.trim() ? `\n\n${team.notes.trim()}` : ""}\n\n${teamLink(team.id)}`;
}
export async function copyText(text) {
  try { await navigator.clipboard.writeText(text); return true; } catch { window.prompt("Copia da qui:", text); return false; }
}

const STATUS = {
  pending: { label: "In revisione", bg: "var(--ember-soft)", color: "var(--ember)" },
  approved: { label: "Pubblico", bg: "var(--green-soft)", color: "var(--green)" },
  rejected: { label: "Non approvato", bg: "var(--red-soft)", color: "var(--red)" },
};
export function StatusBadge({ team }) {
  const s = STATUS[team.proposal?.status];
  return s ? <span className="badge" style={{ background: s.bg, color: s.color }}>{s.label}</span> : null;
}

// Stesso riquadro della galleria di ATK Deck.
export function TeamTile({ units, idx, onOpen, children }) {
  return (
    <div onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }} className="deck-tile" style={{ cursor: "pointer" }}>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, padding: "12px 6px 6px" }}>
        {units.map((u, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, width: 78 }}>
            {u.name ? <GameMonster name={u.name} lead={u.lead} idx={idx} size={56} showName /> : <EmptySlot size={62} />}
            {u.name && <SetChip sets={u.setsOpt} size={14} label={false} />}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px 9px", flexWrap: "wrap", borderTop: "1px solid rgba(211,169,79,.18)", marginTop: 4 }}>{children}</div>
    </div>
  );
}
// Telefono: i 3 mostri in fila, si tocca quello da vedere (Flora, 1/1/2027).
export function UnitStrip({ units, sel, onSel, idx, ordered, notes = [] }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
      {units.map((u, i) => (
        <button key={i} onClick={() => onSel(i)} aria-pressed={sel === i} aria-label={u.name || `Mostro ${i + 1}`}
          style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, minWidth: 0, padding: "9px 4px 6px", borderRadius: 11, border: `1.5px solid ${sel === i ? C.gold : "var(--border)"}`, background: sel === i ? "rgba(211,169,79,.13)" : "var(--surface)", color: "var(--text)" }}>
          {u.name ? <GameMonster name={u.name} lead={u.lead} idx={idx} size={40} /> : <EmptySlot size={46} />}
          <span style={{ fontSize: 11, fontWeight: 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.name || "Scegli"}</span>
          {(notes[i] || ordered) && <span className="f-mono" style={{ fontSize: 10.5, color: notes[i]?.color || "var(--violet)", fontWeight: 700 }}>{notes[i]?.text || `Turno ${i + 1}`}</span>}
        </button>
      ))}
    </div>
  );
}
export function EmptySlot({ size = 52 }) {
  return <div style={{ width: size, height: size, borderRadius: 10, border: "1.5px dashed var(--border)", display: "flex", alignItems: "center", justifyContent: "center", color: "var(--text-faint)", fontSize: size * 0.4 }}>+</div>;
}
export function KindBadge({ kind }) {
  return <span className="badge" style={kind === "def" ? { background: "rgba(77,126,194,.18)", color: "#8fb8ff" } : { background: "var(--violet-soft)", color: "var(--violet)" }}>{KIND_LABEL[kind]}</span>;
}
export function Panel({ title, children, style }) {
  return (
    <section style={{ background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 12, padding: 12, ...style }}>
      {title && <div style={{ fontWeight: 800, fontSize: 13.5, color: C.gold, marginBottom: 8 }}>{title}</div>}
      {children}
    </section>
  );
}
export { teamTitle };
