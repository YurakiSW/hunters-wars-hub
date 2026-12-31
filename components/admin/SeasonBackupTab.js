"use client";
import { useEffect, useState } from "react";
import ConfirmModal from "../ConfirmModal";
import { dataItSec, dataOraIt } from "../../lib/format";
import { Spinner, Loading, Hint, Result, Fold, JsonUpload, callApi } from "./shared";

export default function SeasonBackupTab() {
  return (
    <div>
      <SeasonCard />
      <CounterStatsCard />
      <BackupCard />
    </div>
  );
}

// Difese Gilda e Previsione: il cambio stagione lo fa da solo il plugin SWEX. Qui
// si vede se è rimasto indietro qualcosa e, solo in quel caso, lo si fa partire.
function SeasonCard() {
  const [s, setS] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [guildName, setGuildName] = useState("");

  function show(data) { setS(data); setGuildName(data.guildName); }
  useEffect(() => { callApi("/api/admin/season").then((r) => (r.ok ? show(r.data) : setResult({ ok: false, text: r.error }))); }, []);

  async function run() {
    setBusy(true);
    const r = await callApi("/api/admin/season", "POST");
    setBusy(false);
    if (r.data.guildName) show(r.data);
    setResult(r.ok ? { ok: true, text: "Fatto: la stagione chiusa è nell'Archivio." } : { ok: false, text: r.data.errors?.join("\n") || r.error });
  }
  async function saveGuildName() {
    const r = await callApi("/api/admin/siege-defenses", "POST", { action: "set_guild_name", name: guildName });
    setResult(r.ok ? { ok: true, text: `Nome gilda salvato: ${r.data.guildName}.` } : { ok: false, text: r.error });
    if (r.ok) setS({ ...s, guildName: r.data.guildName });
  }

  const todo = s && (s.staleSieges > 0 || s.unfinished || s.staleRanking);
  return (
    <div className="card" style={{ marginBottom: 12, borderColor: todo ? "var(--gold)" : undefined }}>
      <div className="section-label">Stagione siege — Difese Gilda e Previsione</div>
      {!s ? (!result && <Loading />) : (
        <>
          <p style={{ fontSize: 13.5, margin: "0 0 6px" }}>
            {s.season ? <>Stagione <strong>{s.season.number ?? "in corso"}</strong>: dal {dataItSec(s.season.begin)} al {dataItSec(s.season.end)}. Siege registrate: {s.liveSieges}.</> : "Il plugin SWEX non ha ancora mandato le date della stagione: apri la schermata siege in gioco."}
          </p>
          <p style={{ fontSize: 13, margin: "0 0 6px", color: todo ? "var(--gold)" : "var(--green)" }}>
            {todo
              ? `⚠️ La stagione chiusa non è ancora tutta in archivio${s.staleSieges ? ` (siege rimaste: ${s.staleSieges})` : ""}.`
              : "✅ Tutto a posto."}
          </p>
          <Hint style={{ margin: 0 }}>A fine stagione il plugin archivia e svuota da solo; le stagioni passate ({s.archives}) sono in Difese Gilda → Archivio.</Hint>
          {todo && <button className="btn btn-gold" style={{ marginTop: 10 }} disabled={busy} onClick={run}>{busy && <Spinner />}📦 Archivia adesso</button>}
          <details style={{ marginTop: 12 }}>
            <summary style={{ cursor: "pointer", fontSize: 12.5, color: "var(--text-muted)" }}>Nome gilda: {s.guildName}</summary>
            <Hint style={{ margin: "8px 0" }}>Deve essere identico a quello in gioco: il sito tiene solo i dati di questa gilda.</Hint>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <input value={guildName} onChange={(e) => setGuildName(e.target.value)} style={{ width: 200 }} />
              <button className="btn btn-ghost" disabled={!guildName.trim() || guildName.trim() === s.guildName} onClick={saveGuildName}>Salva</button>
            </div>
          </details>
        </>
      )}
      <Result result={result} />
    </div>
  );
}

