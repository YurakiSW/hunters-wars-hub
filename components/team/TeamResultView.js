"use client";
// Le rune trovate (o salvate) per il team: statistiche raggiunte, set, le 6 rune di
// ogni mostro e dove stanno adesso.
import { useState } from "react";
import { GameMonster, GamePanel, RuneHex, SetChip, StatPanel, C } from "../deck/GameBits";
import { RuneCard } from "../deck/JsonOptimizer";
import { STAT_CODE_LABEL, STAT_KEYS, STAT_LABEL } from "../../lib/presetReq";
import { whoHas, hasSets } from "../../lib/teamOptimizer";
import { orderOf } from "../../lib/teamModel";
import { critBonus } from "../../lib/teamTurns";
import { fxTotals, fxName, fxShort, fxText, autoFx, mainAuto, ART_MAIN_NAME, SIDES } from "../../lib/artifacts";
import { fmt, UnitStrip } from "./TeamBits";

// Gli effetti utili, sommati sui due artefatti; rosso = scritto dal giocatore ma non trovato.
function ArtTotals({ mine, fx, arts }) {
  const list = fxTotals(fx, arts).filter(([c, v]) => v || mine.includes(c));
  if (!list.length) return null;
  return (
    <div style={{ display: "flex", gap: 5, flexWrap: "wrap", marginTop: 7 }}>
      {list.map(([c, v]) => <span key={c} style={{ fontSize: 11.5, fontWeight: 700, borderRadius: 6, padding: "2px 7px", background: "rgba(0,0,0,.25)", border: `1px solid ${v ? "rgba(211,169,79,.35)" : "rgba(255,120,120,.4)"}`, color: v ? C.green : "#ffb3b5" }}>{v ? fxShort(c) + fxText(c, Math.round(v * 10) / 10).slice(fxName(c).length) : `${fxShort(c)}: non trovato`}</span>)}
    </div>
  );
}
// Un artefatto, come le carte delle rune: main, effetti (verdi quelli voluti), dove sta.
function ArtCard({ a, label, fx, idx }) {
  const owner = a?.onMid != null ? idx?.byComId?.get(a.onMid)?.name : null;
  return (
    <div style={{ background: "rgba(0,0,0,.25)", border: "1px solid rgba(211,169,79,.35)", borderRadius: 8, padding: "6px 8px", fontSize: 11.5, minWidth: 0 }}>
      <b style={{ fontSize: 12 }}>Artefatto {label}</b>{a && <span style={{ color: "var(--text-faint)" }}> +{a.up}</span>}
      {!a ? <div style={{ color: "var(--text-faint)" }}>Nessuno adatto libero</div> : (
        <>
          <div style={{ fontWeight: 800, color: C.gold, marginTop: 2 }}>{ART_MAIN_NAME[a.m]} +{a.v}</div>
          {a.s.map(([c, v], k) => <div key={k} style={{ color: fx.includes(c) ? C.green : "var(--text-muted)", fontWeight: fx.includes(c) ? 700 : 400 }}>{fxText(c, v)}</div>)}
          <div style={{ color: "var(--text-faint)", marginTop: 3, fontSize: 10.5 }}>{a.already ? "Già su questo mostro" : owner ? `Ora su: ${owner}` : "Nell'inventario"}{a.siege ? " · usato in difesa" : ""}</div>
        </>
      )}
    </div>
  );
}

// CRI Rate vero quando attacca, coi buff e le sue passive.
function CritLine({ u, bonus, units }) {
  if (!bonus.pct) return null;
  const why = [bonus.buff && `buff di ${units[bonus.from].name} +${bonus.buff}%`, bonus.own && `sua skill +${bonus.own}%`].filter(Boolean).join(", ");
  return <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>CRI Rate quando attacca: <b style={{ color: C.green }}>{Math.min(100, u.stats.critRate + bonus.pct)}%</b> ({why})</div>;
}
// Chi può infilarsi fra i nostri turni: stessa simulazione dello Speed Tuner.
function TurnLine({ turns, order, units }) {
  const top = units[order[0]], cut = turns.cuts.filter((c) => c.from < top.combat - 1.5);
  if (!cut.length) return <div style={{ fontSize: 12.5, color: "var(--text)", marginTop: 4 }}>Turni attaccati ✓ Un nemico più lento di {top.name} ({spd(top.combat)}) non si infila in mezzo.</div>;
  return cut.map((c) => <div key={c.i} style={{ fontSize: 12.5, color: C.yellow, marginTop: 4 }}>Prima di {units[c.i].name} può infilarsi un nemico da {c.from} SPD in su.</div>);
}

