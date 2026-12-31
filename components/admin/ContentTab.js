"use client";
// Tutte le difese e i counter del sito: si cercano, si correggono, si eliminano.
// I doppioni compaiono in cima solo quando ce ne sono.
import { useState } from "react";
import DefCounterList from "./DefCounterList";
import DuplicatesSection from "./DuplicatesSection";
import AllContentSection from "./AllContentSection";

export default function ContentTab({ isAdmin }) {
  const [bulk, setBulk] = useState(false);
  const [rev, setRev] = useState(0); // cambia quando si uniscono i doppioni: ricarica l'elenco
  return (
    <div>
      <DuplicatesSection isAdmin={isAdmin} onChange={() => setRev((r) => r + 1)} />
      <div style={{ display: "flex", justifyContent: "flex-end", marginBottom: 10 }}>
        <button className="btn btn-ghost" style={{ padding: "5px 12px", fontSize: 12 }} onClick={() => setBulk((v) => !v)}>{bulk ? "← Torna all'elenco" : "☑ Seleziona più di uno"}</button>
      </div>
      {bulk ? <AllContentSection key={rev} /> : <DefCounterList key={rev} />}
    </div>
  );
}
