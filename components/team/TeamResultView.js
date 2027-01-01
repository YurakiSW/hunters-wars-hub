"use client";
// Le rune trovate (o salvate) per il team: statistiche raggiunte, set, e rune e artefatti
// di ogni mostro da toccare uno per uno.
import { GameMonster, GamePanel, SetChip, StatPanel, C } from "../deck/GameBits";
import GearView from "../deck/GearView";
import { toGrind } from "../../lib/grinds";
import { STAT_KEYS, STAT_LABEL } from "../../lib/presetReq";
import { whoHas, hasSets } from "../../lib/teamOptimizer";
import { orderOf, siegeSpd } from "../../lib/teamModel";
import { buffsOn } from "../../lib/teamTurns";
import { fxTotals, fxShort, autoFx, mainAuto } from "../../lib/artifacts";
import { fmt, UnitStrip } from "./TeamBits";

// Effetti scritti dal giocatore che nessuno dei due artefatti ha.
function ArtMissing({ mine, arts }) {
  const no = fxTotals(mine, arts).filter(([, v]) => !v).map(([c]) => fxShort(c));
  return no.length ? <div style={{ fontSize: 12, color: "#ffb3b5", marginTop: 6 }}>Artefatti: non trovato {no.join(", ")}.</div> : null;
}
// Statistiche coi buff del team e le sue passive, su ogni mostro che li riceve.
function BuffLine({ u, on, units }) {
  const late = <span style={{ color: "var(--text-faint)" }}> dal 2° turno</span>, who = (b) => `Da ${b.from.map((j) => units[j].name).join(", ")}`;
  const parts = [(on.C || on.own > 0) && <span key="C" title={[on.C && who(on.C), on.own && `sua skill +${on.own}%`].filter(Boolean).join(", ")}>CRI Rate <b style={{ color: C.green }}>{Math.min(100, u.stats.critRate + (on.C?.pct || 0) + on.own)}%</b>{on.C?.late && late}</span>,
    ...[["S", "SPD"], ["A", "ATK"], ["D", "DEF"]].map(([b, name]) => on[b] && <span key={b} title={who(on[b])}>{name} <b style={{ color: C.green }}>+{on[b].pct}%</b>{on[b].late && late}</span>)].filter(Boolean);
  return parts.length ? <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>Coi buff: {parts.flatMap((x, k) => (k ? [" · ", x] : [x]))}</div> : null;
}
// Chi può infilarsi fra i nostri turni: stessa simulazione dello Speed Tuner.
function TurnLine({ turns, order, units }) {
  const top = units[order[0]], cut = turns.cuts.filter((c) => c.from < top.combat - 1.5);
  if (!cut.length) return <div style={{ fontSize: 12.5, color: "var(--text)", marginTop: 4 }}>Turni attaccati ✓ Un nemico più lento di {top.name} ({spd(top.combat)} in battaglia) non si infila in mezzo.</div>;
  return cut.map((c) => <div key={c.i} style={{ fontSize: 12.5, color: C.yellow, marginTop: 4 }}>Prima di {units[c.i].name} può infilarsi un nemico con almeno {c.from} SPD in battaglia.</div>);
}

