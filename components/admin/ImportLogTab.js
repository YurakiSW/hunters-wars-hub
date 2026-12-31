"use client";
import { useEffect, useState } from "react";
import { dataIt, dataOraIt } from "../../lib/format";
import { Spinner, Hint, Result, Loading, callApi } from "./shared";

// Vercel accetta al massimo 4,5 MB per richiesta e un log di una siege intera li
// supera: si spezza qui, senza MAI tagliare a metà uno scambio "API Command: ...
// Response: ...", e si manda un pezzo alla volta.
const MAX_CHUNK_BYTES = 3 * 1024 * 1024;
function splitLog(text) {
  const chunks = [];
  let current = "", size = 0;
  for (const block of text.split(/(?=API Command:)/g).filter(Boolean)) {
    const n = new Blob([block]).size;
    if (current && size + n > MAX_CHUNK_BYTES) { chunks.push(current); current = ""; size = 0; }
    current += block;
    size += n;
  }
  if (current) chunks.push(current);
  return chunks;
}

// Impronta del contenuto: riconosce lo stesso log anche se il file ha un altro nome.
function fingerprint(text) {
  let h = 0;
  for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
  return `${text.length}:${h}`;
}

export default function ImportLogTab() {
  const [log, setLog] = useState(null); // { name, text, print }
  const [progress, setProgress] = useState(null); // "1 di 3" mentre importa
  const [result, setResult] = useState(null);
  const [history, setHistory] = useState(null);

  async function loadHistory() { setHistory((await callApi("/api/admin/import-siege-log")).data.history || []); }
  useEffect(() => { loadHistory(); }, []);

  async function pick(file) {
    setResult(null);
    try {
      const text = await file.text();
      setLog({ name: file.name, text, print: fingerprint(text) });
    } catch { setResult({ ok: false, text: "Non sono riuscito a leggere il file." }); }
  }

  async function run() {
    setResult(null);
    const chunks = splitLog(log.text);
    const stats = { entriesFound: 0, crossPlayerNewBattles: 0, crossPlayerTouchedPairs: 0 };
    for (const [i, logText] of chunks.entries()) {
      setProgress(`${i + 1} di ${chunks.length}`);
      const r = await callApi("/api/admin/import-siege-log", "POST", { logText });
      if (!r.ok) {
        setProgress(null);
        return setResult({ ok: false, text: `${r.error}${i ? ` Le prime ${i} parti sono già dentro: puoi ricaricare lo stesso file, non conta due volte.` : ""}` });
      }
      for (const k of Object.keys(stats)) stats[k] += r.data[k] || 0;
    }
    // Solo a import riuscito: uno fallito a metà non deve sembrare già caricato.
    await callApi("/api/admin/import-siege-log", "POST", { record: { fingerprint: log.print, size: log.text.length, stats } });
    setProgress(null);
    setLog(null);
    setResult(stats.entriesFound
      ? { ok: true, text: `Trovati ${stats.entriesFound} attacchi, ${stats.crossPlayerNewBattles} nuovi. Le proposte sono in "Approvazioni Siege Log".` }
      : { ok: false, text: "In questo file non ci sono attacchi di Siege." });
    loadHistory();
  }

  const known = log && history?.find((h) => h.fingerprint === log.print);
  return (
    <div className="card">
      <div className="section-label">Carica un log degli attacchi Siege</div>
      <Hint>
        Gli attacchi arrivano già dal plugin SWEX. Qui carichi a mano il log di qualcun altro (es. full_log.txt di
        SWEX/SWProxy). Le battaglie già viste vengono saltate, quindi non conta mai due volte.
      </Hint>
      <label style={{ display: "block", border: "1.5px dashed var(--border)", borderRadius: 8, padding: "14px 12px", textAlign: "center", cursor: progress ? "default" : "pointer", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-soft)", opacity: progress ? 0.6 : 1, marginBottom: 10 }}>
        {log ? `📄 ${log.name}` : "📎 Scegli il file di log (.txt)"}
        <input type="file" accept=".txt,text/plain" disabled={!!progress} style={{ display: "none" }} onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) pick(f); }} />
      </label>
      {known && <p style={{ color: "var(--gold)", fontSize: 12.5, margin: "0 0 10px" }}>⚠️ Questo log è già stato caricato{known.ultimoCaricatoDa ? ` da ${known.ultimoCaricatoDa}` : ""} il {dataIt(known.ultimoCaricamento)}.</p>}
      <button className="btn btn-gold" disabled={!log || !!progress} onClick={run}>{progress && <Spinner />}{progress ? `Parte ${progress}...` : "Importa"}</button>
      {progress && <Hint style={{ margin: "8px 0 0" }}>Con i log grandi può volerci un minuto: non chiudere la pagina.</Hint>}
      <Result result={result} />

      <details style={{ marginTop: 16 }}>
        <summary style={{ cursor: "pointer", fontSize: 12.5, color: "var(--text-muted)" }}>Log già caricati {history ? `(${history.length})` : ""}</summary>
        <div style={{ marginTop: 10 }}>
          {!history ? <Loading /> : history.length === 0 ? <Hint>Ancora nessuno.</Hint> : history.map((h) => (
            <div key={h.fingerprint} style={{ background: "var(--bg-soft)", borderRadius: 6, padding: "8px 10px", marginBottom: 6, fontSize: 12 }}>
              {dataOraIt(h.caricatoIl)}{h.caricatoDa && <span style={{ color: "var(--text-muted)" }}> — {h.caricatoDa}</span>}
              <div style={{ color: "var(--text-faint)", marginTop: 2 }}>
                {[h.battaglieTotali != null && `${h.battaglieTotali} attacchi`, h.battaglieNuove != null && `${h.battaglieNuove} nuovi`, h.volteRicaricato > 1 && `caricato ${h.volteRicaricato} volte, l'ultima il ${dataIt(h.ultimoCaricamento)}`].filter(Boolean).join(" · ")}
              </div>
            </div>
          ))}
        </div>
      </details>
    </div>
  );
}
