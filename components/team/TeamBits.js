"use client";
// Pezzi comuni di "I miei team": riquadro del team, stato, testo per la chat.
import { GameMonster, SetChip, C } from "../deck/GameBits";
import { STAT_KEYS, STAT_LABEL, STAT_PCT } from "../../lib/presetReq";
import { teamTitle, toDeck, thenText, KIND_LABEL } from "../../lib/teamModel";
import { formatTeamForChat } from "../../lib/textUtils";

export const fmt = (k, v) => (v == null ? "—" : `${Math.round(v).toLocaleString("it-IT")}${STAT_PCT[k] ? "%" : ""}`);
export const minsText = (u) => STAT_KEYS.filter((k) => u.mins?.[k]).map((k) => `${STAT_LABEL[k]} ${fmt(k, u.mins[k])}`).join(" · ");
export const teamLink = (id) => `${window.location.origin}/miei-team/${id}`;

// Testo pronto per WhatsApp, con il link in fondo.
export function chatText(team) {
  const deck = toDeck(team);
  deck.units.forEach((u, i) => { const m = minsText(team.units[i]); const t = thenText(team.units[i]); if (m || t) u.notes = [[m && `Minimi: ${m}.`, t].filter(Boolean).join(" ")]; });
  return `${team.kind === "def" ? "🛡 *Difesa*\n" : ""}${formatTeamForChat(deck)}${deck.strategy ? `\n\n${deck.strategy}` : ""}\n\n${teamLink(team.id)}`;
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

// Stesso riquadro della galleria di ATK Deck. setsOpt null = solo i mostri, senza set.
export function TeamTile({ units, idx, onOpen, children }) {
  return (
    <div onClick={onOpen} role="button" tabIndex={0} onKeyDown={(e) => { if (e.key === "Enter") onOpen(); }} className="deck-tile" style={{ cursor: "pointer" }}>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, padding: "12px 6px 6px" }}>
        {units.map((u, i) => (
          <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, width: 78 }}>
            {u.name ? <GameMonster name={u.name} lead={u.lead} idx={idx} size={56} showName /> : <EmptySlot size={62} />}
            {u.name && u.setsOpt !== null && <SetChip sets={u.setsOpt} size={14} label={false} />}
          </div>
        ))}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px 9px", flexWrap: "wrap", borderTop: "1px solid rgba(211,169,79,.18)", marginTop: 4 }}>{children}</div>
    </div>
  );
}
// Turno di un mostro: un tocco su 1, 2 o 3. Ritoccando quello acceso l'ordine si spegne.
export function TurnPicks({ turns, i, name, onTurn }) {
  return (
    <div style={{ display: "flex", gap: 4 }}>
      {[1, 2, 3].map((n) => {
        const on = turns?.[i] === n;
        return (
          <button key={n} onClick={() => onTurn(i, n)} aria-pressed={on} aria-label={`${name}: turno ${n}`} title={on ? "Ritocca per non contare l'ordine dei turni" : `Gioca per ${n}°`}
            style={{ width: 28, height: 26, borderRadius: 7, padding: 0, fontSize: 13, fontWeight: 800, border: `1px solid ${on ? "var(--violet)" : "var(--border)"}`, background: on ? "var(--violet)" : "transparent", color: on ? "#fff" : "var(--text-faint)" }}>{n}</button>
        );
      })}
    </div>
  );
}
// Telefono: i 3 mostri in fila, si tocca quello da vedere (Flora, 1/1/2027).
// ord: in che ordine metterli (i turni), se no quello del team.
export function UnitStrip({ units, sel, onSel, idx, turns, onTurn, notes = [], ord = null }) {
  return (
    <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 6 }}>
      {(ord || units.map((_, i) => i)).map((i) => [units[i], i]).map(([u, i]) => (
        <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 0, paddingBottom: 7, borderRadius: 11, border: `1.5px solid ${sel === i ? "var(--violet)" : "var(--border)"}`, background: sel === i ? "var(--violet-soft)" : "var(--surface)" }}>
          <button onClick={() => onSel(i)} aria-pressed={sel === i} aria-label={u.name || `Mostro ${i + 1}`}
            style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, width: "100%", minWidth: 0, padding: "9px 4px 5px", border: "none", background: "none", color: "var(--text)" }}>
            {u.name ? <GameMonster name={u.name} lead={u.lead} idx={idx} size={40} /> : <EmptySlot size={46} />}
            <span style={{ fontSize: 11, fontWeight: 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.name || "Scegli"}</span>
            {notes[i] && <span className="f-mono" style={{ fontSize: 14, lineHeight: 1.1, color: notes[i].color, fontWeight: 700 }}>{notes[i].text}</span>}
            {notes[i]?.sub && <span style={{ fontSize: 10, lineHeight: 1.3, color: "var(--text-faint)", whiteSpace: "pre" }}>{notes[i].sub}</span>}
          </button>
          {onTurn && <TurnPicks turns={turns} i={i} name={u.name || `Mostro ${i + 1}`} onTurn={onTurn} />}
        </div>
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
