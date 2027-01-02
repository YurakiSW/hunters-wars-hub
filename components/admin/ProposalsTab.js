"use client";
import { useEffect, useRef, useState } from "react";
import ConfirmModal from "../ConfirmModal";
import Modal from "../Modal";
import CounterForm from "../CounterForm";
import MonsterCrest from "../MonsterCrest";
import { CounterTagPicker } from "../CounterTag";
import { Spinner, Loading, Result, callApi } from "./shared";

const NEW_TAG = "alternative"; // un counter nuovo parte sempre da ALTERNATIVA (Flora, 2/1/2027)
const keyOf = (p) => `${p.defK}::${p.counterK}`;

// Da decidere: si mostrano solo i gruppi che hanno qualcosa dentro.
const TODO = [
  ["pending", "Nuovi"],
  ["update_available", "Da aggiornare"],
  ["underperforming", "⚠️ Scesi sotto il 90%"],
];
// Già decise: stanno in fondo, come storico.
const HISTORY = [["approved", "Approvate"], ["rejected", "Rifiutate"]];

export default function ProposalsTab({ isAdmin }) {
  const [subTab, setSubTab] = useState("pending");
  const [proposals, setProposals] = useState([]);
  const [loading, setLoading] = useState(true);
  const canApprove = subTab !== "approved" && subTab !== "underperforming";
  const [error, setError] = useState("");
  const [busyKey, setBusyKey] = useState(null);
  const [tagByKey, setTagByKey] = useState({}); // scelta MAIN COUNTER / ALTERNATIVA per proposta, prima di approvarla
  const [editingProposal, setEditingProposal] = useState(null);
  const [selectedProposals, setSelectedProposals] = useState(new Set());
  const [bulkApproving, setBulkApproving] = useState(false);
  // Azione distruttiva in blocco in attesa di conferma ("reject" | "unpublish"
  // | "delete_proposal"): niente parte senza che l'utente veda quanti e quali
  // counter sta per toccare.
  const [confirmBulk, setConfirmBulk] = useState(null);

  // Contatore di richiesta: se cambi tab mentre una richiesta è ancora in
  // volo, la risposta vecchia deve essere SCARTATA. Senza questo, la
  // risposta più lenta (di solito "Approvate", che ha molti più elementi)
  // arrivava dopo e sovrascriveva la lista di un'altra tab — si finiva a
  // vedere i counter approvati sotto l'etichetta "Da rivedere", col rischio
  // concreto di premere "Rifiuta e rimuovi selezionati" su counter sani.
  const loadReqId = useRef(0);

  async function load() {
    const reqId = ++loadReqId.current;
    setLoading(true);
    const res = await fetch(`/api/admin/siege-stats/proposals?status=${subTab}`);
    const data = await res.json();
    if (reqId !== loadReqId.current) return; // risposta superata, ignorala
    setProposals(data.proposals || []);
    setLoading(false);
  }

  // Numeretti sui tab: leggeri (solo conteggio, niente build decodificate)
  // — richiesta a parte dalla lista piena, così sapere "c'è roba da
  // controllare" non aspetta il caricamento pesante di "Approvate".
  const [counts, setCounts] = useState(null);
  async function loadCounts() {
    const res = await fetch("/api/admin/siege-stats/proposals?counts=1");
    const data = await res.json();
    if (data.ok) setCounts(data.counts);
  }
  useEffect(() => { loadCounts(); }, []);
  // Finito un gruppo si passa da soli al prossimo che ha qualcosa da decidere.
  const isHistory = HISTORY.some(([id]) => id === subTab);
  const firstTodo = TODO.find(([id]) => counts?.[id] > 0)?.[0];
  useEffect(() => {
    if (!isHistory && firstTodo && !(counts[subTab] > 0)) setSubTab(firstTodo);
  }, [counts]);

  useEffect(() => { load(); setSelectedProposals(new Set()); }, [subTab]);

  function toggleProposal(key) {
    setSelectedProposals((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function toggleSelectAllProposals() {
    setSelectedProposals((prev) => {
      const allKeys = proposals.map(keyOf);
      return prev.size === allKeys.length ? new Set() : new Set(allKeys);
    });
  }

  // Generico: funziona per qualunque azione sulle proposal selezionate
  // (approve/dismiss/unpublish/reject/delete_proposal) — un solo posto per
  // tutti i pulsanti "in blocco" del tab.
  // Etichette leggibili dei counter selezionati, per la conferma: senza
  // queste si conferma "12 counter" alla cieca.
  const selectedProposalLabels = proposals
    .filter((p) => selectedProposals.has(keyOf(p)))
    .map((p) => `• ${p.offenseNames?.join(" / ")} contro ${p.defenseNames?.join(" / ")}`);

  async function bulkAct(action) {
    setBulkApproving(true);
    const results = await Promise.all([...selectedProposals].map((key) => {
      const [defK, counterK] = key.split("::");
      return callApi("/api/admin/siege-stats/proposals", "POST", { defK, counterK, action, ...(action === "approve" && tagByKey[key] ? { tag: tagByKey[key] } : {}) });
    }));
    setBulkApproving(false);
    setSelectedProposals(new Set());
    const failed = results.filter((r) => !r.ok);
    setError(failed.length ? `Non riusciti: ${failed.length} su ${results.length}. ${failed[0].error}` : "");
    load();
    loadCounts();
  }

  async function act(p, action) {
    const key = keyOf(p);
    setBusyKey(key);
    const r = await callApi("/api/admin/siege-stats/proposals", "POST", {
      defK: p.defK, counterK: p.counterK, action,
      ...(action === "approve" ? { tag: tagByKey[key] ?? p.counterTag ?? NEW_TAG } : {}),
    });
    setBusyKey(null);
    setError(r.error || "");
    load();
    loadCounts();
  }

  async function approveWithOverride(payload) {
    const r = await callApi("/api/admin/siege-stats/proposals", "POST", { defK: editingProposal.defK, counterK: editingProposal.counterK, action: "approve", override: payload });
    if (!r.ok) return { error: r.error };
    setEditingProposal(null);
    load();
    loadCounts();
    return {};
  }

  return (
    <div>
      {isHistory ? (
        <div style={{ display: "flex", alignItems: "center", gap: 12, marginBottom: 14, flexWrap: "wrap" }}>
          <button className="btn btn-ghost" style={{ padding: "5px 12px", fontSize: 12 }} onClick={() => setSubTab(firstTodo || "pending")}>← Da approvare</button>
          <strong style={{ fontSize: 14 }}>{HISTORY.find(([id]) => id === subTab)[1]} ({counts?.[subTab] ?? 0})</strong>
        </div>
      ) : firstTodo && (
        <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
          {TODO.filter(([id]) => counts[id] > 0).map(([id, label]) => (
            <button key={id} className={`btn ${subTab === id ? "btn-primary" : "btn-ghost"}`} style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setSubTab(id)}>{label} ({counts[id]})</button>
          ))}
        </div>
      )}
      <Result result={{ ok: false, text: error }} style={{ marginTop: 0, marginBottom: 10 }} />

      {subTab !== "approved" && proposals.length > 0 && (
        <div style={{ marginBottom: 14, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          <button className="btn btn-ghost" onClick={toggleSelectAllProposals}>
            {selectedProposals.size === proposals.length ? "Deseleziona tutto" : "Seleziona tutto"}
          </button>
          {/* I tasti in blocco compaiono solo dopo aver selezionato qualcosa. */}
          {selectedProposals.size > 0 && <>
          {canApprove && (
            <button className="btn btn-green" disabled={bulkApproving} onClick={() => bulkAct("approve")}>
              {bulkApproving && <Spinner />}✓ Approva selezionati ({selectedProposals.size})
            </button>
          )}
          {(subTab === "pending" || subTab === "update_available") && (
            <button
              className="btn btn-danger"
              disabled={bulkApproving}
              onClick={() => setConfirmBulk("reject")}
            >
              ✕ Rifiuta selezionati ({selectedProposals.size})
            </button>
          )}
          {subTab === "underperforming" && (
            <>
              <button className="btn btn-ghost" disabled={bulkApproving} onClick={() => bulkAct("dismiss")}>
                {bulkApproving && <Spinner />}Ignora selezionati ({selectedProposals.size})
              </button>
              <button className="btn btn-danger" disabled={bulkApproving} onClick={() => setConfirmBulk("unpublish")}>
                🗑 Rifiuta e rimuovi selezionati ({selectedProposals.size})
              </button>
            </>
          )}
          {/* Nella scheda "Rifiutate" i Revisori possono riapprovare, ma NON
              eliminare: cancellare fa perdere la memoria del rifiuto e la
              coppia tornerebbe a essere riproposta. Il server rifiuta
              comunque la richiesta di chi non è Admin (14/08/2026, Flora). */}
          {subTab === "rejected" && isAdmin && (
            <button className="btn btn-danger" disabled={bulkApproving} onClick={() => setConfirmBulk("delete_proposal")}>
              🗑 Elimina definitivamente selezionati ({selectedProposals.size})
            </button>
          )}
          </>}
        </div>
      )}
      {confirmBulk && (
        <ConfirmModal
          message={
            (confirmBulk === "reject"
              ? `Rifiutare ${selectedProposals.size} counter selezionati?`
              : confirmBulk === "unpublish"
              ? `Rifiutare e RIMUOVERE DAL SITO ${selectedProposals.size} counter selezionati?`
              : `Eliminare definitivamente ${selectedProposals.size} proposte selezionate?`) +
            "\n\n" + selectedProposalLabels.slice(0, 8).join("\n") +
            (selectedProposalLabels.length > 8 ? `\n…e altri ${selectedProposalLabels.length - 8}` : "")
          }
          confirmLabel={confirmBulk === "reject" ? "Rifiuta" : confirmBulk === "unpublish" ? "Rimuovi" : "Elimina"}
          onConfirm={() => { const a = confirmBulk; setConfirmBulk(null); bulkAct(a); }}
          onCancel={() => setConfirmBulk(null)}
        />
      )}

      {loading ? (
        <Loading />
      ) : proposals.length === 0 ? (
        <p style={{ color: "var(--text-faint)", fontSize: 13 }}>{isHistory ? "Niente qui." : "✓ Niente da approvare."}</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {proposals.map((p) => (
            <div key={keyOf(p)} className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {subTab !== "approved" && (
                    <input
                      type="checkbox"
                      checked={selectedProposals.has(keyOf(p))}
                      onChange={() => toggleProposal(keyOf(p))}
                      style={{ marginRight: 4 }}
                    />
                  )}
                  {p.offenseNames?.map((m, i) => <MonsterCrest key={`o${i}`} name={m} size={30} lead={i === 0} />)}
                  <strong>{p.offenseNames?.join(" / ")}</strong>
                  <span style={{ color: "var(--text-faint)" }}>contro</span>
                  {p.defenseNames?.map((m, i) => <MonsterCrest key={`d${i}`} name={m} size={30} />)}
                  <strong>{p.defenseNames?.join(" / ")}</strong>
                </div>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  {Math.round((p.currentWinRate || 0) * 100)}% vittorie attuali
                  {/* Conteggio esplicito: "67%" non dice se sono 2 su 3 o 40
                      su 60 (14/08/2026, Flora). */}
                  {p.total > 0 && (
                    <span style={{ color: "var(--text-faint)" }}>
                      {" "}— {p.wins} {p.wins === 1 ? "vittoria" : "vittorie"}
                      {p.total - p.wins > 0 && `, ${p.total - p.wins} ${p.total - p.wins === 1 ? "sconfitta" : "sconfitte"}`}
                    </span>
                  )}
                  {p.status === "update_available" && (
                    <span style={{ color: "var(--gold)" }}> (approvato a {Math.round((p.approvedWinRate || 0) * 100)}%)</span>
                  )}
                  {p.status === "underperforming" && (
                    <span style={{ color: "var(--red)" }}> (era stato approvato a {Math.round((p.approvedWinRate || 0) * 100)}%, ora sotto il 90%)</span>
                  )}
                  {/* Chi ha perso: le sconfitte non lasciano un replay da cui
                      ricavare la build (si cattura solo il vincitore), quindi
                      senza il nome non si saprebbe nemmeno chi ci ha provato.
                      Serve a capire se il counter è debole o se qualcuno l'ha
                      giocato con la build sbagliata (14/08/2026, Flora). */}
                  {p.losers && Object.keys(p.losers).length > 0 && (
                    <div style={{ fontSize: 12, color: "var(--text-faint)", marginTop: 3 }}>
                      ha perso: {Object.entries(p.losers)
                        .sort((a, b) => b[1] - a[1])
                        .map(([nome, quante]) => (quante > 1 ? `${nome} ×${quante}` : nome))
                        .join(", ")}
                    </div>
                  )}
                </div>
              </div>
              {p.bestVariant && (
                <div style={{ marginTop: 8 }}>
                  <p style={{ fontSize: 11.5, color: "var(--text-faint)" }}>
                    Variante migliore: {p.bestVariant.wins}/{p.bestVariant.total} vittorie con questa build.
                    {p.bestVariant.ownerNick && (
                      <>
                        {" · giocata da "}
                        <span className="f-mono" style={{ color: "var(--text-muted)" }}>{p.bestVariant.ownerNick}</span>
                      </>
                    )}
                  </p>
                  {p.variantSummary?.length > 1 && (
                    <div style={{ marginTop: 6, marginBottom: 4 }}>
                      <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 4 }}>
                        CONFRONTO BUILD ({p.variantSummary.length} viste dai replay aperti)
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {p.variantSummary.map((v) => (
                          <span
                            key={v.buildHash}
                            title={v.isBest ? "Build scelta come migliore" : "Altra build vista per questo matchup"}
                            style={{
                              fontSize: 11.5, padding: "3px 8px", borderRadius: 6,
                              background: v.isBest ? "var(--gold)" : "var(--bg-soft)",
                              color: v.isBest ? "#1a1408" : "var(--text-muted)",
                              fontWeight: v.isBest ? 600 : 400,
                            }}
                          >
                            {v.isBest && "★ "}
                            {v.ownerNick || "sconosciuto"}: {v.wins}/{v.total}
                            {v.teamEff != null && (
                              <span style={{ opacity: 0.75 }}> · eff {v.teamEff}%</span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {p.bestVariant.units?.some((u) => u.runes || u.artifactLeft?.length || u.artifactRight?.length) ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                      {p.bestVariant.units.map((u, i) => (
                        <div key={i} style={{ fontSize: 12, background: "var(--bg-soft)", borderRadius: 6, padding: "6px 8px" }}>
                          <strong>{u.name}</strong>
                          {/* SPD reale in battaglia (torre gilda +15% già
                              inclusa): serve a scartare al volo i counter
                              troppo lenti che hanno vinto per fortuna. */}
                          {u.combatStats?.spdCombat != null && (
                            <span className="f-mono" style={{ color: "var(--gold)", fontSize: 11.5 }}> ⚡{u.combatStats.spdCombat}</span>
                          )}
                          <span style={{ color: "var(--text-faint)" }}> — Rune: </span>{u.runes || "—"}
                          {u.artifactLeft?.length > 0 && <span style={{ color: "var(--text-faint)" }}> · Attributo: {u.artifactLeft.join(", ")}</span>}
                          {u.artifactRight?.length > 0 && <span style={{ color: "var(--text-faint)" }}> · Tipo: {u.artifactRight.join(", ")}</span>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 11.5, color: "var(--text-faint)", fontStyle: "italic" }}>
                      Nessuna build trovata (nessuno ha ancora aperto il replay completo di questa battaglia) — rune/artefatti da completare a mano dopo l'approvazione.
                    </p>
                  )}
                </div>
              )}
              {canApprove && (
                <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, color: "var(--text-faint)" }}>Tag:</span>
                  <CounterTagPicker
                    value={tagByKey[keyOf(p)] ?? p.counterTag ?? NEW_TAG}
                    onChange={(t) => setTagByKey((m) => ({ ...m, [keyOf(p)]: t }))}
                  />
                </div>
              )}
              {(subTab === "pending" || subTab === "update_available") && (
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  <button className="btn btn-gold" disabled={busyKey === keyOf(p)} onClick={() => act(p, "approve")}>
                    {subTab === "update_available" ? "Aggiorna approvazione" : "Approva"}
                  </button>
                  <button className="btn btn-ghost" disabled={busyKey === keyOf(p)} onClick={() => setEditingProposal(p)}>✎ Modifica e approva</button>
                  <button className="btn btn-danger" disabled={busyKey === keyOf(p)} onClick={() => act(p, "reject")}>Rifiuta</button>
                </div>
              )}
              {subTab === "underperforming" && (
                <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
                  {p.defId && (
                    <a className="btn btn-ghost" href={`/defs/${p.defId}`} target="_blank" rel="noopener noreferrer">Vai alla Difesa</a>
                  )}
                  <button className="btn btn-gold" disabled={busyKey === keyOf(p)} onClick={() => setEditingProposal(p)}>✎ Modifica e approva</button>
                  <button className="btn btn-ghost" disabled={busyKey === keyOf(p)} onClick={() => act(p, "dismiss")}>Ignora (tienilo com'è)</button>
                  <button className="btn btn-danger" disabled={busyKey === keyOf(p)} onClick={() => act(p, "unpublish")}>🗑 Rifiuta e rimuovi dal sito</button>
                </div>
              )}
              {subTab === "rejected" && (
                <div style={{ display: "flex", gap: 8, marginTop: 10, flexWrap: "wrap" }}>
                  <button className="btn btn-gold" disabled={busyKey === keyOf(p)} onClick={() => act(p, "approve")}>Approva</button>
                  <button className="btn btn-ghost" disabled={busyKey === keyOf(p)} onClick={() => setEditingProposal(p)}>✎ Modifica e approva</button>
                  {isAdmin && <button className="btn btn-danger" disabled={busyKey === keyOf(p)} onClick={() => act(p, "delete_proposal")}>🗑 Elimina definitivamente</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {!isHistory && counts && (
        <div style={{ marginTop: 14, fontSize: 12.5, color: "var(--text-faint)" }}>
          Già decise:{" "}
          {HISTORY.map(([id, label], i) => (
            <span key={id}>{i > 0 && " · "}<button onClick={() => setSubTab(id)} style={{ background: "none", border: "none", padding: "4px 0", color: "var(--violet)", fontSize: 12.5, textDecoration: "underline" }}>{label.toLowerCase()} ({counts[id] || 0})</button></span>
          ))}
        </div>
      )}

      {editingProposal && (() => {
        // Corretto il 14/08/2026 (Flora): il form partiva con dati grezzi
        // invece che con quelli del log — leader MAI spuntato (il nome
        // stava in un campo a parte, mai scritto dentro units[].lead, che
        // è dove il form guarda) e ordine turni = ordine posizione squadra
        // invece dell'ordine vero per SPD di combattimento. Chi apriva
        // "Modifica e approva" pubblicava quindi dati diversi da quelli
        // dell'approvazione diretta.
        const rawUnits = editingProposal.bestVariant?.units || editingProposal.offenseNames.map((name) => ({
          name, lead: false, runes: "", stats: "", statsFlexible: false, statsMinText: "",
          artifactLeft: [], artifactRight: [], notes: [""],
        }));
        // Leader dal log: l'unità già marcata `lead` nella variante; se
        // manca (dati vecchi) si ripiega sul primo, come fa l'approvazione.
        const leadName = rawUnits.find((u) => u.lead)?.name || editingProposal.offenseNames[0];
        const units = rawUnits.map((u) => ({ ...u, lead: u.name === leadName }));
        // Stesso identico criterio di turnOrderBySpd (lib/siegeStats.js):
        // SPD di combattimento (torre + leader + set), mai l'ordine squadra.
        const spdOf = (u) => u?.combatStats?.spdCombat ?? u?.combatStats?.spd ?? u?.spd;
        const turnOrder = units.every((u) => typeof spdOf(u) === "number" && spdOf(u) > 0)
          ? [...units].sort((a, b) => spdOf(b) - spdOf(a)).map((u) => u.name)
          : editingProposal.offenseNames;

        return (
          <Modal title={`Modifica e approva — ${editingProposal.offenseNames.join(" / ")} contro ${editingProposal.defenseNames.join(" / ")}`} onClose={() => setEditingProposal(null)} wide>
            <CounterForm
              defMonsters={editingProposal.defenseNames}
              initial={{
                offense: editingProposal.offenseNames,
                lead: leadName,
                turnOrder,
                units,
                focus: [],
                strategy: `Proposto dal sistema Siege Log: ${Math.round((editingProposal.currentWinRate || 0) * 100)}% vittorie in tutte le siege viste. Controlla comunque rune/artefatti/strategia.`,
                warning: "",
                video: null,
                images: [],
              }}
              onSubmit={approveWithOverride}
              onCancel={() => setEditingProposal(null)}
              initialTag={tagByKey[keyOf(editingProposal)] ?? editingProposal.counterTag ?? NEW_TAG}
            />
          </Modal>
        );
      })()}
    </div>
  );
}
