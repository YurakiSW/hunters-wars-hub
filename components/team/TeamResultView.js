"use client";
// Le rune trovate (o salvate) per il team: statistiche raggiunte, set, e rune e artefatti
// di ogni mostro da toccare uno per uno.
import { GameMonster, GamePanel, SetChip, StatPanel, C } from "../deck/GameBits";
import GearView from "../deck/GearView";
import { toGrind } from "../../lib/grinds";
import { STAT_KEYS, STAT_LABEL } from "../../lib/presetReq";
import { whoHas, hasSets } from "../../lib/teamOptimizer";
import { orderOf, siegeSpd } from "../../lib/teamModel";
import { buffsOn, EVEN } from "../../lib/teamTurns";
import { fxTotals, fxShort, autoFx, mainAuto } from "../../lib/artifacts";
import { fmt, UnitStrip } from "./TeamBits";

// Effetti scritti dal giocatore che nessuno dei due artefatti ha.
function ArtMissing({ mine, arts }) {
  const no = fxTotals(mine, arts).filter(([, v]) => !v).map(([c]) => fxShort(c));
  return no.length ? <div style={{ fontSize: 12, color: "#ffb3b5", marginTop: 6 }}>Artefatti: non trovato {no.join(", ")}.</div> : null;
}
// Statistiche coi buff del team e le sue passive, su ogni mostro che li riceve. Il buff SPD no:
// serve solo al calcolo dei turni, la SPD da leggere è quella delle rune (Flora, 1/1/2027).
function BuffLine({ u, on, units }) {
  const late = <span style={{ color: "var(--text-faint)" }}> dal 2° turno</span>, who = (b) => `Da ${b.from.map((j) => units[j].name).join(", ")}`;
  const parts = [(on.C || on.own > 0) && <span key="C" title={[on.C && who(on.C), on.own && `sua skill +${on.own}%`].filter(Boolean).join(", ")}>CRI Rate <b style={{ color: C.green }}>{Math.min(100, u.stats.critRate + (on.C?.pct || 0) + on.own)}%</b>{on.C?.late && late}</span>,
    ...[["A", "ATK"], ["D", "DEF"]].map(([b, name]) => on[b] && <span key={b} title={who(on[b])}>{name} <b style={{ color: C.green }}>+{on[b].pct}%</b>{on[b].late && late}</span>)].filter(Boolean);
  return parts.length ? <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 6 }}>Coi buff: {parts.flatMap((x, k) => (k ? [" · ", x] : [x]))}</div> : null;
}
export default function TeamResultView({ team, units, profiles, idx, turns, order, phone, sel, onSel }) {
  const orderOk = !turns || turns.ok;
  // La SPD che si vede in siege, con torre e leader.
  const shown = units.map((u, i) => siegeSpd(team.units[i], u.combat, u.base.spd));
  const grinds = units.reduce((a, u) => a + u.runes.reduce((x, r) => x + toGrind(r), 0), 0);
  const short = units.some((u) => u.short.length);
  const ord = orderOf(team) || units.map((_, i) => i);
  const team3 = whoHas(team.teamSets, units);
  // set di squadra scritto su uno con "o altro" ma finito su un altro: lì rendeva di più
  const gave = team3.flatMap((x) => { const from = team.units.findIndex((w, i) => i !== x.i && w.flex && w.setsOpt.includes(x.set) && !units[i].sets.includes(x.set)); return x.i >= 0 && from >= 0 ? [{ ...x, from }] : []; });
  const other = units.filter((u, i) => !hasSets(team.units[i].setsOpt.filter((s) => !gave.some((g) => g.from === i && g.set === s)), u.sets));
  // Solo quello che serve sapere (Flora, 2/1/2027: il resto prendeva spazio e basta).
  const red = "#ffb3b5", slip = turns?.ok ? turns.cuts.map((c) => c.from).filter((v) => v < units[ord[0]].combat - EVEN) : [], asked = units.some((u) => Object.values(u.mins).some(Boolean));
  const lines = [
    ...units.filter((u) => u.short.length).map((u) => [`${u.name}: mancano ${u.short.map((s) => `${fmt(s.k, s.min - s.v)} ${STAT_LABEL[s.k]}`).join(", ")}`, red]),
    !short && asked && ["Minimi raggiunti ✓", C.green],
    !orderOk && ["L'ordine dei turni non torna", red],
    turns?.ok && (slip.length ? [`Si infila chi ha almeno ${Math.min(...slip)} SPD in battaglia`, C.yellow] : ["Turni attaccati ✓", C.green]),
    ...team3.filter((x) => x.i < 0).map((x) => [`${x.set} manca: ricalcola`, red]),
    ...other.map((u) => [`${u.name}: ${team.units[units.indexOf(u)].flex ? `${team.units[units.indexOf(u)].setsOpt.join(" + ")} non bastava, ho usato altri set` : "hai cambiato i set, ricalcola"}`, C.yellow]),
    grinds > 0 && [`Grind da fare: ${grinds}, in verde sulle rune`, C.green],
  ].filter(Boolean);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: phone ? 8 : 12 }}>
      {(!phone || lines.length > 0) && <GamePanel gold={false} style={phone ? { padding: "8px 12px" } : undefined}>
        {!phone && <div title="In grande la SPD che leggi in siege, con torre 15% e leader" style={{ display: "flex", alignItems: "center", gap: 8 }}>
          {ord.map((j, i) => [units[j], j, i]).map(([u, j, i]) => (
            <span key={j} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
              {i > 0 && <span style={{ color: "var(--text-faint)" }}>{team.turns ? "›" : "·"}</span>}
              <GameMonster name={u.name} lead={team.units[j].lead} idx={idx} size={30} />
              <span style={{ lineHeight: 1.15, whiteSpace: "nowrap" }}><b style={{ display: "block" }}>{shown[j]}</b><span style={{ fontSize: 11, color: "var(--text-faint)" }}>{Math.round(u.stats.spd)} scheda</span></span>
            </span>
          ))}
        </div>}
        {lines.length > 0 && <div style={{ display: "flex", flexWrap: "wrap", columnGap: 14, fontSize: 12.5, lineHeight: 1.5, marginTop: phone ? 0 : 8 }}>{lines.map(([text, color]) => <div key={text} style={{ color }}>{text}</div>)}</div>}
      </GamePanel>}
      {phone && <UnitStrip units={team.units} sel={sel} onSel={onSel} idx={idx} ord={ord} notes={units.map((u, i) => ({ text: shown[i], sub: "SPD totale", color: u.short.some((s) => s.k === "spd") ? C.red : C.green }))} />}
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 12 }}>
      {units.map((u, i) => {
        if (phone && i !== sel) return null;
        const w = team.units[i];
        // verde = minimo raggiunto, rosso = sotto; le statistiche senza minimo restano neutre
        const reqUnit = { stats: Object.fromEntries(STAT_KEYS.filter((k) => u.mins[k]).map((k) => [k, { lvl: "range", opt: u.mins[k], acc: u.mins[k] }])) };
        const mine = w.art?.fx || [], fx = [...new Set([...mine, ...mainAuto(autoFx(w, i, profiles))])];
        return (
          <GamePanel key={i} gold={!!w.lead}>
            <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8 }}>
              <GameMonster name={u.name} lead={w.lead} idx={idx} size={42} />
              <div style={{ minWidth: 0 }}>
                <div className="f-display" style={{ fontSize: 15, marginBottom: 3 }}>{u.name}</div>
                <SetChip sets={u.sets} size={17} />
              </div>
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
