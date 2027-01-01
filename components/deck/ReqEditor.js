"use client";
// Editor dei requisiti (admin e deck manager): set ottimale/accettabile,
// main stat 2/4/6 e, per ogni statistica, rosso oppure verde+giallo.
import { useState } from "react";
import { GameMonster, SetIcon, monsterOf, C, deckSpeedContext } from "./GameBits";
import { normalizeMonsterName } from "../../lib/textUtils";
import { STAT_KEYS, STAT_LABEL, STAT_PCT, SET_NAMES, MAIN_OPTIONS, setsPieces, parseSets, parseMains, DEFAULT_BASE } from "../../lib/presetReq";

function emptyUnit(u) {
  return { setsOpt: parseSets(u?.runes), setsAcc: null, main: parseMains(u?.stats) || { 2: null, 4: null, 6: null }, stats: {} };
}

export function SetsPicker({ value, onChange, label, width = 112 }) {
  const list = value || [];
  const set = (i, v) => {
    const next = [...list];
    if (v) next[i] = v; else next.splice(i, 1);
    onChange(next.filter(Boolean));
  };
  const pieces = setsPieces(list);
  return (
    <div>
      {(label || pieces > 6) && <div style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 3 }}>{label} {pieces > 6 && <span style={{ color: C.red }}>(più di 6 rune!)</span>}</div>}
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", alignItems: "center" }}>
        {[0, 1, 2].map((i) => (i < list.length || (i === list.length && pieces < 6)) && (
          <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 3 }}>
            {list[i] && <SetIcon name={list[i]} size={18} />}
            <select value={list[i] || ""} onChange={(e) => set(i, e.target.value)} style={{ fontSize: 12, width, padding: "2px 4px" }}>
              <option value="">{i === 0 ? "Set libero" : "—"}</option>
              {SET_NAMES.filter((s) => s !== "Intangible").map((s) => <option key={s} value={s}>{s}</option>)}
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
  const [tuneNote, setTuneNote] = useState("");
  // Cambiando a mano la SPD (minimo o suggerita) di un mostro, gli altri due
  // si accordano da soli sull'ordine dei turni, 1 di SPD in battaglia di
  // differenza (torre + leader compresi). Restano 🔒 come valori a mano.
  const speedCtx = deckSpeedContext(deck, idx, normalizeMonsterName);
  const tuneFrom = (i, key, sheetVal) => {
    const order = speedCtx.order;
    if (!order || sheetVal === "" || sheetVal == null || !Number.isFinite(Number(sheetVal))) return;
    setReq((cur) => {
      const next = { ...cur, units: cur.units.map((u) => JSON.parse(JSON.stringify(u))) };
      const info = units.map((u, j) => {
        const base = monsterOf(idx, u.name)?.maxStats?.spd;
        const sw = (next.units[j]?.setsOpt || []).includes("Swift") ? 25 : 0;
        return { base, sw, lead: speedCtx.leadSpd[j] || 0 };
      });
      if (info.some((x) => x.base == null)) return cur;
      const toCombat = (j, sheet) => { const { base, sw, lead } = info[j]; return sheet - base - Math.ceil((base * sw) / 100) + base + Math.ceil((base * (sw + lead + 15)) / 100); };
      const toSheet = (j, combat) => { const { base, sw, lead } = info[j]; return combat - Math.ceil((base * (sw + lead + 15)) / 100) + Math.ceil((base * sw) / 100); };
      const pos = order.indexOf(i);
      const c0 = toCombat(i, Number(sheetVal));
      const changed = [];
      order.forEach((j, p2) => {
        if (j === i) return;
        const target = c0 - (p2 - pos); // dopo di lui: −1, −2; prima di lui: +1, +2
        const u = next.units[j];
        u.stats = u.stats || {};
        const r = u.stats.spd && u.stats.spd.lvl === "red" ? { ...u.stats.spd } : { lvl: "red", min: "" };
        r[key] = toSheet(j, target);
        if (key === "sug" && r.min !== "" && r.min != null && Number(r.min) > r.sug) r.min = r.sug;
        if (key === "min" && r.sug != null && r.sug !== "" && Number(r.sug) < r.min) r.sug = r.min;
        r.locked = true;
        u.stats.spd = r;
        u.offLocks = (u.offLocks || []).filter((z) => z !== "spd");
        changed.push(`${units[j].name} ${r[key]}`);
      });
      setTuneNote(changed.length ? `Turni accordati (${key === "sug" ? "ottimale" : "accettabile"}, 1 di SPD in battaglia di differenza): ${changed.join(", ")}.` : "");
      return next;
    });
  };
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
    if (!confirm("Ricalcolare dalle build che hanno vinto in Siege? I valori 🔒 messi a mano restano.")) return;
    setBusy(true); setErr("");
    const res = await fetch(`/api/decks/${deck.id}/req`, { method: "POST" });
    const d = await res.json();
    setBusy(false);
    if (!res.ok) return setErr(d.error || "Errore");
    onSaved(d.deck);
  }

  const inp = { width: 72, flex: "0 0 72px", padding: "2px 5px", height: 26, fontSize: 12.5 };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ fontSize: 12, color: "var(--text-muted)" }}>
        Si scrive il <b style={{ color: C.green }}>bonus verde</b> come in gioco (accanto c'è il totale). Quello che cambi qui resta <b>🔒 a mano</b>: quando si ricalcola dalla Siege si aggiorna solo il resto. Valori della <b>scheda</b> del mostro (rune, set, artefatti, relic; senza torre e leader). <span style={{ color: C.red, fontWeight: 700 }}>Rosso</span> = obbligatorio, uguale in tutte e due le versioni. <span style={{ color: C.green, fontWeight: 700 }}>Verde</span> = ottimale, <span style={{ color: C.yellow, fontWeight: 700 }}>giallo</span> = accettabile (sotto non si builda).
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
              <SetsPicker label={`Set ottimale${ru.lockSets ? " 🔒" : ""}`} value={ru.setsOpt} onChange={(v) => upd(i, (x) => ({ ...x, setsOpt: v, lockSets: true }))} />
              <SetsPicker label={`Set accettabile (vuoto = uguale)${ru.lockSets ? " 🔒" : ""}`} value={ru.setsAcc} onChange={(v) => upd(i, (x) => ({ ...x, setsAcc: v.length ? v : null, lockSets: true }))} />
              <div>
                <div style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 3 }}>Main stat slot 2 / 4 / 6</div>
                <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
                  {[2, 4, 6].map((slot) => (
                    <select key={slot} value={ru.main?.[slot] || ""} onChange={(e) => upd(i, (x) => ({ ...x, main: { ...(x.main || {}), [slot]: e.target.value || null }, lockMain: true }))} style={{ fontSize: 12, width: 112, padding: "2px 4px" }}>
                      <option value="">{slot}: qualsiasi</option>
                      {MAIN_OPTIONS[slot].map((o) => <option key={o} value={o}>{o}</option>)}
                    </select>
                  ))}
                </div>
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 420px), 1fr))", gap: "0 18px" }}>
              {STAT_KEYS.map((k) => {
                const r = ru.stats?.[k] || null;
                const lvl = r?.lvl || "";
                // ogni modifica a mano blocca il valore: i ricalcoli dalla Siege non lo toccano più
                const setS = (patch) => upd(i, (x) => {
                  const st = { ...(x.stats || {}) };
                  let off = (x.offLocks || []).filter((z) => z !== k);
                  if (patch === null) { delete st[k]; off = [...off, k]; } else st[k] = { ...(st[k] || {}), ...patch, locked: true };
                  return { ...x, stats: st, offLocks: off };
                });
                const isLocked = !!r?.locked || (ru.offLocks || []).includes(k);
                const unlock = () => upd(i, (x) => {
                  const st = { ...(x.stats || {}) };
                  if (st[k]) { st[k] = { ...st[k] }; delete st[k].locked; }
                  return { ...x, stats: st, offLocks: (x.offLocks || []).filter((z) => z !== k) };
                });
                // Come in gioco: si scrive il bonus verde, il totale lo calcola il sito (Flora, 29/12/2026).
                const b0 = base[k] ?? DEFAULT_BASE[k] ?? null;
                const pct = STAT_PCT[k] ? "%" : "";
                const shown = (v) => (v === "" || v == null ? "" : b0 != null ? Number(v) - b0 : v);
                const stored = (v) => (v === "" ? "" : b0 != null ? b0 + Number(v) : Number(v));
                const field = (key, color, label) => (
                  <label style={{ display: "inline-flex", alignItems: "center", gap: 3, fontSize: 10.5, color: "var(--text-faint)" }}>
                    {label}
                    <span style={{ color, fontWeight: 800, fontSize: 12.5 }}>{b0 != null ? "+" : ""}</span>
                    <input type="number" inputMode="numeric" value={shown(r[key])} onChange={(e) => { const v = stored(e.target.value); setS({ [key]: v }); if (k === "spd" && (key === "min" || key === "sug")) tuneFrom(i, key, v); }} style={{ ...inp, borderColor: color, color }} />
                    {b0 != null && r[key] !== "" && r[key] != null && <span>= {Math.round(Number(r[key])).toLocaleString("it-IT")}{pct}</span>}
                  </label>
                );
                return (
                  <div key={k} style={{ padding: "4px 0", borderBottom: "1px solid rgba(255,255,255,.05)" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ width: 74, fontSize: 12.5, fontWeight: 600 }}>{STAT_LABEL[k]}</span>
                      <span style={{ width: 52, fontSize: 11, color: "var(--text-faint)" }}>{b0 != null ? `${b0}${pct}` : ""}</span>
                      <select value={lvl} onChange={(e) => { const v = e.target.value; if (!v) setS(null); else if (v === "red") setS({ lvl: "red", min: r?.min ?? r?.acc ?? "" }); else setS({ lvl: "range", opt: r?.opt ?? r?.min ?? "", acc: r?.acc ?? r?.min ?? "" }); }}
                        style={{ fontSize: 12, width: 150, flex: "0 0 150px", padding: "2px 4px", color: lvl === "red" ? C.red : lvl === "range" ? C.green : undefined }}>
                        <option value="">libera</option>
                        <option value="red">obbligatoria (SPD)</option>
                        <option value="range">ottimale / accettabile</option>
                      </select>
                      {isLocked && <button onClick={unlock} title="Messo a mano: i ricalcoli dalla Siege non lo cambiano. Clic per farlo tornare automatico." style={{ background: "none", border: `1px solid ${C.gold}`, color: C.gold, borderRadius: 6, fontSize: 10.5, padding: "0 5px", cursor: "pointer" }}>🔒 a mano</button>}
                    </div>
                    {lvl && (
                      <div style={{ display: "flex", gap: "4px 12px", flexWrap: "wrap", marginTop: 4, paddingLeft: 12 }}>
                        {lvl === "red" && field("sug", C.green, "ottimale")}
                        {lvl === "red" && field("min", C.red, "accettabile (minimo)")}
                        {lvl === "range" && field("opt", C.green, "ottimale")}
                        {lvl === "range" && field("acc", C.yellow, "accettabile")}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        );
      })}
      {tuneNote && <div style={{ fontSize: 12.5, color: C.green, background: "rgba(79,220,143,.08)", border: "1px solid rgba(79,220,143,.35)", borderRadius: 8, padding: "6px 10px" }}>⚙ {tuneNote}</div>}
      {err && <div style={{ color: C.red, fontSize: 13 }}>{err}</div>}
      <div style={{ display: "flex", gap: 8, justifyContent: "flex-end", flexWrap: "wrap" }}>
        <button className="btn btn-ghost" onClick={auto} disabled={busy} title="Verde = la build migliore che ha vinto, giallo = la più bassa che ha vinto, rosso = la SPD minima delle vittorie">↻ Ricalcola dalla Siege</button>
        <button className="btn btn-ghost" onClick={onCancel} disabled={busy}>Annulla</button>
        <button className="btn btn-primary" onClick={save} disabled={busy}>{busy ? "…" : "Salva requisiti"}</button>
      </div>
    </div>
  );
}
