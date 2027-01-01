"use client";
// Team proposti dai membri (Flora, 1/1/2027): l'Admin li guarda, li approva o li
// rifiuta con un motivo. Approvati finiscono in ATK Deck o nelle difese consigliate.
import { useEffect, useState } from "react";
import { useMonsterIndex } from "../deck/GameBits";
import TeamView from "../team/TeamView";
import { KindBadge, teamTitle } from "../team/TeamBits";
import { Hint, Loading, Result, callApi } from "./shared";

export default function TeamReview() {
  const idx = useMonsterIndex();
  const [list, setList] = useState(null);
  const [open, setOpen] = useState(null);
  const [no, setNo] = useState(null);     // id del team che si sta rifiutando
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const load = () => callApi("/api/my-teams/review").then((r) => { setList(r.data.pending || []); if (!r.ok) setResult({ ok: false, text: r.error }); });
  useEffect(() => { load(); }, []);

  async function decide(p, action) {
    setBusy(true); setResult(null);
    const r = await callApi(`/api/my-teams/${p.id}/action`, "POST", { action, reason });
    setBusy(false); setNo(null); setReason("");
    setResult(r.ok ? { ok: true, text: action === "approve" ? `${teamTitle(p.team)}: pubblicato ✓` : `${teamTitle(p.team)}: rifiutato.` } : { ok: false, text: r.error });
    load();
  }
  if (!list || !idx) return <Loading />;
  return (
    <div>
      {!list.length && <Hint>Nessun team da approvare.</Hint>}
      <Result result={result} style={{ marginBottom: 8 }} />
      {list.map((p) => (
        <div key={p.id} className="card" style={{ marginBottom: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
            <KindBadge kind={p.team.kind} />
            <b className="f-display" style={{ fontSize: 14 }}>{teamTitle(p.team)}</b>
            <span style={{ fontSize: 12, color: "var(--text-faint)" }}>di {p.author}{p.update ? " · aggiorna quello già pubblico" : ""}</span>
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
            <button className="btn btn-ghost" onClick={() => setOpen(open === p.id ? null : p.id)}>{open === p.id ? "▾ Chiudi" : "▸ Guarda"}</button>
            <button className="btn btn-green" disabled={busy} onClick={() => decide(p, "approve")}>✓ Approva</button>
            <button className="btn btn-danger" disabled={busy} onClick={() => { setNo(no === p.id ? null : p.id); setReason(""); }}>Rifiuta</button>
          </div>
          {no === p.id && (
            <div style={{ marginTop: 10, display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Motivo (lo vede chi l'ha proposto)" maxLength={300} style={{ flex: "1 1 220px", fontSize: 16 }} autoFocus />
              <button className="btn btn-danger" disabled={busy} onClick={() => decide(p, "reject")}>Conferma rifiuto</button>
            </div>
          )}
          {open === p.id && <div style={{ marginTop: 14 }}><TeamView team={p.team} idx={idx} /></div>}
        </div>
      ))}
    </div>
  );
}