// Statistiche dei counter dal Siege Log (vittorie, build, proposte): queste si
// chiudono a mano, quando il meta cambia. I counter pubblicati restano.
function CounterStatsCard() {
  const [archives, setArchives] = useState([]);
  const [seasonId, setSeasonId] = useState("");
  const [confirm, setConfirm] = useState(null); // "close" oppure l'id dell'archivio da eliminare
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function load() { setArchives((await callApi("/api/admin/siege-stats/season?archives=1")).data.archives || []); }
  useEffect(() => { load(); }, []);

  async function apply() {
    const target = confirm;
    setConfirm(null);
    setBusy(true);
    const r = target === "close"
      ? await callApi("/api/admin/siege-stats/season", "POST", { seasonId: seasonId.trim() })
      : await callApi(`/api/admin/siege-stats/season?seasonId=${encodeURIComponent(target)}`, "DELETE");
    setBusy(false);
    if (!r.ok) return setResult({ ok: false, text: r.error });
    setResult({ ok: true, text: target === "close" ? `Statistiche archiviate in "${seasonId.trim()}" (${r.data.archivedProposals} proposte) e azzerate.` : `Archivio "${target}" eliminato.` });
    if (target === "close") setSeasonId("");
    load();
  }

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="section-label">Statistiche dei counter</div>
      <Hint>
        Vittorie e build viste negli attacchi, da cui nascono le proposte. Archiviale per ripartire da zero con la stagione
        nuova: Difese e Counter già pubblicati restano.
      </Hint>
      <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
        <input value={seasonId} onChange={(e) => setSeasonId(e.target.value)} placeholder="Nome, es. 2026S15" style={{ width: 170 }} />
        <button className="btn btn-gold" disabled={busy || !seasonId.trim()} onClick={() => setConfirm("close")}>{busy && <Spinner />}Archivia e azzera</button>
        <a className="btn btn-ghost" href="/api/admin/siege-stats/season" download="statistiche-counter.json">⬇ Scarica (.json)</a>
      </div>
      <Result result={result} />
      {archives.length > 0 && (
        <div style={{ marginTop: 12 }}>
          {archives.map((a) => (
            <div key={a.seasonId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, fontSize: 13, padding: "4px 0" }}>
              <span>{a.seasonId} <span style={{ color: "var(--text-faint)" }}>— {a.proposals} proposte, {dataOraIt(a.archivedAt)}</span></span>
              <button className="btn btn-ghost" style={{ fontSize: 11, padding: "3px 9px" }} disabled={busy} onClick={() => setConfirm(a.seasonId)}>🗑 Elimina</button>
            </div>
          ))}
        </div>
      )}
      {confirm && (
        <ConfirmModal
          message={confirm === "close"
            ? `Archiviare le statistiche dei counter in "${seasonId.trim()}" e azzerarle? Difese e Counter pubblicati non si toccano. Non si può annullare.`
            : `Eliminare l'archivio "${confirm}"? Non si può annullare.`}
          confirmLabel={confirm === "close" ? "Archivia e azzera" : "Elimina"}
          onConfirm={apply}
          onCancel={() => setConfirm(null)}
        />
      )}
    </div>
  );
}

function BackupCard() {
  const [file, setFile] = useState(null); // { name, data } in attesa di conferma
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);

  async function restore() {
    const { data } = file;
    setFile(null);
    setBusy(true);
    setResult(null);
    const r = await callApi("/api/admin/backup", "POST", data);
    setBusy(false);
    setResult(r.ok ? { ok: true, text: `Ripristinati ${r.data.restoredDefs} Difese e ${r.data.restoredCounters} Counter.` } : { ok: false, text: r.error });
  }

  return (
    <div className="card">
      <div className="section-label">Backup di Difese e Counter</div>
      <Hint>Un file .json con tutte le Difese e i Counter di adesso. Utenti, password e roster non ci sono dentro.</Hint>
      <a className="btn btn-gold" href="/api/admin/backup">⬇ Scarica backup</a>
      <div style={{ marginTop: 14 }}>
        <Fold title="Ripristina da un backup">
          <Hint>⚠️ Difese e Counter tornano esattamente quelli del file: quelli creati dopo spariscono. Utenti e roster non si toccano.</Hint>
          <JsonUpload label="Scegli il file di backup" busy={busy} onJson={(data, name) => setFile({ data, name })} onError={(text) => setResult({ ok: false, text })} />
          <Result result={result} />
        </Fold>
      </div>
      {file && (
        <ConfirmModal
          message={`Ripristinare "${file.name}" (${file.data?.defs?.length ?? 0} Difese)? Tutte le Difese e i Counter di adesso vengono sostituiti da quelli del file. Non si può annullare.`}
          confirmLabel="Ripristina"
          onConfirm={restore}
          onCancel={() => setFile(null)}
        />
      )}
    </div>
  );
}
