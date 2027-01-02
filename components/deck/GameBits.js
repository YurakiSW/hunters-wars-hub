"use client";
// Pezzi grafici "come in gioco" per la pagina ATK Deck (brief Preset Siege,
// Flora 29/12/2026): mostro con cornice/stelle/attributo, esagono delle 6
// rune, icone dei set, pannello statistiche con i colori dei requisiti.
import { useEffect, useState } from "react";
import MonsterCrest, { getMonsterList } from "../MonsterCrest";
import { normalizeMonsterName } from "../../lib/textUtils";
import {
  STAT_GROUP_1, STAT_GROUP_2, STAT_LABEL, STAT_PCT, MAIN_SHORT, setIcon, DEFAULT_BASE,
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

// Tutti gli id di gioco di un mostro: quello del nome e la sua versione collab/normale.
export function comIdsOf(idx, pairs, name) {
  const n = normalizeMonsterName(name), ids = new Set();
  const m = monsterOf(idx, name);
  if (m?.com2usId != null) ids.add(m.com2usId);
  const pair = pairs.find((p) => normalizeMonsterName(p.canonical) === n || p.alts.some((a) => normalizeMonsterName(a) === n));
  if (pair) for (const nm of [pair.canonical, ...pair.alts]) { const mm = monsterOf(idx, nm); if (mm?.com2usId != null) ids.add(mm.com2usId); }
  return [...ids];
}

// Icona del mostro come nella schermata di gioco: cornice dorata, 6 stelle,
// attributo in alto a sinistra, LEAD sul leader.
export function GameMonster({ name, size = 64, lead = false, showName = false, dim = false }) {
  // La cornice ora la disegna MonsterCrest su tutto il sito: qui solo il nome sotto.
  return (
    <div style={{ display: "inline-flex", flexDirection: "column", alignItems: "center", gap: 3, width: size + 6, opacity: dim ? 0.45 : 1 }} title={name}>
      <MonsterCrest name={name} size={size + 6} lead={lead} />
      {showName && <span style={{ fontSize: Math.max(10, Math.round(size * 0.18)), fontWeight: 700, textAlign: "center", lineHeight: 1.15, maxWidth: size + 20, overflow: "hidden", textOverflow: "ellipsis", display: "-webkit-box", WebkitLineClamp: 2, WebkitBoxOrient: "vertical" }}>{name}</span>}
    </div>
  );
}

// Simboli arancioni su pietra grigia, come in gioco (Nicola/Flora, 2/1/2027): il colore è nei file di public/runes.
export function SetIcon({ name, size = 18 }) {
  if (!name) return null;
  return <img src={setIcon(name)} alt={name} title={name} style={{ width: size, height: size, filter: "drop-shadow(0 1px 1px rgba(0,0,0,.5))" }} onError={(e) => { e.currentTarget.style.display = "none"; }} />;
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
export function RuneHex({ runes = [], size = 150, onSlot, selected }) {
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
          <div key={slot} {...(onSlot ? { role: "button", tabIndex: 0, "aria-pressed": isSel, "aria-label": `Runa ${slot}`, onKeyDown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); onSlot(slot); } } } : {})} onClick={onSlot ? () => onSlot(slot) : undefined} style={{ position: "absolute", left: x, top: y, width: w, height: h, cursor: onSlot ? "pointer" : "default" }} title={`Slot ${slot}${r.set ? ` · ${r.set}` : ""}${r.main ? ` · ${r.main}` : ""}`}>
            <img src={`/runes/rune${slot}.png`} alt="" style={{ position: "absolute", inset: 0, width: "100%", height: "100%", filter: isSel ? "drop-shadow(0 0 4px #ffd24a) brightness(1.3)" : r.set ? "brightness(1.05)" : "brightness(.6) grayscale(.6)" }} />
            <div style={{ position: "absolute", inset: 0, display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", gap: 0 }}>
              {r.set ? <SetIcon name={r.set} size={Math.round(cell * (main ? 0.42 : 0.5))} /> : <span style={{ fontSize: cell * 0.26, color: "rgba(255,255,255,.55)", fontWeight: 800 }}>{slot}</span>}
              {main && <span style={{ fontSize: Math.max(8, cell * 0.2), fontWeight: 900, color: r.color || "#fff", textShadow: "0 1px 2px #000, 0 0 3px #000", lineHeight: 1, marginTop: 1, whiteSpace: "nowrap" }}>{main}</span>}
            </div>
            {r.done && <span aria-label="già addosso" style={{ position: "absolute", right: -1, top: -2, fontSize: Math.max(9, cell * 0.28), fontWeight: 900, color: C.green, textShadow: "0 0 3px #000, 0 0 3px #000", lineHeight: 1 }}>✓</span>}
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
function reqFor(reqUnit, key, version) {
  const r = reqUnit?.stats?.[key];
  if (!r) return null;
  // SPD: nell'ottimale si mostra la suggerita, nell'accettabile il minimo (Flora, 29/12/2026)
  if (r.lvl === "red") return { value: version === "opt" && r.sug != null ? r.sug : r.min, color: C.red, kind: "red" };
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
// totals: statistiche di cui scrivere anche la somma ("101 +222 = 323").
export function StatPanel({ reqUnit, version = "opt", base, values, renderInput, compact = false, extra, plainColor, totals = [] }) {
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
      } else color = plainColor || "var(--text-muted)";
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
          {renderInput ? renderInput(key, rq) : showBonus && bonus != null && (<>
            <span style={{ color, fontWeight: 800 }}>{b != null ? (bonus >= 0 ? "+" : "−") : ""}{fmtVal(key, Math.abs(bonus))}{!values && reqUnit?.stats?.[key]?.locked ? <span title="Soglia decisa a mano dalla gilda" style={{ fontSize: "0.75em", marginLeft: 3 }}>🔒</span> : null}</span>
            {totals.includes(key) && values?.[key] != null && b != null && <b style={{ color: C.white }}>= {fmtVal(key, values[key])}</b>}
          </>)}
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

// gold: bordo dorato. Sui mostri è solo del leader (Flora, 2/1/2027).
export function GamePanel({ title, titleColor, children, style, gold = true }) {
  return (
    <div style={{ background: C.panel, border: `1.5px solid ${gold ? C.gold : "var(--border)"}`, borderRadius: 12, padding: "10px 12px 12px", boxShadow: "inset 0 1px 0 rgba(255,255,255,.06), 0 4px 14px rgba(0,0,0,.35)", ...style }}>
      {title && <div style={{ textAlign: "center", fontWeight: 800, fontSize: 13.5, color: titleColor || C.gold, marginBottom: 8, letterSpacing: 0.3 }}>{title}</div>}
      {children}
    </div>
  );
}

// Artefatti e relic del deck, sempre sotto al runaggio (Flora, 29/12/2026).
export function ArtifactsStrip({ u }) {
  const left = u.artifactLeft || [], right = u.artifactRight || [];
  const showL = left.length > 0 || u.artifactLeftMainStat, showR = right.length > 0 || u.artifactRightMainStat;
  if (!showL && !showR && !u.relicMainStat) return null;
  const box = (title, main, list) => (
    <div style={{ flex: "1 1 200px", minWidth: 0, background: "rgba(0,0,0,.22)", border: "1px solid rgba(211,169,79,.35)", borderRadius: 10, padding: "6px 10px" }}>
      <div style={{ fontSize: 11.5, fontWeight: 800, color: C.gold, marginBottom: 2 }}>{title}{main ? <span style={{ color: "var(--text)", fontWeight: 700 }}> · {main}</span> : null}</div>
      {list.length > 0 && <ol style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, color: "var(--text-muted)" }}>
        {list.map((a, i) => <li key={i}>{a}</li>)}
      </ol>}
    </div>
  );
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "stretch" }}>
      {showL && box("Artefatto Attributo", u.artifactLeftMainStat, left)}
      {showR && box("Artefatto Tipo", u.artifactRightMainStat, right)}
      {u.relicMainStat && (
        <div style={{ flex: "0 1 auto", background: "rgba(0,0,0,.22)", border: "1px solid rgba(211,169,79,.35)", borderRadius: 10, padding: "6px 10px", fontSize: 11.5 }}>
          <span style={{ fontWeight: 800, color: C.gold }}>Relic</span> · {u.relicMainStat}
        </div>
      )}
    </div>
  );
}

