"use client";
// Le rune trovate (o salvate) per il team: statistiche raggiunte, set, le 6 rune di
// ogni mostro e dove stanno adesso.
import { useState } from "react";
import { GameMonster, GamePanel, RuneHex, SetChip, StatPanel, C } from "../deck/GameBits";
import { RuneCard } from "../deck/JsonOptimizer";
import { STAT_CODE_LABEL, STAT_KEYS, STAT_LABEL } from "../../lib/presetReq";
import { whoHas, hasSets } from "../../lib/teamOptimizer";
import { orderOf } from "../../lib/teamModel";
import { fmt, UnitStrip } from "./TeamBits";

const spd = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
export default function TeamResultView({ team, units, idx, orderOk, phone, sel, onSel }) {
  const [open, setOpen] = useState({});
  // Manca SPD perché chi gioca prima è al suo massimo e fa da tetto: detto chiaro.
  const brake = (u) => {
    const o = orderOf(team), p = o ? o.indexOf(units.indexOf(u)) : 0, prev = p > 0 ? units[o[p - 1]] : null;
    return prev && u.short.some((s) => s.k === "spd") && prev.combat - u.combat < 3 ? `. Lo frena ${prev.name}, che gioca prima e arriva a ${spd(prev.combat)}.` : "";
  };
  const move = units.reduce((a, u) => a + u.runes.filter((r) => !r.already).length, 0);
  const short = units.some((u) => u.short.length);
  const ord = orderOf(team) || units.map((_, i) => i);
  const team3 = whoHas(team.teamSets, units);
  // set di squadra scritto su uno con "o altro" ma finito su un altro: lì rendeva di più
  const gave = team3.flatMap((x) => { const from = team.units.findIndex((w, i) => i !== x.i && w.flex && w.setsOpt.includes(x.set) && !units[i].sets.includes(x.set)); return x.i >= 0 && from >= 0 ? [{ ...x, from }] : []; });
  const other = units.filter((u, i) => !hasSets(team.units[i].setsOpt.filter((s) => !gave.some((g) => g.from === i && g.set === s)), u.sets));
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: phone ? 8 : 12 }}>
      <GamePanel>
        <div style={{ fontWeight: 800, fontSize: 14, color: short || !orderOk ? C.yellow : C.green }}>
          {short ? "Con queste rune non arrivi a tutti i minimi" : !orderOk ? "Minimi raggiunti, ma l'ordine dei turni non torna" : "Tutti i minimi raggiunti ✓"}
        </div>
        {units.filter((u) => u.short.length).map((u) => (
          <div key={u.name} style={{ fontSize: 12.5, color: "#ffb3b5", marginTop: 4 }}>
            {u.name}: {u.short.map((s) => `${STAT_LABEL[s.k]} ${fmt(s.k, s.v)}, mancano ${fmt(s.k, s.min - s.v)}`).join(" · ")}{brake(u)}
          </div>
        ))}
        {team3.map((x, i) => <div key={i} style={{ fontSize: 12.5, color: x.i < 0 ? "#ffb3b5" : "var(--text)", marginTop: 4 }}>{x.set} su chiunque: {x.i < 0 ? "manca, ricalcola" : <>ce l'ha <b>{units[x.i].name}</b>{gave.some((g) => g.set === x.set && g.i === x.i) ? `, il team rende di più che su ${units[gave.find((g) => g.set === x.set && g.i === x.i).from].name}` : ""}</>}</div>)}
        {other.map((u) => <div key={u.name} style={{ fontSize: 12.5, color: C.yellow, marginTop: 4 }}>{u.name}: {team.units[units.indexOf(u)].flex ? `con ${team.units[units.indexOf(u)].setsOpt.join(" + ")} non arrivavi alle stats, ho usato altri set.` : "hai cambiato i set, ricalcola."}</div>)}
        <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6 }}>{move ? `${move} rune da spostare in gioco${move < 18 ? `, ${18 - move} già al loro posto` : ""}.` : "Hai già addosso tutte le rune giuste."}</div>
        {!phone && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {ord.map((j, i) => [units[j], j, i]).map(([u, j, i]) => (
            <span key={j} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {i > 0 && <span style={{ color: "var(--text-faint)" }}>{team.turns ? "›" : "·"}</span>}
              <GameMonster name={u.name} lead={team.units[j].lead} idx={idx} size={30} />
              <b>{spd(u.combat)}</b>
            </span>
          ))}
          <span style={{ fontSize: 11, color: "var(--text-faint)" }}>SPD in battaglia, con torre 15% e leader</span>
        </div>}
        {phone && <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 3 }}>Sotto ogni mostro: SPD in battaglia, con torre 15% e leader.</div>}
      </GamePanel>
      {phone && <UnitStrip units={team.units} sel={sel} onSel={onSel} idx={idx} notes={units.map((u) => ({ text: `SPD ${spd(u.combat)}`, color: u.short.length ? C.red : C.green }))} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 12, alignItems: "start" }}>
      {units.map((u, i) => {
        if (phone && i !== sel) return null;
        const w = team.units[i];
        // verde = minimo raggiunto, rosso = sotto; le statistiche senza minimo restano neutre
        const reqUnit = { stats: Object.fromEntries(STAT_KEYS.filter((k) => w.mins[k]).map((k) => [k, { lvl: "range", opt: w.mins[k], acc: w.mins[k] }])) };
        const mv = u.runes.filter((r) => !r.already).length;
        return (
          <GamePanel key={i}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
              <GameMonster name={u.name} lead={w.lead} idx={idx} size={42} />
              <div className="f-display" style={{ flex: 1, minWidth: 110, fontSize: 15 }}>{u.name}</div>
              <SetChip sets={u.sets} size={18} />
            </div>
            <div style={{ display: "flex", gap: 4, alignItems: "center", justifyContent: "space-between" }}>
              <StatPanel reqUnit={reqUnit} base={u.base} values={u.stats} plainColor="var(--text)" compact />
              <RuneHex size={118} runes={u.runes.map((r) => ({ slot: r.slot, set: r.set, main: [2, 4, 6].includes(r.slot) ? STAT_CODE_LABEL[r.pri?.[0]] : null }))} />
            </div>
            <button onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))} style={{ background: "none", border: "none", color: "var(--violet)", fontSize: 12.5, padding: "8px 0 0" }}>
              {open[i] ? "▾ Nascondi le rune" : `▸ Vedi le 6 rune${mv ? ` (${mv} da spostare)` : " (già addosso)"}`}
            </button>
            {open[i] && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6, marginTop: 6 }}>
                {u.runes.map((r) => <RuneCard key={r.id} r={r} idx={idx} />)}
              </div>
            )}
          </GamePanel>
        );
      })}
      </div>
    </div>
  );
}
