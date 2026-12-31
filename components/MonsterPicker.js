"use client";
import { useEffect, useState } from "react";
import { getMonsterList } from "./MonsterCrest";
import { normalizeMonsterName as normalize } from "../lib/textUtils";

export default function MonsterPicker({ value, onChange, placeholder }) {
  const [allNames, setAllNames] = useState([]);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    let alive = true;
    getMonsterList().then((list) => { if (alive) setAllNames(list.map((m) => m.name)); });
    return () => { alive = false; };
  }, []);

  const q = normalize(value);
  // Le versioni "(ID xxxxx)" (doppioni vecchi o non ottenibili, sistemati dalla
  // sincronizzazione) restano
  // nella lista SOLO per riconoscere ancora le Difese/Counter vecchi che le
  // hanno già salvate nel testo — non hanno senso come suggerimento per una
  // scelta NUOVA, quindi si tolgono qui dai suggerimenti (ma non da isValid,
  // altrimenti un valore vecchio già salvato sembrerebbe "sconosciuto").
  const suggestable = allNames.filter((n) => !/ \(ID \d+\)$/.test(n));
  // Chi INIZIA col testo scritto viene prima di chi lo contiene solo in
  // mezzo — altrimenti con liste lunghe (2000+ mostri) il nome giusto
  // rischia di restare fuori dai primi risultati mostrati.
  const matches = !q
    ? suggestable.slice(0, 8)
    : suggestable
        .filter((n) => normalize(n).includes(q))
        .sort((a, b) => {
          const aStarts = normalize(a).startsWith(q) ? 0 : 1;
          const bStarts = normalize(b).startsWith(q) ? 0 : 1;
          return aStarts - bStarts || a.localeCompare(b);
        })
        .slice(0, 8);
  const isValid = allNames.some((n) => normalize(n) === q);

  return (
    <div style={{ position: "relative" }}>
      <input
        value={value}
        placeholder={placeholder || "Inizia a scrivere il nome..."}
        autoComplete="off"
        autoCorrect="off"
        autoCapitalize="off"
        spellCheck="false"
        name="monster-search-not-a-contact"
        onChange={(e) => { onChange(e.target.value); setOpen(true); }}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
      />
      {open && matches.length > 0 && (
        <div style={{
          position: "absolute", top: "calc(100% + 4px)", left: 0, right: 0, zIndex: 20,
          background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8,
          maxHeight: 190, overflowY: "auto", boxShadow: "0 8px 24px rgba(0,0,0,.4)",
        }}>
          {matches.map((m) => (
            <div key={m} onMouseDown={() => { onChange(m); setOpen(false); }}
              style={{ padding: "7px 10px", cursor: "pointer", fontSize: 13 }}>
              {m}
            </div>
          ))}
        </div>
      )}
      {value?.trim() && !isValid && (
        <p className="f-mono" style={{ color: "var(--red)", fontSize: 10.5, marginTop: 4 }}>
          ⚠ Non è un mostro dell'elenco — selezionane uno dalla lista.
        </p>
      )}
    </div>
  );
}
