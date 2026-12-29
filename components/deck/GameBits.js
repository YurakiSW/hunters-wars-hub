"use client";
// Pezzi grafici "come in gioco" per la pagina ATK Deck (brief Preset Siege,
// Flora 29/12/2026): mostro con cornice/stelle/attributo, esagono delle 6
// rune, icone dei set, pannello statistiche con i colori dei requisiti.
import { useEffect, useState } from "react";
import MonsterCrest, { getMonsterList } from "../MonsterCrest";
import { normalizeMonsterName } from "../../lib/textUtils";
import {
  STAT_GROUP_1, STAT_GROUP_2, STAT_LABEL, STAT_PCT, MAIN_SHORT, setIcon, setsLabel, DEFAULT_BASE,
} from "../../lib/presetReq";

export const C = {
  red: "#ff5a5f",
  green: "#4fdc8f",
  yellow: "#ffd24a",
  white: "#f3eefb",
  panel: "linear-gradient(180deg, #2a2038 0%, #1c1528 100%)",
  gold: "#d3a94f",
};

// Indice mostri (stessa cache di MonsterCrest: una richiesta per pagina).
export function useMonsterIndex() {
  const [idx, setIdx] = useState(null);
  useEffect(() => {
    let alive = true;
    getMonsterList().then((list) => {
      if (!alive) return;
      const byName = new Map();
      const byComId = new Map();
      for (const m of list || []) {
        byName.set(normalizeMonsterName(m.name), m);
        if (m.com2usId != null) byComId.set(m.com2usId, m);
      }
      // nomignoli di gilda -> stesso mostro
      for (const m of list || []) if (m.isAlias && m.officialName) {
        const off = byName.get(normalizeMonsterName(m.officialName));
        if (off) byName.set(normalizeMonsterName(m.name), off);
      }
      setIdx({ byName, byComId, list: list || [] });
    });
    return () => { alive = false; };
  }, []);
  return idx;
}
export function monsterOf(idx, name) {
  if (!idx || !name) return null;
  const n = normalizeMonsterName(name);
  return idx.byName.get(n) || idx.byName.get(normalizeMonsterName(String(name).replace(/ \(ID \d+\)$/, ""))) || null;
}

const ELEMENT_ICON = { fire: "/game/fire.png", water: "/game/water.png", wind: "/game/wind.png", light: "/game/light.png", dark: "/game/dark.png" };

// Icona del mostro come nella schermata di gioco: cornice dorata, 6 stelle,
// attributo in alto a sinistra, LEAD sul leader.
export function GameMonster({ name, size = 64, lead = false, idx, showName = false, dim = false }) {
  const m = monsterOf(idx, name);
  const el = String(m?.element || "").toLowerCase();
  const star = m?.awaken >= 2 ? "/game/star-awakened2.png" : "/game/star-awakened.png";
  const starSize = Math.max(7, Math.round(size * 0.15));
  return (
    <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 3, width: size + 6, opacity: dim ? 0.45 : 1 }} title={name}>
      <div style={{ position: "relative", width: size + 6, height: size + 6, padding: 3, borderRadius: Math.round(size * 0.16), background: lead ? "linear-gradient(135deg,#ffe08a,#b8862e 55%,#ffe7a3)" : "linear-gradient(135deg,#8b7aa8,#463a5c 55%,#a796c4)", boxShadow: lead ? "0 0 0 1px #3d2f14, 0 2px 8px rgba(211,169,79,.35)" : "0 0 0 1px #1a1424" }}>
        <MonsterCrest name={name} size={size} square />
        <div style={{ position: "absolute", top: 1, left: "50%", transform: "translateX(-50%)", display: "flex", gap: 0, pointerEvents: "none" }}>
          {Array.from({ length: 6 }).map((_, i) => <img key={i} src={star} alt="" style={{ width: starSize, height: starSize, marginLeft: i ? -Math.round(starSize * 0.22) : 0, filter: "drop-shadow(0 1px 1px rgba(0,0,0,.8))" }} />)}
        </div>
        {ELEMENT_ICON[el] && (
          <img src={ELEMENT_ICON[el]} alt={el} style={{ position: "absolute", left: -2, bottom: -2, width: Math.round(size * 0.32), height: Math.round(size * 0.32), filter: "drop-shadow(0 1px 2px rgba(0,0,0,.8))" }} />
        )}
        {lead && (
          <span style={{ position: "absolute", top: -9, right: -8, background: "linear-gradient(180deg,#ffe08a,#c08a2a)", color: "#2a1a05", fontWeight: 900, fontSize: Math.max(8, Math.round(size * 0.15)), letterSpacing: 0.5, padding: "1px 4px", borderRadius: 4, border: "1px solid #3d2f14", boxShadow: "0 1px 3px rgba(0,0,0,.6)" }}>LEAD</span>
        )}
      </div>
      {showName && <span style={{ fontSize: Math.max(10, Math.round(size * 0.18)), fontWeight: 700, textAlign: "center", lineHeight: 1.15, maxWidth: size + 20, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{name}</span>}
    </div>
  );
}