const spd = (v) => String(Math.round(v * 10) / 10).replace(".", ",");
export default function TeamResultView({ team, units, profiles, idx, turns, order, phone, sel, onSel }) {
  const orderOk = !turns || turns.ok;
  // In grande la SPD che si vede in siege; sotto quella della scheda e, per chi li conta, coi buff.
  const shown = units.map((u, i) => siegeSpd(team.units[i], u.combat, u.base.spd));
  const under = units.map((u, i) => [`${Math.round(u.stats.spd)} scheda`, Math.round(u.combat) !== shown[i] && `${spd(u.combat)} coi buff`].filter(Boolean));
  // Manca SPD perché chi gioca prima è al suo massimo e fa da tetto: detto chiaro.
  const brake = (u) => {
    const o = orderOf(team), p = o ? o.indexOf(units.indexOf(u)) : 0, prev = p > 0 ? units[o[p - 1]] : null;
    return prev && u.short.some((s) => s.k === "spd") && prev.combat - u.combat < 3 ? `. Lo frena ${prev.name}, che gioca prima e arriva a ${spd(prev.combat)}.` : "";
  };
  const move = units.reduce((a, u) => a + u.runes.filter((r) => !r.already).length, 0);
  const moveArt = units.reduce((a, u) => a + (u.arts || []).filter((x) => x && !x.already).length, 0);
  const moveRel = units.filter((u) => u.relic && !u.relic.already).length, todo = [move && `${move} rune`, moveArt && `${moveArt} artefatt${moveArt > 1 ? "i" : "o"}`, moveRel && `${moveRel} relic`].filter(Boolean);
  const grinds = units.reduce((a, u) => a + u.runes.reduce((x, r) => x + toGrind(r), 0), 0);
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
        <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6 }}>{todo.length ? `Da spostare in gioco: ${todo.join(", ").replace(/, ([^,]*)$/, " e $1")}${move && move < 18 ? `, ${18 - move} rune già al loro posto` : ""}.` : `Hai già addosso tutt${units[0].arts ? "o" : "e le rune giuste"}.`}</div>
        {grinds > 0 && <div style={{ fontSize: 12.5, color: C.green, marginTop: 4 }}>Stats coi grind al massimo: te ne mancano {grinds}, le vedi in verde sulle rune.</div>}
        {!phone && <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginTop: 10 }}>
          {ord.map((j, i) => [units[j], j, i]).map(([u, j, i]) => (
            <span key={j} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {i > 0 && <span style={{ color: "var(--text-faint)" }}>{team.turns ? "›" : "·"}</span>}
              <GameMonster name={u.name} lead={team.units[j].lead} idx={idx} size={30} />
              <span style={{ lineHeight: 1.15 }}><b style={{ display: "block" }}>{shown[j]}</b><span style={{ fontSize: 11, color: "var(--text-faint)" }}>{under[j].join(" · ")}</span></span>
            </span>
          ))}
          <span style={{ fontSize: 11, color: "var(--text-faint)" }}>SPD che leggi in siege, con torre 15% e leader</span>
        </div>}
        {phone && <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 3 }}>Sotto ogni mostro: la SPD che leggi in siege, con torre 15% e leader.</div>}
      </GamePanel>
      {phone && <UnitStrip units={team.units} sel={sel} onSel={onSel} idx={idx} notes={units.map((u, i) => ({ text: `SPD ${shown[i]}`, sub: under[i].join("\n"), color: u.short.length ? C.red : C.green }))} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 12, alignItems: "start" }}>
      {units.map((u, i) => {
        if (phone && i !== sel) return null;
        const w = team.units[i];
        // verde = minimo raggiunto, rosso = sotto; le statistiche senza minimo restano neutre
        const reqUnit = { stats: Object.fromEntries(STAT_KEYS.filter((k) => u.mins[k]).map((k) => [k, { lvl: "range", opt: u.mins[k], acc: u.mins[k] }])) };
        const mine = w.art?.fx || [], fx = [...new Set([...mine, ...mainAuto(autoFx(w, i, profiles))])];
        return (
          <GamePanel key={i}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
              <GameMonster name={u.name} lead={w.lead} idx={idx} size={42} />
              <div className="f-display" style={{ flex: 1, minWidth: 110, fontSize: 15 }}>{u.name}</div>
              <SetChip sets={u.sets} size={18} />
            </div>
            <GearView key={u.runes.map((r) => r.id).join()} u={u} idx={idx} fx={fx} stats={<StatPanel reqUnit={reqUnit} base={u.base} values={u.stats} plainColor="var(--text)" compact totals={["spd"]} />} between={<>
              <BuffLine u={u} units={units} on={buffsOn(i, { profiles, ord: order, fx: (codes) => (u.arts ? fxTotals(codes, u.arts).reduce((a, [, v]) => a + v, 0) : 0) })} />
              {u.arts && mine.length > 0 && <ArtMissing mine={mine} arts={u.arts} />}
            </>} />
          </GamePanel>
        );
      })}
      </div>
    </div>
  );
}
