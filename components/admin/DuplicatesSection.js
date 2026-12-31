"use client";
import { useEffect, useState } from "react";
import ConfirmModal from "../ConfirmModal";
import MonsterCrest from "../MonsterCrest";
import { Spinner, Loading, Hint, Result, callApi } from "./shared";

// Difese create due volte e counter ripetuti sulla stessa difesa. Contano come
// uguali anche le versioni collab/normale dello stesso mostro (Admin → Mostri).
// Qui si vede sempre PRIMA cosa succede: unire ed eliminare non si annulla.
export default function DuplicatesSection({ isAdmin }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(null); // id della difesa che si sta unendo, o "counters"
  const [confirm, setConfirm] = useState(null); // { message, label, run }
  const [result, setResult] = useState(null);

  async function load() {
    const r = await callApi("/api/admin/duplicates");
    if (r.ok) setData(r.data); else setResult({ ok: false, text: r.error });
  }
  useEffect(() => { load(); }, []);

  async function run(key, body, text) {
    setConfirm(null);
    setBusy(key);
    const r = await callApi("/api/admin/duplicates", "POST", body);
    setBusy(null);
    setResult(r.ok ? { ok: true, text: text(r.data) } : { ok: false, text: r.error });
    load();
  }

  if (!data) return result ? <Result result={result} /> : <Loading>Controllo...</Loading>;
  const { defs, counters } = data;

  return (
    <div>
      <Result result={result} style={{ marginTop: 0, marginBottom: 12 }} />

      <div className="section-label">Difese doppie ({defs.length})</div>
      {defs.length === 0 && <Hint>Nessuna Difesa doppia. 🎉</Hint>}
      {defs.map((group) => (
        <div key={group[0].id} className="card" style={{ marginBottom: 12 }}>
          {group.map((d, i) => (
            <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6, flexWrap: "wrap" }}>
              {d.monsters.map((m, j) => <MonsterCrest key={j} name={m} size={30} />)}
              <span style={{ fontSize: 13 }}>{d.monsters.join(" / ")}</span>
              <span className="f-mono" style={{ fontSize: 10.5, color: i === 0 ? "var(--green)" : "var(--text-faint)" }}>{d.counters} counter{i === 0 ? " · resta questa" : ""}</span>
            </div>
          ))}
          <button
            className="btn btn-primary" disabled={!!busy} style={{ marginTop: 6 }}
            onClick={() => setConfirm({
              label: "Unisci",
              message: `Unire queste ${group.length} Difese in "${group[0].monsters.join(" / ")}"? Tutti i counter finiscono lì, le altre copie spariscono. Non si può annullare.`,
              run: () => run(group[0].id, { action: "merge_defs", keepId: group[0].id }, (d) => `Difese unite: ${d.movedCounters} counter spostati.`),
            })}
          >
            {busy === group[0].id && <Spinner />}🔗 Unisci in una
          </button>
        </div>
      ))}

      <div className="section-label" style={{ marginTop: 24 }}>Counter doppi ({counters.toDelete.length})</div>
      <Hint>
        Stessa difesa, stesso leader e stessa squadra. Si toglie solo quello arrivato dal Siege Log: un counter scritto o
        corretto a mano non viene mai eliminato.
      </Hint>
      {counters.toDelete.length === 0 && <Hint>Nessun counter da togliere. 🎉</Hint>}
      {counters.toDelete.length > 0 && (
        <div className="card" style={{ marginBottom: 12 }}>
          {counters.toDelete.map((c) => (
            <div key={c.counterId} style={{ fontSize: 12.5, padding: "3px 0" }}>
              <strong>{c.offense.join(" / ")}</strong> <span style={{ color: "var(--text-faint)" }}>contro {c.defMonsters.join(" / ")}</span>
            </div>
          ))}
          {isAdmin && (
            <button
              className="btn btn-danger" disabled={!!busy} style={{ marginTop: 10 }}
              onClick={() => setConfirm({
                label: "Elimina",
                message: `Eliminare le copie in più qui elencate (${counters.toDelete.length})? Per ognuna resta il counter migliore. Non si può annullare.`,
                run: () => run("counters", { action: "clean_counters" }, (d) => `Counter doppi eliminati: ${d.removed}.`),
              })}
            >
              {busy === "counters" && <Spinner />}🧹 Elimina i counter doppi
            </button>
          )}
        </div>
      )}
      {counters.needsReview.length > 0 && (
        <div className="card" style={{ borderColor: "var(--gold)" }}>
          <div className="section-label">Da decidere a mano ({counters.needsReview.length})</div>
          <Hint>Più counter uguali scritti da persone: scegli tu quale tenere.</Hint>
          {counters.needsReview.map((g, i) => (
            <div key={i} style={{ fontSize: 12.5, padding: "3px 0" }}>
              <a href={`/defs/${g.defId}`} target="_blank" rel="noopener noreferrer">{g.defMonsters.join(" / ")}</a> → <strong>{g.offense.join(" / ")}</strong>{" "}
              <span className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>({g.authors.join(", ")})</span>
            </div>
          ))}
        </div>
      )}

      {confirm && <ConfirmModal message={confirm.message} confirmLabel={confirm.label} onConfirm={confirm.run} onCancel={() => setConfirm(null)} />}
    </div>
  );
}