const spd = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
export default function TeamResultView({ team, units, profiles, idx, turns, order, phone, sel, onSel }) {
  const orderOk = !turns || turns.ok;
  const [open, setOpen] = useState({});
  // Manca SPD perché chi gioca prima è al suo massimo e fa da tetto: detto chiaro.
  const brake = (u) => {
    const o = orderOf(team), p = o ? o.indexOf(units.indexOf(u)) : 0, prev = p > 0 ? units[o[p - 1]] : null;
    return prev && u.short.some((s) => s.k === "spd") && prev.combat - u.combat < 3 ? `. Lo frena ${prev.name}, che gioca prima e arriva a ${spd(prev.combat)}.` : "";
  };
  const move = units.reduce((a, u) => a + u.runes.filter((r) => !r.already).length, 0);
  const moveArt = units.reduce((a, u) => a + (u.arts || []).filter((x) => x && !x.already).length, 0);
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
        {turns?.ok && <TurnLine turns={turns} order={order} units={units} />}
        {team3.map((x, i) => <div key={i} style={{ fontSize: 12.5, color: x.i < 0 ? "#ffb3b5" : "var(--text)", marginTop: 4 }}>{x.set} su chiunque: {x.i < 0 ? "manca, ricalcola" : <>ce l'ha <b>{units[x.i].name}</b>{gave.some((g) => g.set === x.set && g.i === x.i) ? `, il team rende di più che su ${units[gave.find((g) => g.set === x.set && g.i === x.i).from].name}` : ""}</>}</div>)}
        {other.map((u) => <div key={u.name} style={{ fontSize: 12.5, color: C.yellow, marginTop: 4 }}>{u.name}: {team.units[units.indexOf(u)].flex ? `con ${team.units[units.indexOf(u)].setsOpt.join(" + ")} non arrivavi alle stats, ho usato altri set.` : "hai cambiato i set, ricalcola."}</div>)}
        <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6 }}>{move || moveArt ? `Da spostare in gioco: ${[move && `${move} rune`, moveArt && `${moveArt} artefatt${moveArt > 1 ? "i" : "o"}`].filter(Boolean).join(" e ")}${move && move < 18 ? `, ${18 - move} rune già al loro posto` : ""}.` : `Hai già addosso tutt${units[0].arts ? "o" : "e le rune giuste"}.`}</div>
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
        const mv = [...u.runes, ...(u.arts || [])].filter((r) => r && !r.already).length, mine = w.art?.fx || [], fx = [...new Set([...mine, ...mainAuto(autoFx(w, i, profiles))])];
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
            {(w.mins.critRate || w.mins.critDmg || w.then?.critRate) && <CritLine u={u} bonus={critBonus(i, { profiles, ord: order, eff: u.arts ? fxTotals([207], u.arts)[0][1] : 0 })} units={units} />}
            {u.arts && <ArtTotals mine={mine} fx={fx} arts={u.arts} />}
            <button onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))} style={{ background: "none", border: "none", color: "var(--violet)", fontSize: 12.5, padding: "8px 0 0" }}>
              {open[i] ? "▾ Nascondi" : `▸ Vedi ${u.arts ? "rune e artefatti" : "le 6 rune"}${mv ? ` (${mv} da spostare)` : " (già addosso)"}`}
            </button>
            {open[i] && (
              <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6, marginTop: 6 }}>
                {u.runes.map((r) => <RuneCard key={r.id} r={r} idx={idx} />)}
                {u.arts && SIDES.map((s, k) => <ArtCard key={s.key} a={u.arts[k]} label={s.label} fx={fx} idx={idx} />)}
              </div>
            )}
          </GamePanel>
        );
      })}
      </div>
    </div>
  );
}
