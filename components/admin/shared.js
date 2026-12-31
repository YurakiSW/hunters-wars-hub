"use client";

// Pezzi usati da più schede dell'Admin.

export function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

export function Loading({ children = "Caricamento..." }) {
  return <p style={{ color: "var(--text-faint)", fontSize: 13 }}>{children}</p>;
}

export function Hint({ children, style }) {
  return <p style={{ color: "var(--text-faint)", fontSize: 12, lineHeight: 1.5, margin: "0 0 10px", ...style }}>{children}</p>;
}

// Esito di un'azione: verde se è andata, rosso se no. `result` = { ok, text }.
export function Result({ result, style }) {
  if (!result?.text) return null;
  return <p style={{ color: result.ok ? "var(--green)" : "var(--red)", fontSize: 12.5, marginTop: 8, whiteSpace: "pre-line", ...style }}>{result.text}</p>;
}

// Sezione chiusa di base, per gli strumenti che servono di rado.
export function Fold({ title, children, open = false }) {
  return (
    <details className="card" open={open} style={{ marginBottom: 12 }}>
      <summary className="section-label" style={{ cursor: "pointer", margin: 0 }}>{title}</summary>
      <div style={{ marginTop: 12 }}>{children}</div>
    </details>
  );
}

// Riquadro per scegliere un file .json: restituisce già il contenuto letto.
export function JsonUpload({ label, busy, onJson, onError }) {
  function read(file) {
    const reader = new FileReader();
    reader.onerror = () => onError("Non sono riuscito a leggere il file.");
    reader.onload = () => {
      let parsed;
      try { parsed = JSON.parse(reader.result); } catch { return onError("Il file non è un JSON valido."); }
      onJson(parsed, file.name);
    };
    reader.readAsText(file);
  }
  return (
    <label style={{ display: "block", border: "1.5px dashed var(--border)", borderRadius: 8, padding: "14px 12px", textAlign: "center", cursor: busy ? "default" : "pointer", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-soft)", opacity: busy ? 0.6 : 1 }}>
      {busy ? <><Spinner />Caricamento...</> : `📎 ${label}`}
      <input
        type="file" accept="application/json,.json" disabled={busy} style={{ display: "none" }}
        onChange={(e) => { const f = e.target.files?.[0]; e.target.value = ""; if (f) read(f); }}
      />
    </label>
  );
}

// Chiamata a una API del sito. Non va mai in errore: se la rete cade o il server
// risponde con una pagina invece che con un JSON, torna un messaggio leggibile.
export async function callApi(url, method = "GET", body) {
  try {
    const res = await fetch(url, body === undefined ? { method } : { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const data = await res.json().catch(() => null);
    if (!data) return { ok: false, data: {}, error: `Il server non ha risposto in tempo (errore ${res.status}). Riprova.` };
    return { ok: res.ok, data, error: res.ok ? null : data.error || `Errore ${res.status}.` };
  } catch {
    return { ok: false, data: {}, error: "Connessione interrotta. Riprova." };
  }
}
