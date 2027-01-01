"use client";
// Di base un team nuovo parte vuoto; da qui, se si vuole, si parte da uno già pronto: i deck
// pubblici per l'attacco, le difese consigliate per la difesa (Flora, 1/1/2027).
import { useEffect, useState } from "react";
import Modal from "../Modal";
import { callApi } from "../admin/shared";
import { fromDeck } from "../../lib/teamModel";
import { TeamTile } from "./TeamBits";

export default function StartFrom({ kind, idx, onPick, onClose }) {
  const [decks, setDecks] = useState(null);
  const [q, setQ] = useState("");
  const def = kind === "def";
  useEffect(() => { callApi(def ? "/api/def-teams" : "/api/decks").then((r) => setDecks((def ? r.data.teams : r.data.decks) || [])); }, [def]);
  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const list = (decks || []).filter((d) => words.every((w) => d.units.slice(0, 3).some((u) => u.name.toLowerCase().includes(w))));
  return (
    <Modal title={def ? "Parti da una difesa consigliata" : "Parti da un deck pubblico"} onClose={onClose}>
      {decks?.length > 0 && <div style={{ position: "sticky", top: -24, zIndex: 2, background: "var(--surface)", padding: "4px 0 10px" }}><input placeholder="Cerca per mostro..." value={q} onChange={(e) => setQ(e.target.value)} style={{ fontSize: 16 }} /></div>}
      <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
        {!decks && <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Caricamento...</p>}
        {list.map((d) => (
          <TeamTile key={d.id} units={fromDeck(d, kind).units} idx={idx} onOpen={() => onPick(fromDeck(d, kind))}>
            {d.buildLabel && <span className="badge" style={{ background: "var(--violet-soft)", color: "var(--violet)" }}>{d.buildLabel}</span>}
            {d.authorNickname && <span style={{ fontSize: 11, color: "var(--text-faint)" }}>di {d.authorNickname}</span>}
          </TeamTile>
        ))}
        {decks && !list.length && <p style={{ color: "var(--text-faint)", fontSize: 13 }}>{decks.length ? "Nessuno con questi mostri." : def ? "Non ci sono ancora difese consigliate." : "Non ci sono ancora deck pubblici."}</p>}
      </div>
    </Modal>
  );
}
