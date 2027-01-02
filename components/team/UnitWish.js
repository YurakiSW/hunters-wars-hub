"use client";
// Cosa si vuole da un mostro: set, main stat e statistiche minime. Si scrive il
// numero verde come in gioco; casella vuota = statistica ignorata. Quelle scritte
// si alzano sempre finché si può; CAP = oltre quel valore non serve (Flora, 1/1/2027).
import { useState } from "react";
import MonsterPicker from "../MonsterPicker";
import { GameMonster, monsterOf, C } from "../deck/GameBits";
import { SetsPicker } from "../deck/ReqEditor";
import { STAT_KEYS, STAT_LABEL, STAT_PCT, MAIN_OPTIONS, DEFAULT_BASE } from "../../lib/presetReq";
import { newUnit, CAPPED, countsBuffs, buffsOf, maxBuffs, headSpd } from "../../lib/teamModel";
import { normalizeMonsterName } from "../../lib/textUtils";
import { fmt, Panel, TurnPicks } from "./TeamBits";
import ArtWish from "./ArtWish";
import { critBonus } from "../../lib/teamTurns";

const SHORT = { critRate: "CRI R", critDmg: "CRI D", resistance: "RES", accuracy: "ACC" };
const small = { background: "none", border: "1px solid var(--border)", color: "var(--text-muted)", borderRadius: 8, minWidth: 34, height: 32, fontSize: 14, padding: "0 8px" };