// SPD in battaglia dalla SPD della scheda (Flora, 29/12/2026): la scheda ha
// base + Swift + rune; in battaglia si aggiungono torre (15%) e leader, tutti
// in un solo arrotondamento: base + ceil(base × (Swift + leader + 15) / 100) + rune.
export function combatFromSheet(sheetSpd, baseSpd, swiftPct, leadPct) {
  if (sheetSpd == null || baseSpd == null) return null;
  const flat = sheetSpd - baseSpd - Math.ceil((baseSpd * swiftPct) / 100);
  return baseSpd + Math.ceil((baseSpd * (swiftPct + leadPct + 15)) / 100) + flat;
}
export function deckSpeedContext(deck, idx, norm) {
  const three = deck.units.slice(0, 3);
  const n = norm || ((x) => String(x || "").toLowerCase().trim());
  const order = (deck.turnOrder || []).map((nm) => three.findIndex((u) => n(u.name) === n(nm))).filter((i) => i >= 0);
  const leader = three.find((u) => u.lead) || three[0];
  const ls = monsterOf(idx, leader?.name)?.leaderSkill;
  const leadSpd = three.map((u) => {
    if (!ls || ls.attribute !== "Attack Speed" || !["Guild", "General"].includes(ls.area)) return 0;
    if (ls.element && String(ls.element).toLowerCase() !== String(monsterOf(idx, u.name)?.element || "").toLowerCase()) return 0;
    return Number(ls.amount) || 0;
  });
  return { order: order.length === 3 && new Set(order).size === 3 ? order : null, leadSpd };
}

