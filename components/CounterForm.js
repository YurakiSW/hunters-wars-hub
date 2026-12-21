"use client";
import { useState } from "react";
import MonsterPicker from "./MonsterPicker";
import { RUNE_SETS, SLOT2_OPTIONS, SLOT4_OPTIONS, SLOT6_OPTIONS, ARTIFACT_LEFT_OPTIONS, ARTIFACT_RIGHT_OPTIONS, RELIC_MAIN_STAT_OPTIONS, parseStatsString, serializeStatsSlots } from "../lib/gameData";

import VideoPreview from "./VideoPreview";
import Sticker from "./Sticker";
import { CounterTagPicker, normalizeTag } from "./CounterTag";

function emptyUnit() {
  return {
    name: "", lead: false, runes: "", stats: "", statsFlexible: false, statsMinText: "", artifactLeft: [], artifactRight: [], relicMainStat: "", notes: [""],
    combatStats: { hp: "", atk: "", def: "", spd: "", critRate: "", critDmg: "", resistance: "", accuracy: "" },
  };
}

// Ridimensiona a un lato massimo di 1600px e ricomprime in JPEG 75%,
// direttamente nel browser: niente immagini enormi salvate.
function compressImage(file, maxDim = 1600, quality = 0.75) {
  return new Promise((resolve, reject) => {
    const img = new Image();
    const reader = new FileReader();
    reader.onload = () => {
      img.onload = () => {
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const w = Math.round(img.width * scale);
        const h = Math.round(img.height * scale);
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d").drawImage(img, 0, 0, w, h);
        const dataUrl = canvas.toDataURL("image/jpeg", quality);
        resolve({ name: file.name, dataUrl });
      };
      img.onerror = reject;
      img.src = reader.result;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

// Fino a 3 set rune per mostro (le build reali sono sempre 2+2+2 oppure
// 4+2 — mai più di 3 set diversi in un unico piano rune da 6 pezzi).
function RunePicker({ value, onChange }) {
  const selected = (value || "").split("/").map((s) => s.trim()).filter(Boolean);
  function toggle(set) {
    if (selected.includes(set)) onChange(selected.filter((s) => s !== set).join(" / "));
    else if (selected.length < 3) onChange([...selected, set].join(" / "));
  }
  return (
    <div style={{ background: "var(--bg-soft)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: 8, maxHeight: 160, overflowY: "auto" }}>
      {RUNE_SETS.map((s) => {
        const idx = selected.indexOf(s);
        return (
          <label key={s} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "3px 0", cursor: "pointer" }}>
            <input type="checkbox" checked={idx >= 0} disabled={idx < 0 && selected.length >= 3} onChange={() => toggle(s)} />
            {idx >= 0 && <span className="f-mono" style={{ color: "var(--violet)", fontSize: 10 }}>{idx + 1}</span>}
            {s}
          </label>
        );
      })}
    </div>
  );
}

function StatSelect({ value, onChange }) {
  const slots = parseStatsString(value);
  function toggle(slotIdx, opt) {
    const next = slots.map((arr) => [...arr]);
    const pos = next[slotIdx].indexOf(opt);
    if (pos >= 0) next[slotIdx].splice(pos, 1);
    else next[slotIdx].push(opt);
    onChange(serializeStatsSlots(next));
  }
  const cols = [
    ["Slot 2", SLOT2_OPTIONS],
    ["Slot 4", SLOT4_OPTIONS],
    ["Slot 6", SLOT6_OPTIONS],
  ];
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {cols.map(([label, opts], i) => (
        <div key={label} style={{ background: "var(--bg-soft)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: 8, minWidth: 128 }}>
          <div style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 4 }}>{label} (min. 1)</div>
          {opts.map((o) => (
            <label key={o} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "2px 0", cursor: "pointer" }}>
              <input type="checkbox" checked={slots[i].includes(o)} onChange={() => toggle(i, o)} />
              {o}
            </label>
          ))}
        </div>
      ))}
    </div>
  );
}

function ArtifactPicker({ value, onChange, options }) {
  const toggle = (s) => {
    if (value.includes(s)) onChange(value.filter((v) => v !== s));
    else if (value.length < 6) onChange([...value, s]);
  };
  return (
    <div style={{ background: "var(--bg-soft)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: 8, maxHeight: 160, overflowY: "auto" }}>
      {options.map((o) => {
        const idx = value.indexOf(o);
        return (
          <label key={o} style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 12, padding: "3px 0", cursor: "pointer" }}>
            <input type="checkbox" checked={idx >= 0} disabled={idx < 0 && value.length >= 6} onChange={() => toggle(o)} />
            {idx >= 0 && <span className="f-mono" style={{ color: "var(--violet)", fontSize: 10 }}>{idx + 1}</span>}
            {o}
          </label>
        );
      })}
    </div>
  );
}

export default function CounterForm({ defMonsters = [], initial, isEdit, onSubmit, onCancel, noApprovalFlow = false, submitLabel, initialTag }) {
  const [units, setUnits] = useState(initial?.units?.map((u) => ({ ...u })) || [emptyUnit(), emptyUnit(), emptyUnit()]);
  const [turnOrder, setTurnOrder] = useState(initial?.turnOrder || []);
  const [focus, setFocus] = useState(initial?.focus || []);
  const [strategy, setStrategy] = useState(initial?.strategy || "");
  const [warning, setWarning] = useState(initial?.warning || "");
  const [tag, setTag] = useState(initialTag ? normalizeTag(initialTag) : isEdit ? normalizeTag(initial?.tag) : "main"); // nuovo counter (anche da modello): MAIN COUNTER di default
  const [video, setVideo] = useState(initial?.video || "");
  const [images, setImages] = useState(initial?.images || []);
  const [compressing, setCompressing] = useState(false);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const unitNames = units.slice(0, 3).map((u) => u.name.trim()).filter(Boolean);

  function setUnit(i, patch) {
    setUnits((prev) => prev.map((u, idx) => (idx === i ? { ...u, ...patch } : u)));
  }
  // Il leader è uno solo per definizione — impostarne uno nuovo toglie
  // sempre la spunta agli altri (era un checkbox indipendente prima, e si
  // poteva finire con 2 "lead" contemporaneamente: il sito prendeva sempre
  // il primo trovato, ignorando quello appena scelto).
  function setLead(i) {
    setUnits((prev) => prev.map((u, idx) => ({ ...u, lead: idx === i })));
  }
  function addVariant() {
    if (units.length < 4) setUnits((prev) => [...prev, emptyUnit()]);
  }

  async function handleImageFiles(fileList) {
    setCompressing(true);
    const remaining = 6 - images.length;
    const files = Array.from(fileList).slice(0, Math.max(0, remaining));
    const results = await Promise.all(files.map((f) => compressImage(f).catch(() => null)));
    setImages((prev) => [...prev, ...results.filter(Boolean)]);
    setCompressing(false);
  }

  async function submit() {
    setLoading(true);
    setError("");
    // Per convenzione (usata anche da Deck Build e dal picker "Da usare
    // contro") il leader è SEMPRE la prima unità in ordine di salvataggio,
    // non solo quella con lead:true — riordino qui prima di inviare, così
    // vale sempre, non solo quando qualcuno ricorda di controllarlo a
    // mano. Tocca solo le prime 3 (la squadra vera); il 4° slot
    // "variante" resta sempre in fondo. Se nessuna unità ha il Lead
    // spuntato, l'ordine resta quello com'è (nessun leader da mettere avanti).
    const mainThree = units.slice(0, 3);
    const rest = units.slice(3);
    const leadIdx = mainThree.findIndex((u) => u.lead);
    const orderedUnits = leadIdx > 0
      ? [...[mainThree[leadIdx]], ...mainThree.filter((_, i) => i !== leadIdx), ...rest]
      : units;
    const cleanedUnits = orderedUnits.map((u) => {
      if (!u.combatStats) return u;
      const cs = {};
      let anyFilled = false;
      for (const key of ["hp", "atk", "def", "spd", "critRate", "critDmg", "resistance", "accuracy"]) {
        const raw = u.combatStats[key];
        if (raw === "" || raw === null || raw === undefined) { cs[key] = null; continue; }
        cs[key] = Number(raw);
        anyFilled = true;
      }
      return { ...u, combatStats: anyFilled ? cs : null };
    });
    const payload = { units: cleanedUnits, turnOrder, focus, strategy, warning, video, images, tag };
    const res = await onSubmit(payload);
    setLoading(false);
    if (res?.error) setError(res.error);
  }

  return (
    <div>
      <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 16 }}>
        I campi con <span style={{ color: "var(--red)" }}>*</span> sono obbligatori.
        {!noApprovalFlow && ` Il counter ${isEdit ? "torna" : "entra"} in coda "in attesa" per l'approvazione.`}
      </p>

      <div className="section-label">Squadra</div>
      {units.map((u, i) => (
        <div key={i} style={{ background: "var(--bg-soft)", border: i === 3 ? "1px dashed var(--gold)" : "1px solid var(--border-soft)", borderRadius: 10, padding: 12, marginBottom: 10 }}>
          <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
            <span className="f-display" style={{ fontSize: 13.5 }}>{i === 3 ? "Alternativa al Mostro 3" : `Mostro ${i + 1}`}</span>
            {i < 3 ? (
              <label className="f-mono" style={{ fontSize: 11, display: "flex", gap: 4, alignItems: "center" }}>
                <input type="checkbox" checked={u.lead} onChange={() => setLead(i)} /> Lead
              </label>
            ) : (
              <button className="btn btn-ghost" style={{ fontSize: 11, padding: "2px 8px" }} onClick={() => setUnits((prev) => prev.slice(0, 3))}>✕ Rimuovi alternativa</button>
            )}
          </div>
          {i === 3 && (
            <p style={{ color: "var(--text-faint)", fontSize: 11, marginTop: -4, marginBottom: 10 }}>
              Stesso ruolo del Mostro 3, ma con la sua build — non conta come 4° mostro, resta lo stesso counter.
            </p>
          )}
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>Nome mostro <span style={{ color: "var(--red)" }}>*</span></div>
            <MonsterPicker value={u.name} onChange={(v) => setUnit(i, { name: v })} placeholder="Nome mostro" />
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>
              Rune (fino a 3 set — es. 2+2+2 o 4+2){" "}
              <span style={{ color: "var(--text-faint)", fontWeight: 400 }}>— facoltativo</span>
            </div>
            <RunePicker value={u.runes} onChange={(v) => setUnit(i, { runes: v })} />
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>Priorità statistiche</div>
            <label className="f-mono" style={{ display: "flex", alignItems: "center", gap: 6, fontSize: 11.5, color: "var(--text-muted)", marginBottom: 8, cursor: "pointer" }}>
              <input
                type="checkbox"
                checked={u.statsFlexible}
                onChange={(e) => setUnit(i, { statsFlexible: e.target.checked, stats: "", statsMinText: "" })}
              />
              Usa il set che preferisci purché tu raggiunga le stat indicate
            </label>
            {u.statsFlexible ? (
              <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                <span className="f-mono" style={{ color: "var(--gold)", fontWeight: 700 }}>+</span>
                <input
                  value={u.statsMinText}
                  onChange={(e) => setUnit(i, { statsMinText: e.target.value })}
                  placeholder="es. 250 SPD, 80% CR, 200% CD"
                />
              </div>
            ) : (
              <StatSelect value={u.stats} onChange={(v) => setUnit(i, { stats: v })} />
            )}
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
            <div>
              <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>Artefatto Attributo (sx) <span style={{ color: "var(--red)" }}>*</span></div>
              <ArtifactPicker value={u.artifactLeft} onChange={(v) => setUnit(i, { artifactLeft: v })} options={ARTIFACT_LEFT_OPTIONS} />
            </div>
            <div>
              <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>Artefatto Tipo (dx) <span style={{ color: "var(--red)" }}>*</span></div>
              <ArtifactPicker value={u.artifactRight} onChange={(v) => setUnit(i, { artifactRight: v })} options={ARTIFACT_RIGHT_OPTIONS} />
            </div>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>Relic — main stat (facoltativo)</div>
            <select
              value={u.relicMainStat || ""}
              onChange={(e) => setUnit(i, { relicMainStat: e.target.value })}
              style={{ width: 140 }}
            >
              <option value="">Nessuna / sconosciuta</option>
              {RELIC_MAIN_STAT_OPTIONS.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </div>
          <div style={{ marginBottom: 10 }}>
            <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>Combat Stats (facoltativo)</div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(4, 1fr)", gap: 8 }}>
              {[
                ["hp", "HP"], ["atk", "ATK"], ["def", "DEF"], ["spd", "SPD"],
                ["critRate", "CRI Rate"], ["critDmg", "CRI Dmg"], ["resistance", "Resistance"], ["accuracy", "Accuracy"],
              ].map(([key, label]) => (
                <div key={key}>
                  <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 2 }}>{label}</div>
                  <input
                    type="number"
                    value={u.combatStats?.[key] ?? ""}
                    onChange={(e) => setUnit(i, { combatStats: { ...(u.combatStats || {}), [key]: e.target.value } })}
                    style={{ width: "100%" }}
                  />
                </div>
              ))}
            </div>
          </div>
          <div>
            <div style={{ fontSize: 11, marginBottom: 4, color: "var(--text-muted)" }}>Note</div>
            <textarea rows={2} value={u.notes[0] || ""} onChange={(e) => setUnit(i, { notes: [e.target.value] })} />
          </div>
        </div>
      ))}
      {units.length < 4 && (
        <button className="btn btn-ghost" onClick={addVariant} style={{ marginBottom: 16 }}>+ Aggiungi variante al terzo mostro</button>
      )}

      <div className="section-label" style={{ marginTop: 16 }}>Ordine turni — SPD tuning <span style={{ color: "var(--red)" }}>*</span></div>
      <p style={{ color: "var(--text-faint)", fontSize: 11.5, marginTop: -4, marginBottom: 8 }}>
        Seleziona i 3 mostri della squadra nell'ordine in cui agiscono davvero in game (dal più veloce al più lento).
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {unitNames.map((_, i) => (
          <select
            key={i}
            value={turnOrder[i] || ""}
            onChange={(e) => {
              const val = e.target.value;
              setTurnOrder((prev) => {
                const n = [...prev];
                // Se quel mostro era già in un altro turno, scambia le
                // posizioni invece di bloccare la scelta — così si può
                // sempre cambiare l'ordine, anche a scelte già fatte.
                const otherIndex = n.findIndex((x, j) => x === val && j !== i);
                if (otherIndex !== -1) n[otherIndex] = n[i] || "";
                n[i] = val;
                return n;
              });
            }}
            style={{ width: 140 }}
          >
            <option value="">Turno {i + 1}</option>
            {unitNames.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        ))}
      </div>

      {defMonsters.length > 0 && (
      <>
      <div className="section-label">Focus priority (bersagli sulla difesa)</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 16 }}>
        {defMonsters.map((_, i) => (
          <select
            key={i}
            value={focus[i] || ""}
            onChange={(e) => {
              const val = e.target.value;
              setFocus((prev) => {
                const n = [...prev];
                const otherIndex = n.findIndex((x, j) => x === val && j !== i);
                if (otherIndex !== -1) n[otherIndex] = n[i] || "";
                n[i] = val;
                return n;
              });
            }}
            style={{ width: 140 }}
          >
            <option value="">Priorità {i + 1}</option>
            {defMonsters.map((n) => <option key={n} value={n}>{n}</option>)}
          </select>
        ))}
      </div>
      </>
      )}

      <label style={{ display: "block", marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, marginBottom: 5, fontWeight: 600 }}>Strategia</div>
        <textarea rows={4} value={strategy} onChange={(e) => setStrategy(e.target.value)} />
      </label>
      <div style={{ marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, marginBottom: 5, fontWeight: 600 }}>Tipo di counter</div>
        <CounterTagPicker value={tag} onChange={setTag} />
        <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 4 }}>
          Se non scegli niente è un MAIN COUNTER. Si può cambiare anche dopo.
        </div>
      </div>
      <label style={{ display: "block", marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, marginBottom: 5, fontWeight: 600 }}>Avvertenze (facoltativo)</div>
        <input value={warning} onChange={(e) => setWarning(e.target.value)} />
      </label>
      <label style={{ display: "block", marginBottom: 12 }}>
        <div style={{ fontSize: 12.5, marginBottom: 5, fontWeight: 600 }}>Immagini (facoltativo, max 6)</div>
        <label
          style={{
            display: "block", border: "1.5px dashed var(--border)", borderRadius: 8, padding: "14px 12px",
            textAlign: "center", cursor: images.length >= 6 ? "not-allowed" : "pointer", color: "var(--text-muted)", fontSize: 12.5,
            background: "var(--bg-soft)", opacity: images.length >= 6 ? 0.5 : 1,
          }}
        >
          {compressing ? "⏳ Comprimo le immagini..." : images.length >= 6 ? "Limite di 6 immagini raggiunto" : `📎 Clicca per allegare immagini (${images.length}/6)`}
          <input
            type="file" accept="image/*" multiple disabled={images.length >= 6}
            style={{ display: "none" }}
            onChange={(e) => e.target.files?.length && handleImageFiles(e.target.files)}
          />
        </label>
        {images.length > 0 && (
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, marginTop: 8 }}>
            {images.map((img, i) => (
              <div key={i} style={{ position: "relative" }}>
                <img src={img.dataUrl} alt={img.name} style={{ width: 60, height: 60, objectFit: "cover", borderRadius: 8, border: "1px solid var(--border-soft)" }} />
                <span
                  onClick={() => setImages((prev) => prev.filter((_, idx) => idx !== i))}
                  style={{ position: "absolute", top: -6, right: -6, background: "var(--red)", color: "#fff", borderRadius: "50%", width: 18, height: 18, display: "flex", alignItems: "center", justifyContent: "center", fontSize: 11, cursor: "pointer" }}
                >
                  ✕
                </span>
              </div>
            ))}
          </div>
        )}
        <p style={{ color: "var(--text-faint)", fontSize: 11, marginTop: 4 }}>Vengono ridimensionate e compresse automaticamente prima di essere allegate.</p>
      </label>
      <label style={{ display: "block", marginBottom: 16 }}>
        <div style={{ fontSize: 12.5, marginBottom: 5, fontWeight: 600 }}>Link video (facoltativo)</div>
        <input value={video} onChange={(e) => setVideo(e.target.value)} placeholder="https://youtube.com/..." />
        <VideoPreview url={video} />
      </label>

      {error && (
        <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 12 }}>
          <Sticker name="nonoScioccato" size={52} style={{ flexShrink: 0 }} />
          <p style={{ color: "var(--red)", fontSize: 13, margin: 0 }}>{error}</p>
        </div>
      )}
      <div style={{ display: "flex", gap: 8 }}>
        <button className="btn btn-primary" onClick={submit} disabled={loading}>{submitLabel || (isEdit ? "Salva modifiche" : "Invia per approvazione")}</button>
        <button className="btn btn-ghost" onClick={onCancel}>Annulla</button>
      </div>
    </div>
  );
}
