"use client";
import { useEffect, useState } from "react";
import { Spinner, Loading, Hint, Result, callApi } from "./shared";

const row = { display: "flex", justifyContent: "space-between", alignItems: "center", gap: 10, padding: "6px 0", fontSize: 13 };

export default function DiagnosticaTab() {
  const [checks, setChecks] = useState(null);
  const [health, setHealth] = useState(null);

  function load() {
    setChecks(null);
    setHealth(null);
    callApi("/api/admin/healthcheck").then((r) => setChecks(r.data.checks || [{ name: "Controllo", ok: false, detail: r.error }]));
    callApi("/api/admin/data-health").then((r) => setHealth(r.ok ? r.data : { error: r.error }));
  }
  useEffect(load, []);

  return (
    <div>
      <button className="btn btn-ghost" style={{ marginBottom: 12 }} onClick={load} disabled={!checks || !health}>↻ Ricontrolla</button>

      <div className="card" style={{ marginBottom: 12 }}>
        <div className="section-label">Collegamenti</div>
        {!checks ? <Loading>Controllo...</Loading> : checks.map((c) => (
          <div key={c.name} style={row}>
            <span>{c.ok ? "✅" : "❌"} {c.name}</span>
            <span className="f-mono" style={{ fontSize: 11.5, color: c.ok ? "var(--green)" : "var(--red)", textAlign: "right" }}>{c.detail}</span>
          </div>
        ))}
      </div>

      <div className="card" style={{ marginBottom: 12 }}>
        <div className="section-label">Difese e counter incompleti</div>
        {!health ? <Loading>Controllo...</Loading> : health.error ? <Result result={{ ok: false, text: health.error }} /> : (
          <>
            <Incomplete label="Difese senza counter" items={health.defsWithoutCounters} />
            <Incomplete label="Counter approvati senza leader" items={health.countersWithoutLead} fixLeader />
            <Incomplete label="Counter approvati senza rune e artefatti" items={health.countersWithoutBuild} />
          </>
        )}
      </div>

      <RecomputeCard />
    </div>
  );
}

// Il numero e, aprendo la riga, quali sono (con il link alla difesa).
function Incomplete({ label, items, fixLeader }) {
  const [fixed, setFixed] = useState(new Set());
  const [busy, setBusy] = useState(null);
  const [error, setError] = useState(null);
  const ok = items.length === 0;

  async function fix(counterId) {
    setBusy(counterId);
    const r = await callApi("/api/admin/counters/fix-lead", "POST", { counterId });
    setBusy(null);
    setError(r.ok ? null : { ok: false, text: r.error });
    if (r.ok) setFixed((prev) => new Set([...prev, counterId]));
  }

  const head = <><span>{ok ? "✅" : "⚠️"} {label}</span><span className="f-mono" style={{ fontSize: 11.5, color: ok ? "var(--green)" : "var(--gold)" }}>{items.length}</span></>;
  if (ok) return <div style={row}>{head}</div>;
  return (
    <details>
      <summary style={{ ...row, cursor: "pointer" }}>{head}</summary>
      {items.map((c) => (
        <div key={c.counterId || c.defId} style={{ ...row, background: "var(--bg-soft)", borderRadius: 6, padding: "6px 10px", marginBottom: 4, fontSize: 12 }}>
          <a href={`/defs/${c.defId}`} target="_blank" rel="noopener noreferrer">
            {c.offense ? <>{c.offense.join(" / ")} <span style={{ color: "var(--text-faint)" }}>contro {c.defense.join(" / ")}</span></> : c.monsters.join(" / ")}
          </a>
          {fixLeader && (fixed.has(c.counterId)
            ? <span style={{ fontSize: 11.5, color: "var(--green)" }}>✅ Fatto</span>
            : <button className="btn btn-gold" style={{ padding: "3px 10px", fontSize: 11.5 }} disabled={busy === c.counterId} onClick={() => fix(c.counterId)}>Sistema</button>)}
        </div>
      ))}
      <Result result={error} />
    </details>
  );
}

function RecomputeCard() {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function run() {
    setBusy(true);
    setResult(null);
    const r = await callApi("/api/admin/siege-stats/recompute-stats", "POST");
    setBusy(false);
    if (!r.ok) return setResult({ ok: false, text: r.error });
    const parts = [`${r.data.aggiornati} counter aggiornati`];
    if (r.data.saltatiManuali) parts.push(`${r.data.saltatiManuali} saltati perché corretti a mano`);
    if (r.data.senzaDati) parts.push(`${r.data.senzaDati} senza dati da cui ricalcolare`);
    setResult({ ok: true, text: parts.join(", ") + "." });
  }

  return (
    <div className="card">
      <div className="section-label">Combat Stats dei counter</div>
      <Hint>
        Le statistiche in battaglia dei counter dal Siege Log si fissano quando li approvi. Ricalcolale solo dopo una correzione
        alle regole di calcolo. I counter corretti a mano non si toccano.
      </Hint>
      <button className="btn btn-ghost" disabled={busy} onClick={run}>{busy && <Spinner />}🔄 Ricalcola</button>
      <Result result={result} />
    </div>
  );
}
