"use client";
import { useEffect, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import ConfirmModal from "../ConfirmModal";
import Modal from "../Modal";
import DefForm from "../DefForm";
import CounterForm from "../CounterForm";
import CounterTemplatePicker from "../CounterTemplatePicker";
import MonsterCrest from "../MonsterCrest";
import { CounterTagSwitch } from "../CounterTag";
import { Loading } from "./shared";
import { formatNickname, displayAuthorName, counterAuthorLabel } from "../../lib/textUtils";

// Difese con i loro counter. `onlyPending` = solo quello che aspetta un sì o un no.
export default function DefCounterList({ onlyPending = false }) {
  const [defs, setDefs] = useState([]);
  const [loaded, setLoaded] = useState(false);
  const router = useRouter();
  const searchParams = useSearchParams();
  // La ricerca vive nell'URL (?q=...), non solo in memoria — così tornando
  // indietro o ricaricando la pagina si ritrova la ricerca fatta.
  const [query, setQuery] = useState(searchParams.get("q") || "");
  useEffect(() => { setQuery(searchParams.get("q") || ""); }, [searchParams]);
  function updateQuery(v) {
    setQuery(v);
    const params = new URLSearchParams(searchParams.toString());
    if (v) params.set("q", v); else params.delete("q");
    router.replace(`/admin${params.toString() ? `?${params}` : ""}`, { scroll: false });
  }
  const [managerNicknames, setManagerNicknames] = useState([]);
  const [expanded, setExpanded] = useState(new Set());
  const [editingDef, setEditingDef] = useState(null);
  const [editingCounter, setEditingCounter] = useState(null);
  const [tagBusyId, setTagBusyId] = useState(null); // counter il cui tag è in aggiornamento
  const [addingCounterToDef, setAddingCounterToDef] = useState(null);
  const [counterTemplate, setCounterTemplate] = useState(null);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [confirmRejectDef, setConfirmRejectDef] = useState(null);
  const [confirmRejectCounter, setConfirmRejectCounter] = useState(null);

  useEffect(() => {
    fetch("/api/managers").then((r) => r.json()).then((d) => setManagerNicknames(d.nicknames || [])).catch(() => {});
  }, []);

  function load() {
    fetch("/api/defs").then((r) => r.json()).then((d) => {
      setDefs(d.defs || []);
      setLoaded(true);
      // Apre da sole le Difese che hanno qualcosa da approvare, così si
      // vede subito il contenuto senza dover cliccare per espandere.
      setExpanded(new Set((d.defs || []).filter((def) => def.status === "pending" || def.counters.some((c) => c.status === "pending")).map((def) => def.id)));
    });
  }
  useEffect(load, []);

  function toggle(id) {
    setExpanded((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  async function approveDef(id) {
    await fetch(`/api/defs/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "approved" }) });
    load();
  }
  async function rejectDef(id) {
    await fetch(`/api/defs/${id}`, { method: "DELETE" });
    setConfirmRejectDef(null);
    load();
  }
  async function submitEditDef({ m1, m2, m3, desc }) {
    const res = await fetch(`/api/defs/${editingDef.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ m1, m2, m3, desc }),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    setEditingDef(null);
    load();
    return {};
  }

  async function approveCounter(id) {
    await fetch(`/api/counters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "approved" }) });
    load();
  }
  // Cambio rapido del tag MAIN COUNTER / ALTERNATIVA direttamente dall'elenco.
  async function changeCounterTag(id, tag) {
    setTagBusyId(id);
    await fetch(`/api/counters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tag }) });
    setTagBusyId(null);
    load();
  }
  async function rejectCounter(defId, id) {
    await fetch(`/api/counters/${id}`, { method: "DELETE" });
    setConfirmRejectCounter(null);
    load();
  }
  async function submitEditCounter(payload) {
    const res = await fetch(`/api/counters/${editingCounter.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    setEditingCounter(null);
    load();
    return {};
  }
  async function submitAddCounter(payload) {
    const res = await fetch(`/api/defs/${addingCounterToDef.id}/counters`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    setAddingCounterToDef(null);
    setCounterTemplate(null);
    load();
    return {};
  }

  const totalPending = defs.filter((d) => d.status === "pending").length + defs.reduce((sum, d) => sum + d.counters.filter((c) => c.status === "pending").length, 0);

  const qTokens = (onlyPending ? "" : query).trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Ogni "parola" cercata (anche più di una — 1, 2 o tutti e 3 i mostri di
  // una squadra) deve trovarsi in ALMENO uno dei nomi, non serve scriverli
  // nell'ordine esatto né tutti insieme.
  function teamMatchesQuery(names) {
    return qTokens.every((t) => names.some((m) => m.toLowerCase().includes(t)));
  }
  const filteredDefs = (qTokens.length
    ? defs.filter((d) => teamMatchesQuery(d.monsters) || d.counters.some((c) => teamMatchesQuery(c.offense)))
    : defs
  ).slice().sort((a, b) => {
    const aNeeds = a.status === "pending" || a.counters.some((c) => c.status === "pending");
    const bNeeds = b.status === "pending" || b.counters.some((c) => c.status === "pending");
    if (aNeeds !== bNeeds) return aNeeds ? -1 : 1; // chi ha bisogno di attenzione va prima
    return (a.monsters[0] || "").localeCompare(b.monsters[0] || "");
  });

  if (!loaded) return <Loading />;
  return (
    <div>
      {!onlyPending && (
        <input
          placeholder="Cerca per mostro (difesa o counter)..."
          value={query}
          onChange={(e) => updateQuery(e.target.value)}
          style={{ marginBottom: 14 }}
        />
      )}
      {onlyPending && totalPending === 0 && <p style={{ color: "var(--text-faint)", fontSize: 13 }}>✓ Niente da approvare.</p>}

      {filteredDefs.map((d) => {
        const pendingCounterCount = d.counters.filter((c) => c.status === "pending").length;
        const needsAttention = d.status === "pending" || pendingCounterCount > 0;
        if (!needsAttention && (onlyPending || d.counters.length === 0)) return null;
        const counters = onlyPending ? d.counters.filter((c) => c.status === "pending") : d.counters;
        return (
          <div key={d.id} style={{ borderBottom: "1px solid var(--border-soft)" }}>
            <div style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "10px 12px", background: needsAttention ? "var(--ember-soft)" : "var(--bg-soft)" }}>
              <button onClick={() => toggle(d.id)} style={{ background: "none", border: "none", color: "var(--text-faint)" }}>
                {expanded.has(d.id) ? "▼" : "▶"}
              </button>
              {d.monsters.map((m, i) => <MonsterCrest key={i} name={m} size={30} />)}
              <span style={{ flex: "1 1 160px", fontSize: 13.5 }}>{d.monsters.join(" / ")}</span>
              {d.status === "pending" && <span title="In attesa di approvazione" style={{ color: "var(--ember)", fontWeight: 700 }}>❗</span>}
              {d.status === "pending" ? (
                <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                  <button className="btn btn-ghost" onClick={() => setEditingDef(d)}>✎</button>
                  <button className="btn btn-ghost" onClick={() => setAddingCounterToDef(d)}>+ Counter</button>
                  <button className="btn btn-ghost" onClick={() => { setAddingCounterToDef(d); setShowTemplatePicker(true); }}>📋 Da esistente</button>
                  <button className="btn btn-green" onClick={() => approveDef(d.id)}>✓ Approva</button>
                  <button className="btn btn-danger" onClick={() => setConfirmRejectDef(d)}>✕ Rifiuta</button>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                  <button className="btn btn-ghost" onClick={() => setEditingDef(d)}>✎</button>
                  <button className="btn btn-ghost" onClick={() => setAddingCounterToDef(d)}>+ Counter</button>
                  <button className="btn btn-ghost" onClick={() => { setAddingCounterToDef(d); setShowTemplatePicker(true); }}>📋 Da esistente</button>
                  {pendingCounterCount > 0 && <span className="badge badge-pending">{pendingCounterCount} counter in attesa</span>}
                </div>
              )}
            </div>

            {expanded.has(d.id) && counters.map((c) => (
              <div
                key={c.id}
                style={{
                  display: "flex", alignItems: "center", flexWrap: "wrap", gap: 8, padding: "8px 12px 8px clamp(14px, 4vw, 40px)",
                  background: c.status === "pending" ? "rgba(255,106,53,.06)" : "transparent",
                }}
              >
                {(c.lead ? [c.lead, ...c.offense.filter((m) => m !== c.lead)] : c.offense).map((m, i) => <MonsterCrest key={i} name={m} size={28} lead={m === c.lead} />)}
                {c.units?.[3] && <MonsterCrest name={c.units[3].name} size={28} />}
                <span style={{ flex: "1 1 150px", fontSize: 12.5 }}>{c.offense.join(" · ")}{c.units?.[3] && ` / ${c.units[3].name}`}</span>
                {!c.units?.some((u) => u.runes || u.artifactLeft?.length || u.artifactRight?.length) && (
                  <span className="badge" style={{ color: "var(--gold)", border: "1px solid var(--gold)" }}>⚠️ Rune mancanti</span>
                )}
                <CounterTagSwitch tag={c.tag} onChange={(t) => changeCounterTag(c.id, t)} busy={tagBusyId === c.id} />
                <span className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)" }}>{formatNickname(counterAuthorLabel(c), managerNicknames.includes(c.authorNickname))}</span>
                {c.status === "approved" && c.approvedByNickname && c.approvedByNickname !== c.authorNickname && (
                  <span className="f-mono" style={{ fontSize: 10, color: "var(--green)" }}>
                    · Appr. da {formatNickname(displayAuthorName(c.approvedByNickname), managerNicknames.includes(c.approvedByNickname))}
                  </span>
                )}
                {c.status === "pending" && <span title="In attesa di approvazione" style={{ color: "var(--ember)", fontWeight: 700 }}>❗</span>}
                {c.status === "pending" ? (
                  <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                    <button className="btn btn-ghost" onClick={() => setEditingCounter({ ...c, __defMonsters: d.monsters })}>✎</button>
                    <button className="btn btn-green" onClick={() => approveCounter(c.id)}>✓</button>
                    <button className="btn btn-danger" onClick={() => setConfirmRejectCounter(c)}>✕</button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 6, alignItems: "center", flexWrap: "wrap" }}>
                    <button className="btn btn-ghost" onClick={() => setEditingCounter({ ...c, __defMonsters: d.monsters })}>✎</button>
                    <button className="btn btn-danger" onClick={() => setConfirmRejectCounter(c)}>🗑</button>
                    <span className="badge badge-approved">approvato</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      })}

      {editingDef && (
        <Modal title={`Modifica difesa — ${editingDef.monsters.join(" / ")}`} onClose={() => setEditingDef(null)}>
          <DefForm initial={editingDef} onSubmit={submitEditDef} onCancel={() => setEditingDef(null)} />
        </Modal>
      )}
      {editingCounter && (
        <Modal title="Modifica counter" onClose={() => setEditingCounter(null)} wide>
          <CounterForm defMonsters={editingCounter.__defMonsters || editingCounter.offense} initial={editingCounter} isEdit onSubmit={submitEditCounter} onCancel={() => setEditingCounter(null)} />
        </Modal>
      )}
      {addingCounterToDef && !showTemplatePicker && (
        <Modal title={`Aggiungi counter — ${addingCounterToDef.monsters.join(" / ")}`} onClose={() => { setAddingCounterToDef(null); setCounterTemplate(null); }} wide>
          <CounterForm
            defMonsters={addingCounterToDef.monsters}
            initial={counterTemplate}
            onSubmit={submitAddCounter}
            onCancel={() => { setAddingCounterToDef(null); setCounterTemplate(null); }}
          />
        </Modal>
      )}
      {showTemplatePicker && (
        <Modal title="Parti da un counter esistente" onClose={() => { setShowTemplatePicker(false); setAddingCounterToDef(null); }} wide>
          <CounterTemplatePicker
            onClose={() => { setShowTemplatePicker(false); setAddingCounterToDef(null); }}
            onSelect={(sourceCounter) => {
              // Stessa logica della home: copia tutto tranne Focus (riguardava
              // i bersagli dell'altra Difesa) e gli allegati.
              setCounterTemplate({
                units: sourceCounter.units.map((u) => ({ ...u })),
                turnOrder: [...sourceCounter.turnOrder],
                focus: [],
                strategy: sourceCounter.strategy,
                warning: sourceCounter.warning || "",
                video: sourceCounter.video || "",
                images: [],
              });
              setShowTemplatePicker(false);
            }}
          />
        </Modal>
      )}
      {confirmRejectDef && (
        <ConfirmModal
          message={`Rifiutare (eliminare) la difesa ${confirmRejectDef.monsters.join(" / ")} e i suoi counter? Non si può annullare.`}
          confirmLabel="Rifiuta"
          onConfirm={() => rejectDef(confirmRejectDef.id)}
          onCancel={() => setConfirmRejectDef(null)}
        />
      )}
      {confirmRejectCounter && (
        <ConfirmModal
          message={
            confirmRejectCounter.status === "pending"
              ? `Rifiutare (eliminare) il counter ${confirmRejectCounter.offense.join(" / ")}? Non si può annullare.`
              : `Eliminare il counter già approvato ${confirmRejectCounter.offense.join(" / ")}? Non si può annullare.`
          }
          confirmLabel={confirmRejectCounter.status === "pending" ? "Rifiuta" : "Elimina"}
          onConfirm={() => rejectCounter(confirmRejectCounter.defId, confirmRejectCounter.id)}
          onCancel={() => setConfirmRejectCounter(null)}
        />
      )}
    </div>
  );
}