export function SetIcon({ name, size = 18 }) {
  if (!name) return null;
  return <img src={setIcon(name)} alt={name} title={name} style={{ width: size, height: size, filter: "drop-shadow(0 0 2px rgba(255,255,255,.35))" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />;
}
export function SetChip({ sets, size = 16, color, label = true }) {
  const list = sets || [];
  return (
    <span style={{ display: "inline-flex", alignItems: "center", gap: 4, flexWrap: "wrap" }}>
      {list.length ? list.map((s, i) => (
        <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 2 }}>
          {i > 0 && <span style={{ color: "var(--text-faint)", fontSize: size * 0.7 }}>+</span>}
          <SetIcon name={s} size={size} />
          {label && <span style={{ fontSize: size * 0.72, fontWeight: 700, color: color || "var(--text)" }}>{s}</span>}
        </span>
      )) : <span style={{ fontSize: size * 0.72, color: "var(--text-faint)" }}>Set libero</span>}
    </span>
  );
}

// Esagono delle 6 rune: slot 1 in alto, poi in senso orario.
// runes: [{ slot, set, main, color }] (main solo per 2/4/6)
const HEX_POS = { 1: [0, -1], 2: [0.866, -0.5], 3: [0.866, 0.5], 4: [0, 1], 5: [-0.866, 0.5], 6: [-0.866, -0.5] };
export function RuneHex({ runes = [], size = 150, sets, onSlot, selected }) {
  const R = size * 0.335;
  const cell = size * 0.34;
  const bySlot = Object.fromEntries((runes || []).map((r) => [r.slot, r]));
  return (
    <div style={{ position: "relative", width: size, height: size, flexShrink: 0 }}>
      <div style={{ position: "absolute", inset: size * 0.3, borderRadius: "50%", background: "radial-gradient(circle, rgba(211,169,79,.18), transparent 70%)" }} />
      {[1, 2, 3, 4, 5, 6].map((slot) => {
        const r = bySlot[slot] || {};
        const [dx, dy] = HEX_POS[slot];
        const vertical = slot === 1 || slot === 4;
        const w = vertical ? cell * 0.84 : cell, h = vertical ? cell : cell * 0.76;
        const x = size / 2 + dx * R - w / 2, y = size / 2 + dy * R - h / 2;
        const main = r.main ? MAIN_SHORT[r.main] || r.main : null;
        const isSel = selected === slot;
        return (
          <div key={slot} onClick={onSlot ? () => onSlot(slot) : undefined} style={{ position: "absolute", left: x, top: y, width: w, height: h, cursor: onSlot ? "pointer" : "default" }} title={`Slot ${slot}${r.set ? ` · ${r.set}` : ""}${r.main ? ` · ${r.main}` : ""}`}>
            <img src={`/runes/rune${slot}.png`} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", filter: isSel ? "drop-shadow(0 0 4px #ffd24a) brightness(1.3)" : r.set ? "brightness(1.05)" : "brightness(.6) grayscale(.6)" }} />
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0 }}>
              {r.set ? <SetIcon name={r.set} size={Math.round(cell * (main ? 0.42 : 0.5))} /> : <span style={{ fontSize: cell * 0.26, color: "rgba(255,255,255,.55)", fontWeight: 800 }}>{slot}</span>}
              {main && <span style={{ fontSize: Math.max(8, cell * 0.2), fontWeight: 900, color: r.color || "#fff", textShadow: "0 1px 2px #000, 0 0 3px #000", lineHeight: 1, marginTop: 1, whiteSpace: "nowrap" }}>{main}</span>}
            </div>
          </div>
        );
      })}
    </div>
  );
}

// Disposizione dei set sulle 6 rune per la guida: i set da 4 in 4 slot,
// gli altri a coppie; il resto vuoto (set libero).
export function runesForSets(sets, main) {
  const order = [];
  for (const s of sets || []) for (let i = 0; i < (["Swift", "Fatal", "Despair", "Vampire", "Violent", "Rage"].includes(s) ? 4 : 2); i++) order.push(s);
  // in gioco i 4 pezzi stanno di solito su 1-2-5-6? qui basta che si veda il set:
  // 4 pezzi su 2,4,6,1 e 2 pezzi su 3,5 così le main stat restano leggibili
  const slots = [2, 4, 6, 1, 3, 5];
  const out = [];
  slots.forEach((slot, i) => out.push({ slot, set: order[i] || null, main: main?.[slot] || null }));
  return out;
}

