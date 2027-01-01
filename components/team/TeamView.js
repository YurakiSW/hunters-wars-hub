"use client";
// Il team di un altro, aperto dal link (o in revisione): mostri, set e statistiche,
// mai le singole rune. Si copia e si ottimizza con le proprie.
import { GameMonster } from "../deck/GameBits";
import { MonsterGuide } from "../deck/DeckGuide";
import { toDeck, orderOf } from "../../lib/teamModel";

export default function TeamView({ team, idx }) {
  const deck = { ...toDeck(team), fromTeam: team.id || "x" };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {(orderOf(team) || [0, 1, 2]).map((j) => team.units[j]).map((u, i) => (
          <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 8 }}>
            {i > 0 && team.turns && <span style={{ color: "var(--text-faint)" }}>›</span>}
            <GameMonster name={u.name} lead={u.lead} idx={idx} size={40} />
          </span>
        ))}
        {team.turns && <span style={{ fontSize: 11.5, color: "var(--text-faint)" }}>nell'ordine dei turni</span>}
      </div>
      {deck.units.map((_, i) => <MonsterGuide key={i} deck={deck} i={i} idx={idx} />)}
      {deck.strategy && <p style={{ fontSize: 13, lineHeight: 1.5, color: "var(--text-muted)", whiteSpace: "pre-line", margin: 0 }}>{deck.strategy}</p>}
    </div>
  );
}
