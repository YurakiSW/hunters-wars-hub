"use client";
// Editor dei requisiti (admin e deck manager): set ottimale/accettabile,
// main stat 2/4/6 e, per ogni statistica, rosso oppure verde+giallo.
import { useState } from "react";
import { GameMonster, SetIcon, monsterOf, C } from "./GameBits";
import { STAT_KEYS, STAT_LABEL, STAT_PCT, SET_NAMES, MAIN_OPTIONS, setsPieces, parseSets, parseMains } from "../../lib/presetReq";

function emptyUnit(u) {
  return { setsOpt: parseSets(u?.runes), setsAcc: null, main: parseMains(u?.stats) || { 2: null, 4: null, 6: null }, stats: {} };
}

function SetsPicker({ value, onChange, label }) {
  const list = value || [];
  const set = (i, v) => {
    const next = [...list];
    if (v) next[i] = v; else next.splice(i, 1);
    onChange(next.filter(Boolean));
  };
  const pieces = setsPieces(list);
  return (
    <div>
      <div style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 3 }}>{label} {pieces > 6 && <span style={{ color: C.red }}>(più di 6 rune!)</span>}</div>
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
        {[0, 1, 2].map((i) => (i <= list.length) && (
          <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
            {list[i] && <SetIcon name={list[i]} size={18} />}
            <select value={list[i] || ""} onChange={(e) => set(i, e.target.value)} style={{ fontSize: 12, width: 112, padding: "2px 4px" }}>
              <option value="">{i === 0 ? "Set libero" : "—"}</option>
              {SET_NAMES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </span>
        ))}
      </div>
    </div>
  );
}

export default function ReqEditor({ deck, idx, onSaved, onCancel }) {
  const units = deck.units.slice(0, 3);
  const [req, setReq] = useState(() => ({ units: units.map((u, i) => JSON.parse(JSON.stringify(deck.req?.units?.[i] || emptyUnit(u)))) }));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState("");

  const upd = (i, fn) => setReq((r) => ({ ...r, units: r.units.map((x, j) => (j === i ? fn(JSON.parse(JSON.stringify(x))) : x)) }));

  async function save() {
    setBusy(true); setErr("");
    const res = await fetch(`/api/decks/${deck.id}/req`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ req }) });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(d.error || "Errore");
    onSaved(d.deck);
  }
  async function auto() {
    if (!confirm("Ricalcolare i requisiti dalle build che hanno vinto in Siege? Quelli scritti qui verranno sostituiti.")) return;
    setBusy(true); setErr("");
    const res = await fetch(`/api/decks/${deck.id}/req`, { method: "POST" });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(d.error || "Errore");
    onSaved(d.deck);
  }

  const inp = { width: 78, flex: "0 0 78px", padding: "2px 5px", height: 26, fontSize: 12.5 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
        Valori della <b>scheda</b> del mostro (rune, set, artefatti, relic; senza torre e leader). <span style={{ color: C.red, fontWeight: 700 }}>Rosso</span> = obbligatorio, uguale in tutte e due le versioni. <span style={{ color: C.green, fontWeight: 700 }}>Verde</span> = ottimale, <span style={{ color: C.yellow, fontWeight: 700 }}>giallo</span> = accettabile (sotto non si builda).
        {deck.req?.source && <> Ora: <b>{deck.req.source === "auto" ? `calcolati dalla Siege (${deck.req.builds || 1} build)` : `scritti a mano da ${deck.req.updatedBy || "?"}`}</b>.</>}
      </div>
      {units.map((u, i) => {
        const ru = req.units[i];
        const base = monsterOf(idx, u.name)?.maxStats || {};
        return (
          <div key={i} style={{ border: "1px solid var(--border)", borderRadius: 10, padding: 10, background: "var(--bg-soft)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <GameMonster name={u.name} lead={u.lead} idx={idx} size={34} />
              <b>{u.name}</b>
            </div>
            <div style={{ display: "flex", gap: 14, flexWrap: "wrap", marginBottom: 8 }}>
              <SetsPicker label="Set ottimale" value={ru.setsOpt} onChange={(v) => upd(i, (x) => ({ ...x, setsOpt: v }))} />
              <SetsPicker label="Set accettabile (vuoto = uguale)" value={ru.setsAcc} onChange={(v) => upd(i, (x) => ({ ...x, setsAcc: v.length ? v : null }))} />
              <div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 3 }}>Main stat slot 2 / 4 / 6</div>
                <div style={{ display: "flex", gap: 4 }}>
                  {[2, 4, 6].map((slot) => (
                    <select key={slot} value={ru.main?.[slot] || ""} onChange={(e) => upd(i, (x) => ({ ...x, main: { ...(x.main || {}), [slot]: e.target.value || null } }))} style={{ fontSize: 12, width: 112, padding: "2px 4px" }}>
                      <option value="">{slot}: qualsiasi</option>
                      {MAIN_OPTIONS[slot].map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 420px), 1fr))", gap: "6px 18px" }}>
              {STAT_KEYS.map((k) => {
                const r = ru.stats?.[k] || null;
                const lvl = r?.lvl || "";
                const setS = (patch) => upd(i, (x) => {
                  const st = { ...(x.stats || {}) };
                  if (patch === null) delete st[k]; else st[k] = { ...(st[k] || {}), ...patch };
                  return { ...x, stats: st };
                });
                return (
                  <div key={k} style={{ display: "flex", alignItems: "center", gap: 5, flexWrap: "wrap", minHeight: 30 }}>
                    <span style={{ width: 74, fontSize: 12.5, fontWeight: 600 }}>{STAT_LABEL[k]}</span>
                    <select value={lvl} onChange={(e) => { const v = e.target.value; if (!v) setS(null); else if (v === "red") setS({ lvl: "red", min: r?.min ?? r?.acc ?? "" }); else setS({ lvl: "range", opt: r?.opt ?? r?.min ?? "", acc: r?.acc ?? r?.min ?? "" }); }}
                      style={{ fontSize: 12, width: 160, flex: "0 0 160px", padding: "2px 4px", color: lvl === "red" ? C.red : lvl === "range" ? C.green : undefined }}>
                      <option value="">libera</option>
                      <option value="red">obbligatoria</option>
                      <option value="range">ottimale / accettabile</option>
                    </select>
                    {lvl === "red" && <input type="number" value={r.min ?? ""} onChange={(e) => setS({ min: e.target.value })} placeholder="minimo" style={{ ...inp, borderColor: C.red }} />}
                    {lvl === "range" && (
                      <>
                        <input type="number" value={r.opt ?? ""} onChange={(e) => setS({ opt: e.target.value })} placeholder="ottimale" title="Ottimale" style={{ ...inp, borderColor: C.green }} />
                        <input type="number" value={r.acc ?? ""} onChange={(e) => setS({ acc: e.target.value })} placeholder="accettabile" title="Accettabile" style={{ ...inp, borderColor: C.yellow }} />
                      </>
                    )}
                    {lvl && base[k] != null && <span style={{ fontSize: 10.5, color: "var(--text-faint)" }}>base {base[k]}{STAT_PCT[k] ? "%" : ""}</span>}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {err && <div style={{ color: C.red, fontSize: 13 }}>{err}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button className="btn btn-ghost" onClick={auto} disabled={busy} title="Verde = la build migliore che ha vinto, giallo = la più bassa che ha vinto, rosso = la SPD minima delle vittorie">↻ Ricalcola dalla Siege</button>
        <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>Annulla</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "…" : "Salva requisiti"}</button>
      </div>
    </div>
  );
}
