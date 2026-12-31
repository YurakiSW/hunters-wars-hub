"use client";
import { useEffect, useState } from "react";
import ConfirmModal from "../ConfirmModal";
import { displayAuthorName, counterAuthorLabel } from "../../lib/textUtils";

export default function AllContentSection() {
  const [defs, setDefs] = useState([]);
  const [selectedDefs, setSelectedDefs] = useState(new Set());
  const [selectedCounters, setSelectedCounters] = useState(new Set());
  const [expanded, setExpanded] = useState(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => { fetch("/api/defs").then((r) => r.json()).then((d) => setDefs(d.defs || [])); }, []);

  function toggleSet(setter, key) {
    setter((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }

  const total = selectedDefs.size + selectedCounters.size;
  const allSelected = defs.length > 0 && defs.every((d) => selectedDefs.has(d.id));

  function toggleSelectAll() {
    setSelectedDefs(allSelected ? new Set() : new Set(defs.map((d) => d.id)));
    setSelectedCounters(new Set());
  }

  async function bulkDelete() {
    const counters = [...selectedCounters].map((key) => { const [defId, counterId] = key.split("::"); return { defId, counterId }; });
    await fetch("/api/admin/bulk-delete", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defIds: [...selectedDefs], counters }),
    });
    setSelectedDefs(new Set()); setSelectedCounters(new Set()); setConfirmOpen(false);
    fetch("/api/defs").then((r) => r.json()).then((d) => setDefs(d.defs || []));
  }

  async function bulkApprove() {
    const counterIds = [...selectedCounters].map((key) => key.split("::")[1]);
    await Promise.all(counterIds.map((id) =>
      fetch(`/api/counters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "approved" }) })
    ));
    setSelectedCounters(new Set());
    fetch("/api/defs").then((r) => r.json()).then((d) => setDefs(d.defs || []));
  }

  function missingBuild(c) {
    return !c.units?.some((u) => u.runes || u.artifactLeft?.length || u.artifactRight?.length);
  }

  // Quanti dei counter selezionati sono lavoro umano (scritti a mano, oppure
  // arrivati dal log ma poi corretti da qualcuno): quelli, a differenza dei
  // counter da Siege Log, non si rigenerano reimportando.
  const manualSelectedCount = defs.reduce((sum, d) => {
    const defSelected = selectedDefs.has(d.id);
    return sum + (d.counters || []).filter((c) => {
      const selected = defSelected || selectedCounters.has(`${d.id}::${c.id}`);
      const isHuman = c.authorNickname !== "Siege Log" || c.manuallyEdited;
      return selected && isHuman;
    }).length;
  }, 0);

  const pendingCounterKeys = defs.flatMap((d) => (d.counters || []).filter((c) => c.status === "pending").map((c) => `${d.id}::${c.id}`));
  const allPendingCountersSelected = pendingCounterKeys.length > 0 && pendingCounterKeys.every((k) => selectedCounters.has(k));

  function toggleSelectAllPendingCounters() {
    if (allPendingCountersSelected) {
      setSelectedCounters(new Set());
      return;
    }
    setSelectedCounters(new Set(pendingCounterKeys));
    // Espande automaticamente le Difese coinvolte, altrimenti la selezione
    // non si vede da nessuna parte finché non apri tu ogni singola card.
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const d of defs) {
        if ((d.counters || []).some((c) => c.status === "pending")) next.add(d.id);
      }
      return next;
    });
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div className="section-label">Difese e Counter ({defs.length} difese)</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-ghost" onClick={toggleSelectAll} disabled={defs.length === 0}>
            {allSelected ? "Deseleziona tutto" : "Seleziona tutte le Difese"}
          </button>
          <button className="btn btn-ghost" onClick={toggleSelectAllPendingCounters} disabled={pendingCounterKeys.length === 0}>
            {allPendingCountersSelected ? "Deseleziona counter in attesa" : `Seleziona tutti i counter in attesa (${pendingCounterKeys.length})`}
          </button>
          <button className="btn btn-green" disabled={selectedCounters.size === 0} onClick={bulkApprove}>✓ Approva selezionati ({selectedCounters.size})</button>
          <button className="btn btn-danger" disabled={total === 0} onClick={() => setConfirmOpen(true)}>🗑 Elimina selezionati ({total})</button>
        </div>
      </div>
      {defs.map((d) => (
        <div key={d.id} style={{ borderBottom: "1px solid var(--border-soft)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "var(--bg-soft)" }}>
            <input type="checkbox" checked={selectedDefs.has(d.id)} onChange={() => toggleSet(setSelectedDefs, d.id)} />
            <button onClick={() => toggleSet(setExpanded, d.id)} style={{ background: "none", border: "none", color: "var(--text-faint)" }}>
              {expanded.has(d.id) ? "▼" : "▶"}
            </button>
            <span style={{ flex: 1 }}>{d.monsters.join(" / ")}</span>
            <span className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>{d.counters.length} counter</span>
          </div>
          {expanded.has(d.id) && d.counters.map((c) => {
            const key = `${d.id}::${c.id}`;
            return (
              <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 12px 7px 40px", flexWrap: "wrap" }}>
                <input type="checkbox" checked={selectedCounters.has(key)} disabled={selectedDefs.has(d.id)} onChange={() => toggleSet(setSelectedCounters, key)} />
                <span style={{ flex: 1, minWidth: 180, fontSize: 12.5 }}>{c.offense.join(" · ")}{c.units?.[3] && ` / ${c.units[3].name}`}</span>
                {/* Chi l'ha proposto e chi l'ha approvato: senza questi non si
                    capisce cosa si sta per eliminare in blocco (roba dal log,
                    rigenerabile, oppure lavoro scritto a mano da qualcuno). */}
                <span className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)", whiteSpace: "nowrap" }}>
                  {counterAuthorLabel(c)}
                </span>
                {c.approvedByNickname && c.approvedByNickname !== c.authorNickname && (
                  <span className="f-mono" style={{ fontSize: 10.5, color: "var(--green)", whiteSpace: "nowrap" }}>
                    · Appr. da {displayAuthorName(c.approvedByNickname)}
                  </span>
                )}
                {missingBuild(c) && <span className="badge" style={{ background: "var(--gold-soft, transparent)", color: "var(--gold)", border: "1px solid var(--gold)" }}>⚠️ Rune mancanti</span>}
                <span className={`badge ${c.status === "approved" ? "badge-approved" : "badge-pending"}`}>{c.status === "approved" ? "approvato" : "in attesa"}</span>
              </div>
            );
          })}
        </div>
      ))}
      {confirmOpen && (
        <ConfirmModal
          message={
            `Eliminare ${selectedDefs.size} difese e ${selectedCounters.size} counter singoli? Non si può annullare.` +
            (manualSelectedCount > 0
              ? `\n\n⚠️ ${manualSelectedCount} dei counter selezionati sono scritti o corretti a mano: NON si rigenerano dal log.`
              : "")
          }
          onConfirm={bulkDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}