export default function UnitWish({ u, i, team, idx, phone, profiles, order, onChange, onLead, onTurn }) {
  const [typing, setTyping] = useState("");
  const base = monsterOf(idx, u.name)?.maxStats || {};
  const baseOf = (k) => base[k] ?? DEFAULT_BASE[k] ?? null;

  function pick(name) {
    setTyping(name);
    const m = monsterOf(idx, name);
    if (!m || normalizeMonsterName(m.name) !== normalizeMonsterName(name) || / \(ID \d+\)$/.test(name)) return;
    if (team.units.some((x, j) => j !== i && normalizeMonsterName(x.name) === normalizeMonsterName(name))) return;
    setTyping("");
    onChange({ ...newUnit(m.name), lead: u.lead });
  }
  if (!u.name) {
    const dup = typing && team.units.some((x, j) => j !== i && x.name && normalizeMonsterName(x.name) === normalizeMonsterName(typing));
    return (
      <Panel title={phone ? undefined : `Mostro ${i + 1}`} style={{ padding: 10 }}>
        <MonsterPicker value={typing} onChange={pick} placeholder="Nome in inglese, scegli dalla lista" />
        {dup && <p style={{ color: C.red, fontSize: 12, margin: "6px 0 0" }}>Questo mostro è già nel team.</p>}
      </Panel>
    );
  }

  const setMin = (k, raw) => {
    const mins = { ...u.mins }, stop = { ...u.stop }, then = { ...u.then }, b = baseOf(k);
    delete then[k];
    if (raw === "" || !Number.isFinite(Number(raw))) { delete mins[k]; delete stop[k]; }
    else { const v = (b ?? 0) + Number(raw); mins[k] = CAPPED.has(k) ? Math.min(100, v) : v; }
    onChange({ ...u, mins, stop, then });
  };
  // CRI Rate che prende in battaglia da buff e passive: sulla scheda ne basta meno.
  const crit = critBonus(i, { profiles, ord: order }), critWho = [crit.buff && (crit.from === i ? "il suo buff" : `il buff di ${team.units[crit.from].name}`), crit.own && "la sua skill"].filter(Boolean).join(" e ");
  const wantsCrit = ["critRate", "critDmg"].some((k) => u.mins?.[k] || u.then?.[k]);
  // Bonus di una skill che non è quella che picchia di più: si dice, non si conta.
  const skills = profiles[i]?.skills || [], hard = Math.max(0, ...skills.map((s) => s.pow)), critSkills = skills.map((s, n) => [n + 1, s.crit, s.pow]).filter(([, c, pow]) => c && pow < hard);
  const later = (k) => { const then = { ...u.then }; if (then[k]) delete then[k]; else then[k] = true; onChange({ ...u, then }); };
  const toggle = (k) => { const stop = { ...u.stop }; if (stop[k]) delete stop[k]; else stop[k] = true; onChange({ ...u, stop }); };

  return (
    <Panel style={{ padding: 10, ...(u.lead ? { border: `1px solid ${C.gold}` } : {}) }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
        {!phone && <GameMonster name={u.name} lead={u.lead} idx={idx} size={38} />}
        <div style={{ flex: 1, minWidth: 0 }}>
          <div className="f-display" style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.name}</div>
          {!phone && <div style={{ marginTop: 4 }}><TurnPicks turns={team.turns} i={i} name={u.name} onTurn={onTurn} /></div>}
        </div>
        <div style={{ display: "flex", gap: 5, flexShrink: 0 }}>
          {!u.lead && <button style={{ ...small, color: C.gold, fontSize: 11, fontWeight: 800 }} onClick={onLead} title="Fallo leader">LEAD</button>}
          <button style={{ ...small, color: "var(--red)" }} onClick={() => onChange({ ...newUnit(), lead: u.lead })} aria-label="Cambia mostro" title="Cambia mostro">✕</button>
        </div>
      </div>

      <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
        <div style={{ flex: 1, minWidth: 0 }}><SetsPicker value={u.setsOpt} onChange={(v) => onChange({ ...u, setsOpt: v, flex: v.length ? u.flex : false })} width={92} /></div>
        {u.setsOpt.length > 0 && (
          <button onClick={() => onChange({ ...u, flex: !u.flex })} aria-pressed={!!u.flex} title={u.flex ? "Se con questi set non arriva alle stats minime, ne usa altri" : "Set obbligatorio. Premi se ti va bene anche un altro set"}
            style={{ flexShrink: 0, height: 27, borderRadius: 7, padding: "0 8px", fontSize: 11, fontWeight: 800, border: `1px solid ${u.flex ? C.gold : "var(--border)"}`, background: u.flex ? C.gold : "transparent", color: u.flex ? "#1a1408" : "var(--text-faint)" }}>o altro</button>
        )}
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(3, minmax(0, 1fr))", gap: 5, margin: "6px 0 8px" }}>
        {[2, 4, 6].map((slot) => (
          <select key={slot} value={u.main?.[slot] || ""} onChange={(e) => onChange({ ...u, main: { ...u.main, [slot]: e.target.value || null } })} style={{ fontSize: 12, padding: "4px 4px" }} aria-label={`Main stat slot ${slot}`}>
            <option value="">{slot}: libera</option>
            {MAIN_OPTIONS[slot].map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        ))}
      </div>

      {/* Due colonne come in gioco: a sinistra HP ATK DEF SPD, a destra le percentuali. */}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gridTemplateRows: "repeat(4, auto)", gridAutoFlow: "column", columnGap: 10 }}>
        {STAT_KEYS.map((k) => {
          const b = baseOf(k), min = u.mins?.[k], off = min == null, stop = !!u.stop?.[k], pct = STAT_PCT[k] ? "%" : "";
          return (
            <div key={k} title={STAT_LABEL[k]} style={{ display: "grid", gridTemplateColumns: `34px minmax(0, 1fr) ${off ? 30 : 36}px`, alignItems: "center", gap: 4, height: 39, borderTop: "1px solid rgba(255,255,255,.05)" }}>
              <span style={{ lineHeight: 1.15 }}>
                <b style={{ display: "block", fontSize: 11.5, whiteSpace: "nowrap", color: off && !u.then?.[k] ? "var(--text-muted)" : "var(--text)" }}>{SHORT[k] || STAT_LABEL[k]}</b>
                <span style={{ fontSize: 10, color: "var(--text-faint)" }}>{b != null ? `${b}${pct}` : ""}</span>
              </span>
              <span style={{ display: "flex", alignItems: "center", gap: 3, minWidth: 0 }}>
                <b style={{ color: off ? "var(--text-faint)" : C.green, fontSize: 13 }}>+</b>
                <input type="number" inputMode="numeric" value={min != null ? min - (b ?? 0) : ""} placeholder={k === "spd" && order && !u.then?.spd ? "auto" : "—"} onChange={(e) => setMin(k, e.target.value)} aria-label={`${STAT_LABEL[k]} minimo di ${u.name}`}
                  style={{ minWidth: 0, flex: 1, padding: "2px 4px", height: 30, fontSize: 16, color: C.green }} />
              </span>
              {off ? (
                <button onClick={() => later(k)} aria-pressed={!!u.then?.[k]} aria-label={`Alza anche ${STAT_LABEL[k]}`} title={u.then?.[k] ? "Prima le stats col numero, poi alza anche questa" : "Premi per alzare anche questa, dopo le stats col numero"}
                  style={{ width: 30, height: 28, borderRadius: 7, fontSize: 15, fontWeight: 900, lineHeight: 1, border: `1px solid ${u.then?.[k] ? "var(--violet)" : "var(--border)"}`, background: u.then?.[k] ? "var(--violet)" : "transparent", color: u.then?.[k] ? "#fff" : "var(--text-faint)", padding: 0 }}>↑</button>
              ) : (
                <span style={{ textAlign: "center", lineHeight: 1 }}>
                  <span style={{ display: "block", fontSize: 9.5, color: "var(--text-muted)", marginBottom: 2, whiteSpace: "nowrap" }}>{fmt(k, min)}</span>
                  <button onClick={() => toggle(k)} aria-pressed={stop} title={stop ? "Cappata a questo valore: le rune vanno sulle altre" : "Premi se oltre questo valore non serve"}
                    style={{ width: 36, height: 21, borderRadius: 6, fontSize: 10, fontWeight: 800, border: `1px solid ${stop ? C.gold : "var(--border)"}`, background: stop ? C.gold : "transparent", color: stop ? "#1a1408" : "var(--text-faint)", padding: 0 }}>CAP</button>
                </span>
              )}
            </div>
          );
        })}
      </div>
      {crit.pct > 0 && (wantsCrit || (crit.buff && crit.from !== i)) && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 6 }}>CRI Rate: con {critWho} ha <b style={{ color: C.green }}>+{crit.pct}%</b>, {(u.mins?.critRate || 0) > 100 - crit.pct ? "quindi punto a" : "sulla scheda basta"} <b style={{ color: "var(--text)" }}>{100 - crit.pct}%</b> (+{Math.max(0, 100 - crit.pct - (baseOf("critRate") || 15))}){(u.mins?.critRate || 0) > 100 - crit.pct ? " e il resto va sulle altre stats" : ""}.</div>}
      {critSkills.length > 0 && <div style={{ fontSize: 11.5, color: "var(--text-muted)", marginTop: 4 }}>Solo con la {critSkills.map(([n, c]) => `S${n} altri +${c}% CRI Rate`).join(", con la ")}.</div>}
      {profiles[i]?.critMaybe && <div style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 4 }}>Ha una skill che alza il CRI Rate solo in certi casi: non la conto.</div>}
      <ArtWish u={u} i={i} profiles={profiles} onChange={onChange} />
      {countsBuffs(u.name) && (
        <div style={{ display: "flex", alignItems: "center", gap: 6, marginTop: 8, fontSize: 12, color: "var(--text-muted)" }} title="La sua passiva: più SPD per ogni buff. Conta per l'ordine dei turni.">
          Buff a inizio battaglia
          <button style={{ ...small, minWidth: 28, height: 26 }} disabled={buffsOf(u) <= 0} onClick={() => onChange({ ...u, buffs: buffsOf(u) - 1 })} aria-label="meno buff">−</button>
          <b style={{ minWidth: 14, textAlign: "center", color: "var(--text)" }}>{buffsOf(u)}</b>
          <button style={{ ...small, minWidth: 28, height: 26 }} disabled={buffsOf(u) >= maxBuffs(u.name)} onClick={() => onChange({ ...u, buffs: buffsOf(u) + 1 })} aria-label="più buff">+</button>
          <b style={{ color: C.green }}>+{String(headSpd(u, base.spd)).replace(".", ",")} SPD</b>
        </div>
      )}
    </Panel>
  );
}
