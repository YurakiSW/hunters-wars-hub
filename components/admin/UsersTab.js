"use client";
import { useEffect, useState } from "react";
import ConfirmModal from "../ConfirmModal";
import { gradeLabel, formatNickname } from "../../lib/textUtils";
import { dataIt } from "../../lib/format";
import { Loading, Result, callApi } from "./shared";

export default function UsersTab() {
  const [users, setUsers] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [result, setResult] = useState(null);
  useEffect(() => { fetch("/api/admin/users").then((r) => r.json()).then((d) => setUsers(d.users || [])); }, []);

  const mailResult = (r, what) => (r.data.emailResult ? { ok: r.data.emailResult.ok, text: r.data.emailResult.ok ? `✅ Email di ${what} inviata.` : `❌ Email di ${what} NON inviata: ${r.data.emailResult.error}` } : null);

  async function updateUser(id, patch) {
    const r = await callApi(`/api/admin/users/${id}`, "PATCH", patch);
    if (!r.ok) return setResult({ ok: false, text: r.error });
    setUsers((prev) => prev.map((u) => (u.id === id ? { ...u, ...r.data.user } : u)));
    setResult(mailResult(r, "benvenuto"));
  }

  async function deleteUser(id) {
    setConfirmDelete(null);
    const r = await callApi(`/api/admin/users/${id}`, "DELETE");
    if (!r.ok) return setResult({ ok: false, text: r.error });
    setUsers((prev) => prev.filter((u) => u.id !== id));
    setResult(mailResult(r, "rifiuto"));
  }

  if (!users) return <Loading />;
  // Chi aspetta una risposta sta in cima, poi per nome.
  const sorted = [...users].sort((a, b) => Number(b.status === "pending") - Number(a.status === "pending") || a.nickname.localeCompare(b.nickname));
  const finders = users.filter((u) => u.konamiFoundAt).sort((a, b) => a.konamiFoundAt - b.konamiFoundAt);

  return (
    <div>
      <Result result={result} style={{ marginTop: 0, marginBottom: 10 }} />
      <table className="adm-table">
        <thead>
          <tr>
            <th>Nickname</th>
            <th>Email</th>
            <th>Grado</th>
            <th>Stato</th>
            <th>Ruolo</th>
            <th title="Può caricare il roster">Roster</th>
            <th title="Può creare e modificare gli ATK Deck">Deck</th>
            <th></th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((u) => (
            <tr key={u.id}>
              <td data-l="Nickname" className="wide">{formatNickname(u.nickname, u.role === "admin" || u.role === "reviewer")}</td>
              <td data-l="Email" className="wide" style={{ fontSize: 12.5, wordBreak: "break-all" }}>
                {u.email ? (
                  <>
                    {u.email}
                    {u.emailLookupOk === false && (
                      <span title="Questa email non è collegata all'account: login e recupero password con questa email NON funzionano." style={{ color: "var(--red)", marginLeft: 6, cursor: "help" }}>⚠</span>
                    )}
                  </>
                ) : (
                  <span style={{ color: "var(--red)" }}>nessuna email</span>
                )}
              </td>
              <td data-l="Grado">{gradeLabel(u.grade)}</td>
              <td data-l="Stato"><span className={`badge ${u.status === "approved" ? "badge-approved" : "badge-pending"}`}>{u.status === "approved" ? "approvato" : "in attesa"}</span></td>
              <td data-l="Ruolo">
                <select value={u.role} onChange={(e) => updateUser(u.id, { role: e.target.value })}>
                  <option value="pending">In attesa</option>
                  <option value="member">Membro</option>
                  <option value="reviewer">Revisore Counters</option>
                  <option value="siege_leader">Siege Leader</option>
                  <option value="academy">Accademia</option>
                  <option value="admin">Admin</option>
                </select>
              </td>
              <td data-l="Carica roster">
                <input type="checkbox" checked={u.canUploadRoster} onChange={(e) => updateUser(u.id, { canUploadRoster: e.target.checked })} />
              </td>
              <td data-l="ATK Deck">
                <input type="checkbox" checked={u.isDeckBuilder || false} onChange={(e) => updateUser(u.id, { isDeckBuilder: e.target.checked })} />
              </td>
              <td>
                {u.role !== "admin" && (
                  <button className="btn btn-danger" onClick={() => setConfirmDelete(u)}>
                    {u.status === "pending" ? "✕ Rifiuta" : "🗑 Rimuovi"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {finders.length > 0 && (
        <div className="card" style={{ marginTop: 16, borderColor: "var(--gold)" }}>
          <div className="f-mono" style={{ fontSize: 10.5, color: "var(--gold)", textTransform: "uppercase", marginBottom: 6 }}>🕹️ Ha trovato il Konami code</div>
          {finders.map((u, i) => (
            <div key={u.id} style={{ fontSize: 12.5, color: "var(--text-muted)" }}>{i === 0 && "🥇 "}{u.nickname} — {dataIt(u.konamiFoundAt)}</div>
          ))}
        </div>
      )}
      {confirmDelete && (
        <ConfirmModal
          message={
            confirmDelete.status === "pending"
              ? `Rifiutare la richiesta di "${confirmDelete.nickname}"? Riceverà una mail di rifiuto. Non si può annullare.`
              : `Rimuovere l'account di "${confirmDelete.nickname}"? Le sue Difese/Counter restano. Non si può annullare.`
          }
          confirmLabel={confirmDelete.status === "pending" ? "Rifiuta" : "Rimuovi"}
          onConfirm={() => deleteUser(confirmDelete.id)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}
