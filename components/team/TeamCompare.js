"use client";
// Ricalcolo di un team già salvato: vecchio contro nuovo, e il vecchio resta finché non si
// sceglie (Flora, 2/1/2027).
import { GameMonster, GamePanel, C } from "../deck/GameBits";
import { STAT_KEYS, STAT_LABEL } from "../../lib/presetReq";
import { buffsOn } from "../../lib/teamTurns";
import { fmt } from "./TeamBits";

// Danno per il confronto: la stat su cui picchia la skill più forte × CRI Dmg, coi buff sul CRI
// Rate. Solo per chi ha chiesto il CRI o l'ATK. null = non è uno che deve picchiare.
const BY = { A: "atk", H: "hp", D: "def" };
function damage(w, s, i, profiles, order) {
  const ask = ["atk", "critDmg", "critRate"].some((k) => w.mins?.[k] || w.then?.[k]) && (w.mins?.critDmg || w.then?.critDmg), best = [...(profiles[i]?.skills || [])].sort((a, b) => b.pow - a.pow)[0], k = BY[best?.scale?.[0]];
  if (!ask || !k || s?.[k] == null) return null;
  const on = buffsOn(i, { profiles, ord: order });
  return s[k] * (1 + (Math.min(100, s.critRate + (on.C?.pct || 0) + on.own) * s.critDmg) / 10000);
}
// Oltre quanto una stat non serve più: il CAP scritto, e per il CRI Rate anche il 100% coi buff
// che ha già quando gioca.
function enough(w, u, k, i, profiles, order) {
  const cap = w.stop?.[k] && w.mins?.[k] ? u.mins?.[k] || w.mins[k] : Infinity;
  if (k !== "critRate") return cap;
  const on = buffsOn(i, { profiles, ord: order });
  return Math.min(cap, 100 - (on.C && !on.C.late ? on.C.pct : 0) - on.own);
}
const from = (t) => (t ? Math.min(...t.cuts.map((c) => c.from), Infinity) : null);
const arrow = (a, b, good = b > a) => <b style={{ color: a === b ? "var(--text)" : good ? C.green : C.red }}>{b}</b>;

// before/after: { team, units: [{ name, stats }], turns }; look: quale si sta guardando sotto.
export default function TeamCompare({ before, after, profiles, order, idx, look, onLook, onKeep, onDrop, busy }) {
  const a = from(before.turns), b = from(after.turns), cut = (v) => (v === Infinity ? "nessuno" : `${v} SPD`);
  const pill = (k, l) => <button key={k} onClick={() => onLook(k)} aria-pressed={look === k} style={{ flex: 1, borderRadius: 8, padding: "7px 8px", fontSize: 12.5, fontWeight: 800, border: `1px solid ${look === k ? C.gold : "var(--border)"}`, background: look === k ? "rgba(211,169,79,.16)" : "transparent", color: look === k ? C.gold : "var(--text-muted)" }}>{l}</button>;
  return (
    <GamePanel gold={false}>
      <div style={{ fontWeight: 800, fontSize: 14, color: C.gold }}>Vecchio → nuovo</div>
      <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 2 }}>È salvato ancora il vecchio: scegli quale tenere.</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 240px), 1fr))", gap: 10, marginTop: 10 }}>
        {after.units.map((u, i) => {
          const w = after.team.units[i], o = before.units[i], same = before.team.units[i].name === u.name;
          const keys = same ? STAT_KEYS.filter((k) => (k === "spd" || w.mins?.[k] || w.then?.[k]) && Math.round(o.stats[k]) !== Math.round(u.stats[k])) : []; // solo quello che ha chiesto
          // in grigio quello che non cambia niente (Flora, 2/1/2027): oltre il CAP, o SPD non scritta che non sposta i turni
          const idle = (k) => { const top = enough(w, u, k, i, profiles, order); return Math.min(o.stats[k], top) === Math.min(u.stats[k], top) || (k === "spd" && !w.mins?.spd && !w.then?.spd && a === b); };
          const d0 = same && damage(w, o.stats, i, profiles, order), d1 = same && damage(w, u.stats, i, profiles, order), d = d0 && d1 ? Math.round((d1 / d0 - 1) * 100) : null;
          return (
            <div key={i} style={{ display: "flex", gap: 9, alignItems: "flex-start", fontSize: 12.5, lineHeight: 1.5 }}>
              <GameMonster name={u.name} lead={w.lead} idx={idx} size={34} />
              <div style={{ minWidth: 0 }}>
                <b>{u.name}</b>
                {!same && <div style={{ color: C.yellow }}>Prima qui c'era {before.team.units[i].name}.</div>}
                {d ? <div>Danno {arrow(0, `${d > 0 ? "+" : ""}${d}%`, d > 0)}</div> : null}
                {keys.map((k) => <div key={k} style={idle(k) ? { color: "var(--text-faint)" } : undefined}>{STAT_LABEL[k]} {fmt(k, o.stats[k])} → {idle(k) ? fmt(k, u.stats[k]) : arrow(0, fmt(k, u.stats[k]), u.stats[k] > o.stats[k])}</div>)}
                {same && !keys.length && <div style={{ color: "var(--text-faint)" }}>Stesse stats.</div>}
              </div>
            </div>
          );
        })}
      </div>
      {a != null && b != null && a !== b && <div style={{ fontSize: 12.5, marginTop: 9 }}>Nemico che si infila da: {cut(a)} → {arrow(0, cut(b), b > a)}</div>}
      <div style={{ display: "flex", gap: 6, marginTop: 11 }}>{pill("new", "Guarda il nuovo")}{pill("old", "Guarda il vecchio")}</div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button className="btn btn-gold" style={{ flex: "1 1 130px" }} disabled={busy} onClick={onKeep}>Tieni il nuovo</button>
        <button className="btn btn-ghost" style={{ flex: "1 1 130px" }} disabled={busy} onClick={onDrop}>Resta col vecchio</button>
      </div>
    </GamePanel>
  );
}