// Colore e testo del bonus di una statistica, per una versione.
export function reqFor(reqUnit, key, version) {
  const r = reqUnit?.stats?.[key];
  if (!r) return null;
  if (r.lvl === "red") return { value: r.min, color: C.red, kind: "red" };
  return version === "acc" ? { value: r.acc, color: C.yellow, kind: "acc" } : { value: r.opt, color: C.green, kind: "opt" };
}

function fmtVal(key, v) {
  if (v == null || !Number.isFinite(v)) return "—";
  const n = Math.round(v);
  return STAT_PCT[key] ? `${n}%` : n.toLocaleString("it-IT");
}

// Pannello statistiche: nome e base in bianco, bonus colorato solo se richiesto.
// mode "req": mostra i requisiti di `version`; mode "value": mostra `values`
// (es. il runaggio trovato dal JSON) colorando come il requisito che rispetta.
export function StatPanel({ reqUnit, version = "opt", base, values, renderInput, compact = false, extra }) {
  const row = (key) => {
    const b = base?.[key] ?? DEFAULT_BASE[key] ?? null;
    const rq = reqFor(reqUnit, key, version);
    let bonus = null, color = C.white;
    if (values) {
      const v = values[key];
      if (v != null) bonus = b != null ? v - b : v;
      const r = reqUnit?.stats?.[key];
      if (r && v != null) {
        if (r.lvl === "red") color = v >= r.min ? C.red : "#8a8a8a";
        else color = v >= r.opt ? C.green : v >= r.acc ? C.yellow : "#ff8a8a";
      } else color = "var(--text-muted)";
    } else if (rq) {
      bonus = b != null ? rq.value - b : rq.value;
      color = rq.color;
    }
    const showBonus = values ? values[key] != null && (bonus == null || Math.round(bonus) !== 0 || !!reqUnit?.stats?.[key]) : !!rq;
    return (
      <div key={key} style={{ display: "grid", gridTemplateColumns: compact ? "60px 1fr" : "74px 1fr", alignItems: "center", gap: 4, minHeight: compact ? 18 : 22 }}>
        <span style={{ fontSize: compact ? 11 : 12.5, color: C.white, fontWeight: 600, whiteSpace: "nowrap" }}>{STAT_LABEL[key]}</span>
        <span style={{ fontSize: compact ? 11.5 : 13, whiteSpace: "nowrap", display: "flex", alignItems: "center", gap: 5, fontVariantNumeric: "tabular-nums" }}>
          <span style={{ color: C.white, minWidth: compact ? 34 : 46, textAlign: "right" }}>{b != null ? fmtVal(key, b) : ""}</span>
          {renderInput ? renderInput(key, rq) : showBonus && bonus != null && (
            <span style={{ color, fontWeight: 800 }}>{b != null ? (bonus >= 0 ? "+" : "−") : ""}{fmtVal(key, Math.abs(bonus))}</span>
          )}
        </span>
      </div>
    );
  };
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: compact ? 1 : 2, minWidth: compact ? 0 : 170, flex: compact ? "1 1 auto" : undefined }}>
      {STAT_GROUP_1.map(row)}
      <div style={{ height: compact ? 5 : 8 }} />
      {STAT_GROUP_2.map(row)}
      {extra}
    </div>
  );
}

export function Legend({ compact = false }) {
  const item = (color, label, title) => (
    <span title={title} style={{ display: "inline-flex", alignItems: "center", gap: 5, fontSize: compact ? 11 : 12 }}>
      <span style={{ width: 11, height: 11, borderRadius: 3, background: color, boxShadow: "0 0 0 1px rgba(0,0,0,.4)" }} />{label}
    </span>
  );
  return (
    <div style={{ display: "flex", gap: compact ? 10 : 16, flexWrap: "wrap", alignItems: "center" }}>
      {item(C.red, "Obbligatorio", "Senza questo valore il deck non serve")}
      {item(C.green, "Ottimale", "Il valore a cui puntare. Qui il verde vuol dire ottimale, non “bonus rune” come in gioco")}
      {item(C.yellow, "Accettabile (sotto: non buildare)", "Il minimo con cui il deck funziona ancora")}
      {item(C.white, "Valore base, nessun requisito", "Statistica libera")}
    </div>
  );
}

export function GamePanel({ title, titleColor, children, style }) {
  return (
    <div style={{ background: C.panel, border: `1.5px solid ${C.gold}`, borderRadius: 12, padding: "10px 12px 12px", boxShadow: "inset 0 1px 0 rgba(255,255,255,.06), 0 4px 14px rgba(0,0,0,.35)", ...style }}>
      {title && <div style={{ textAlign: "center", fontWeight: 800, fontSize: 13.5, color: titleColor || C.gold, marginBottom: 8, letterSpacing: 0.3 }}>{title}</div>}
      {children}
    </div>
  );
}

export { setsLabel, fmtVal };
