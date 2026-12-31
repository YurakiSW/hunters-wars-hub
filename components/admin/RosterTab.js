"use client";
import { useEffect, useState } from "react";
import ConfirmModal from "../ConfirmModal";
import { gradeLabel } from "../../lib/textUtils";
import { dataOraIt } from "../../lib/format";
import { Spinner, Hint, Result, Fold, JsonUpload, callApi } from "./shared";

export default function RosterTab({ isAdmin }) {
  const [roster, setRoster] = useState([]);
  const [notFound, setNotFound] = useState([]);
  const [unassigned, setUnassigned] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [renameChoice, setRenameChoice] = useState({}); // id -> nickname scelto nel menu
  const [renaming, setRenaming] = useState(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [updatedAt, setUpdatedAt] = useState(null);
  const [result, setResult] = useState(null);
  const [loading, setLoading] = useState(false);
  const fail = (text) => setResult({ ok: false, text });
  const done = (text) => { setResult({ ok: true, text }); reload(); };

  function reload() {
    fetch("/api/admin/roster").then((r) => r.json()).then((d) => {
      setRoster(d.roster || []);
      setNotFound(d.notFound || []);
      setUnassigned(d.unassigned || []);
      setUpdatedAt(d.updatedAt || null);
      setSelected(new Set());
    });
  }
  useEffect(reload, []);

  async function rename(candidateId) {
    const newNickname = renameChoice[candidateId];
    if (!newNickname) return;
    setRenaming(candidateId);
    const r = await callApi("/api/admin/roster/rename-member", "POST", { userId: candidateId, newNickname });
    setRenaming(null);
    if (!r.ok) return fail(r.error);
    done(`Account associato al nuovo nickname "${r.data.nickname}".`);
  }

  // Manda solo la lista estratta (nickname, grado, ID), non il file intero: sono
  // svariati MB di dati di gioco che al sito non servono.
  async function upload(data) {
    const members = data?.guild?.guild_members;
    if (!members) return fail("File non valido: non trovo la lista della gilda (guild.guild_members).");
    setLoading(true);
    setResult(null);
    const entries = Object.values(members).map((m) => ({ nickname: m.wizard_name, grade: m.grade, wizardId: m.wizard_id ?? null }));
    const r = await callApi("/api/admin/roster", "POST", { entries });
    setLoading(false);
    if (!r.ok) return fail(r.error);
    done(`Roster aggiornato: ${r.data.count} membri.` + (r.data.notFound?.length ? ` ${r.data.notFound.length} account non combaciano più: controlla la lista sotto.` : ""));
  }

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function confirmRemove() {
    setConfirmRemoval(false);
    const r = await callApi("/api/admin/roster/remove-members", "POST", { userIds: Array.from(selected) });
    if (!r.ok) return fail(r.error);
    done(`${r.data.removed} account eliminati.`);
  }

  return (
    <div>
      <Hint>
        Il roster arriva da solo dal plugin SWEX, non serve caricarlo.
        {updatedAt ? ` Ultimo cambiamento: ${dataOraIt(updatedAt)}.` : ""}
      </Hint>
      <Result result={result} style={{ marginBottom: 10 }} />
      <Fold title="Carica il roster a mano">
        <Hint>Serve solo se il plugin non funziona: scegli l&apos;export .json di SWEX/SWProxy. Si salvano solo nickname, grado e ID.</Hint>
        <JsonUpload label="Scegli il file .json" busy={loading} onJson={upload} onError={fail} />
      </Fold>

      {notFound.length > 0 && (
        <div className="card" style={{ marginBottom: 18, borderColor: "var(--gold)" }}>
          <div className="section-label">⚠️ Account non trovati nel roster ({notFound.length})</div>
          <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 10 }}>
            Questi account del sito non sono nel roster attuale: o hanno lasciato la gilda, o hanno solo cambiato
            nickname in gioco. Nel secondo caso associali al nuovo nickname invece di eliminarli: tengono ruolo,
            permessi, Difese e Counter. Nessuno viene rimosso da solo.
          </p>
          {notFound.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, padding: "6px 0", flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                {[c.nickname, c.grade && gradeLabel(c.grade), c.email].filter(Boolean).join(" — ")}
              </label>
              {isAdmin && unassigned.length > 0 && (
                <>
                  <select
                    value={renameChoice[c.id] || ""}
                    onChange={(e) => setRenameChoice((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    style={{ fontSize: 12.5, width: "auto", maxWidth: 260 }}
                  >
                    <option value="">Associa al nuovo nickname...</option>
                    {unassigned.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <button className="btn btn-gold" disabled={!renameChoice[c.id] || renaming === c.id} onClick={() => rename(c.id)}>
                    {renaming === c.id && <Spinner />}Associa
                  </button>
                </>
              )}
            </div>
          ))}
          {isAdmin && (
            <button
              className="btn btn-danger"
              style={{ marginTop: 10 }}
              disabled={selected.size === 0}
              onClick={() => setConfirmRemoval(true)}
            >
              🗑 Elimina selezionati{selected.size ? ` (${selected.size})` : ""}
            </button>
          )}
        </div>
      )}

      <div className="section-label">Roster attuale ({roster.length})</div>
      {roster.map((r, i) => <div key={i} style={{ fontSize: 13, padding: "4px 0", borderBottom: "1px solid var(--border-soft)" }}>{r.nickname} — {gradeLabel(r.grade)}</div>)}

      {confirmRemoval && (
        <ConfirmModal
          message={`Eliminare gli account selezionati (${selected.size})? Le Difese/Counter che hanno creato restano intatte, ma l'accesso al sito viene revocato. Non si può annullare.`}
          confirmLabel="Elimina"
          onConfirm={confirmRemove}
          onCancel={() => setConfirmRemoval(false)}
        />
      )}
    </div>
  );
}
