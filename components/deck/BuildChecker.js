"use client";
// Parte 2 del brief: "la mia build va bene?". Il giocatore scrive le sue
// statistiche (solo quelle con un requisito) nello stesso pannello del
// runaggio e il risultato si aggiorna mentre scrive.
import { useEffect, useMemo, useState } from "react";
import { GameMonster, GamePanel, StatPanel, SetChip, monsterOf, C, combatFromSheet, deckSpeedContext } from "./GameBits";
import { normalizeMonsterName } from "../../lib/textUtils";
import { evaluateTeam, STAT_KEYS, STAT_LABEL, STAT_PCT, STATUS_LABEL, setsLabel, DEFAULT_BASE } from "../../lib/presetReq";

// v2 (29/12/2026): si scrive solo il bonus verde, come lo mostra il gioco.
const STORE = (id) => `hwh_deck_check2_${id}`;
export const STATUS_COLOR = { opt: C.green, acc: C.yellow, no: C.red, nd: "var(--text-faint)" };

export function ScoreGauge({ score, status, size = 120 }) {
  const r = size * 0.4, cx = size / 2, cy = size / 2, len = 2 * Math.PI * r;
  const v = score == null ? 0 : Math.max(0, Math.min(100, score));
  const col = STATUS_COLOR[status] || "var(--text-faint)";
  return (
    <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} style={{ flexShrink: 0 }}>
      <circle cx={cx} cy={cy} r={r} fill="none" stroke="rgba(255,255,255,.08)" strokeWidth={size * 0.1} />
      <circle cx={cx} cy={cy} r={r} fill="none" stroke={col} strokeWidth={size * 0.1} strokeLinecap="round"
        strokeDasharray={`${(len * v) / 100} ${len}`} transform={`rotate(-90 ${cx} ${cy})`} style={{ transition: "stroke-dasharray .35s" }} />
      {/* tacca del 60: il minimo per usare il deck */}
      <line x1={cx + Math.sin((2 * Math.PI * 60) / 100) * (r - size * 0.08)} y1={cy - Math.cos((2 * Math.PI * 60) / 100) * (r - size * 0.08)}
        x2={cx + Math.sin((2 * Math.PI * 60) / 100) * (r + size * 0.08)} y2={cy - Math.cos((2 * Math.PI * 60) / 100) * (r + size * 0.08)} stroke={C.yellow} strokeWidth={2} />
      <text x={cx} y={cy + size * 0.06} textAnchor="middle" fontSize={size * 0.26} fontWeight={900} fill="#fff">{score == null ? "—" : score}</text>
      <text x={cx} y={cy + size * 0.22} textAnchor="middle" fontSize={size * 0.09} fill="rgba(255,255,255,.6)">/ 100</text>
    </svg>
  );
}

// Barra con due tacche (gialla = accettabile, verde = ottimale) e il segno del giocatore.
// Le rosse hanno una tacca sola: raggiunta o no.
export function StatBar({ label, v, red, acc, opt, pct }) {
  const top = Math.max(red ?? 0, opt ?? 0, v ?? 0) * 1.15 || 1;
  const lo = Math.min(...[red, acc, v].filter((x) => x != null)) * 0.8;
  const pos = (x) => `${Math.max(0, Math.min(100, ((x - lo) / (top - lo)) * 100))}%`;
  const ok = red != null ? v >= red : v >= opt ? "opt" : v >= acc ? "acc" : false;
  const col = red != null ? (ok ? C.red : "#777") : ok === "opt" ? C.green : ok === "acc" ? C.yellow : "#ff8a8a";
  const f = (x) => (x == null ? "—" : `${Math.round(x).toLocaleString("it-IT")}${pct ? "%" : ""}`);
  return (
    <div style={{ display: "grid", gridTemplateColumns: "78px 1fr 62px", alignItems: "center", gap: 6, fontSize: 11.5 }}>
      <span style={{ color: "var(--text-muted)" }}>{label}</span>
      <div style={{ position: "relative", height: 8, background: "rgba(255,255,255,.07)", borderRadius: 4 }}>
        {v != null && <div style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: pos(v), background: col, opacity: 0.55, borderRadius: 4 }} />}
        {red != null && <span title={`Obbligatorio: ${f(red)}`} style={{ position: "absolute", left: pos(red), top: -3, bottom: -3, width: 3, marginLeft: -1, background: C.red, borderRadius: 1 }} />}
        {acc != null && <span title={`Accettabile: ${f(acc)}`} style={{ position: "absolute", left: pos(acc), top: -3, bottom: -3, width: 3, marginLeft: -1, background: C.yellow, borderRadius: 1 }} />}
        {opt != null && <span title={`Ottimale: ${f(opt)}`} style={{ position: "absolute", left: pos(opt), top: -3, bottom: -3, width: 3, marginLeft: -1, background: C.green, borderRadius: 1 }} />}
        {v != null && <span title={`Tuo: ${f(v)}`} style={{ position: "absolute", left: pos(v), top: -5, width: 0, height: 0, marginLeft: -5, borderLeft: "5px solid transparent", borderRight: "5px solid transparent", borderTop: "7px solid #fff" }} />}
      </div>
      <span style={{ textAlign: "right", color: col, fontWeight: 800 }}>{f(v)}</span>
    </div>
  );
}

export function UnitBars({ reqUnit, ev }) {
  if (!reqUnit || !ev) return null;
  const rows = [];
  for (const k of STAT_KEYS) {
    const r = reqUnit.stats?.[k];
    if (!r) continue;
    const s = ev.stats[k] || {};
    rows.push(<StatBar key={k} label={STAT_LABEL[k]} v={s.v} red={r.lvl === "red" ? r.min : null} acc={r.lvl === "range" ? r.acc : null} opt={r.lvl === "range" ? r.opt : r.sug ?? null} pct={STAT_PCT[k]} />);
  }
  if (ev.tank) rows.push(<StatBar key="tank" label="HP effettivi" v={ev.tank.me} acc={ev.tank.acc} opt={ev.tank.opt} />);
  return <div style={{ display: "flex", flexDirection: "column", gap: 7 }}>{rows}</div>;
}

export function TeamResult({ deck, team, idx, title }) {
  const [showOk, setShowOk] = useState(false);
  if (!team) return null;
  const gravi = team.issues.filter((i) => i.sev === "grave");
  const migl = team.issues.filter((i) => i.sev === "improve");
  const ok = team.issues.filter((i) => i.sev === "ok");
  return (
    <GamePanel style={{ marginTop: 4 }}>
      {title && <div style={{ fontSize: 12, color: "var(--text-faint)", marginBottom: 4 }}>{title}</div>}
      <div style={{ display: "flex", gap: 16, alignItems: "center", flexWrap: "wrap" }}>
        <ScoreGauge score={team.score} status={team.status} />
        <div style={{ flex: "1 1 220px" }}>
          <div className="f-display" style={{ fontSize: 26, color: STATUS_COLOR[team.status], lineHeight: 1.1 }}>{STATUS_LABEL[team.status]}</div>
          <div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 3 }}>
            {team.status === "opt" ? "Tutti i valori ottimali raggiunti." : team.status === "acc" ? "Il deck si può usare. Sotto trovi cosa migliorare." : team.status === "no" ? "Così il deck non è pronto: guarda le mancanze in rosso." : ""}
          </div>
          <div style={{ display: "flex", gap: 10, marginTop: 10, flexWrap: "wrap" }}>
            {team.units.map((ev, i) => (
              <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 3, padding: 4, borderRadius: 10, outline: team.status !== "opt" && i === team.weakest ? `2px solid ${STATUS_COLOR[ev.status]}` : "none" }} title={i === team.weakest ? "È lui che decide il punteggio del team" : ""}>
                <GameMonster name={deck.units[i].name} lead={deck.units[i].lead} idx={idx} size={40} />
                <span style={{ fontSize: 10.5, fontWeight: 800, color: STATUS_COLOR[ev.status] }}>{ev.status === "nd" ? "—" : `${ev.score} · ${STATUS_LABEL[ev.status]}`}</span>
              </div>
            ))}
          </div>
        </div>
      </div>
      {gravi.length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: C.red, marginBottom: 4 }}>Mancanze gravi</div>
          {gravi.map((x, i) => <div key={i} style={{ fontSize: 12.5, color: "#ffb3b5", padding: "3px 0 3px 10px", borderLeft: `3px solid ${C.red}`, marginBottom: 3 }}>{x.text}</div>)}
        </div>
      )}
      {migl.length > 0 && (
        <div style={{ marginTop: 10 }}>
          <div style={{ fontSize: 12, fontWeight: 800, color: C.yellow, marginBottom: 4 }}>Da migliorare</div>
          {migl.map((x, i) => <div key={i} style={{ fontSize: 12.5, color: "#ffe6a0", padding: "3px 0 3px 10px", borderLeft: `3px solid ${C.yellow}`, marginBottom: 3 }}>{x.text}</div>)}
        </div>
      )}
      {ok.length > 0 && (
        <div style={{ marginTop: 8 }}>
          <button onClick={() => setShowOk((v) => !v)} style={{ background: "none", border: "none", color: "var(--text-faint)", fontSize: 11.5, padding: 0, cursor: "pointer" }}>{showOk ? "▾" : "▸"} {ok.length} punti a posto</button>
          {showOk && ok.map((x, i) => <div key={i} style={{ fontSize: 11.5, color: "#9fe3bf", opacity: 0.8, padding: "2px 0 2px 10px", borderLeft: `2px solid ${C.green}` }}>{x.text}</div>)}
        </div>
      )}
    </GamePanel>
  );
}

export default function BuildChecker({ deck, idx }) {
  const units = deck.units.slice(0, 3);
  const [data, setData] = useState(() => units.map(() => ({ set: "opt", stats: {} })));
  useEffect(() => {
    try {
      const raw = localStorage.getItem(STORE(deck.id));
      if (raw) { const d = JSON.parse(raw); if (Array.isArray(d) && d.length === units.length) setData(d); }
    } catch {}
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [deck.id]);
  const save = (next) => { setData(next); try { localStorage.setItem(STORE(deck.id), JSON.stringify(next)); } catch {} };
  const setStat = (i, k, v) => save(data.map((d, j) => (j === i ? { ...d, stats: { ...d.stats, [k]: v } } : d)));
  const setSet = (i, v) => save(data.map((d, j) => (j === i ? { ...d, set: v } : d)));

  // base della scheda per ogni mostro: il giocatore scrive solo il numero verde
  const bases = units.map((u) => monsterOf(idx, u.name)?.maxStats || null);
  const baseOf = (i, k) => bases[i]?.[k] ?? DEFAULT_BASE[k] ?? null;
  const players = useMemo(() => units.map((u, i) => {
    const ru = deck.req?.units?.[i];
    const d = data[i] || {};
    const sets = d.set === "acc" ? ru?.setsAcc || ru?.setsOpt : d.set === "other" ? ["__altro__"] : ru?.setsOpt;
    const stats = {};
    for (const k of STAT_KEYS) {
      const v = d.stats?.[k];
      if (v === "" || v == null || !Number.isFinite(Number(v))) continue;
      const b = baseOf(i, k);
      stats[k] = b != null ? b + Number(v) : Number(v); // senza base nota si prende il numero com'è
    }
    return { sets: sets || [], stats };
  }), [data, deck, idx]);
  // il totale serve anche al riquadro in galleria ("la tua: ...")
  useEffect(() => {
    try { localStorage.setItem(`hwh_deck_check_tot_${deck.id}`, JSON.stringify(players)); } catch {}
  }, [players, deck.id]);
  const filled = data.some((d) => Object.values(d.stats || {}).some((v) => v !== "" && v != null));
  const team = useMemo(() => (deck.req ? evaluateTeam(deck.req, players, units.map((u) => u.name)) : null), [players, deck]);

  if (!deck.req) return <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Questo deck non ha ancora i requisiti: il controllo si attiva quando un admin o un deck manager li inserisce.</p>;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      <div style={{ fontSize: 12.5, color: "var(--text-muted)", background: "rgba(255,210,74,.08)", border: "1px solid rgba(255,210,74,.35)", borderRadius: 8, padding: "7px 10px" }}>
        Apri il mostro in gioco e scrivi solo il <b style={{ color: C.green }}>numero verde</b> accanto a ogni statistica (es. SPD 100 <b style={{ color: C.green }}>+139</b> → scrivi <b>139</b>). Il totale lo calcola il sito. Valori della scheda, fuori dalla battaglia: senza torre e senza leader.
      </div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(260px, 1fr))", gap: 10 }}>
        {units.map((u, i) => {
          const ru = deck.req.units?.[i];
          const base = monsterOf(idx, u.name)?.maxStats || null;
          const ev = team?.units?.[i];
          return (
            <GamePanel key={i} style={{ minWidth: 0 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                <GameMonster name={u.name} lead={u.lead} idx={idx} size={38} />
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontWeight: 800, fontSize: 13, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.name}</div>
                  {filled && ev && ev.status !== "nd" && <div style={{ fontSize: 11, fontWeight: 800, color: STATUS_COLOR[ev.status] }}>{ev.score} · {STATUS_LABEL[ev.status]}</div>}
                </div>
              </div>
              {ru ? (
                <>
                  <select value={data[i]?.set || "opt"} onChange={(e) => setSet(i, e.target.value)} style={{ width: "100%", fontSize: 12, marginBottom: 8 }}>
                    <option value="opt">Set: {setsLabel(ru.setsOpt)}</option>
                    {ru.setsAcc && <option value="acc">Set: {setsLabel(ru.setsAcc)} (accettabile)</option>}
                    <option value="other">Un altro set</option>
                  </select>
                  <StatPanel reqUnit={ru} version="opt" base={base} compact
                    renderInput={(k, rq) => {
                      if (!rq) return null;
                      const b = baseOf(i, k);
                      const need = (x) => (b != null ? Math.max(0, x - b) : x);
                      const hint = rq.kind === "red" ? need(rq.value) : need(ru.stats[k].acc);
                      const v = data[i]?.stats?.[k];
                      const tot = v !== "" && v != null && Number.isFinite(Number(v)) && b != null ? b + Number(v) : null;
                      const pct = STAT_PCT[k] ? "%" : "";
                      return (
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
                          {b != null ? <span style={{ color: C.green, fontWeight: 800 }}>+</span> : <span style={{ fontSize: 10, color: C.yellow }} title="Base di questo mostro non ancora nel bestiario: qui scrivi il totale">tot.</span>}
                          <input type="number" inputMode="numeric" value={v ?? ""} placeholder={String(hint)}
                            onChange={(e) => setStat(i, k, e.target.value)}
                            style={{ width: 62, padding: "1px 5px", height: 22, fontSize: 12, borderColor: rq.color, background: "rgba(0,0,0,.25)", color: C.green }}
                            title={rq.kind === "red" ? `Obbligatorio: almeno +${need(rq.value)}${pct} (totale ${rq.value}${pct})` : `Accettabile +${need(ru.stats[k].acc)}${pct} · ottimale +${need(ru.stats[k].opt)}${pct}`} />
                          {tot != null && <span style={{ fontSize: 10.5, color: "var(--text-faint)" }}>= {Math.round(tot).toLocaleString("it-IT")}{pct}</span>}
                        </span>
                      );
                    }} />
                  {filled && ev && <div style={{ marginTop: 10 }}><UnitBars reqUnit={ru} ev={ev} /></div>}
                </>
              ) : <p style={{ fontSize: 12, color: "var(--text-faint)" }}>Nessun requisito per questo mostro.</p>}
            </GamePanel>
          );
        })}
      </div>
      {filled && <TurnCheck deck={deck} idx={idx} players={players} />}
      {filled ? <TeamResult deck={deck} team={team} idx={idx} /> : <p style={{ fontSize: 12, color: "var(--text-faint)", textAlign: "center" }}>Inizia a scrivere: il risultato compare qui.</p>}
    </div>
  );
}

// Controllo dell'ordine dei turni con la SPD scritta dal giocatore: in
// battaglia (torre + leader) ognuno deve stare sotto quello prima di lui,
// idealmente di 1 (Flora, 29/12/2026).
function TurnCheck({ deck, idx, players }) {
  const { order, leadSpd } = deckSpeedContext(deck, idx, normalizeMonsterName);
  if (!order) return null;
  const three = deck.units.slice(0, 3);
  const combat = three.map((u, i) => {
    const base = monsterOf(idx, u.name)?.maxStats?.spd;
    const swift = (players[i]?.sets || []).filter((x) => x === "Swift").length ? 25 : 0;
    return combatFromSheet(players[i]?.stats?.spd, base, swift, leadSpd[i] || 0);
  });
  if (order.some((k) => combat[k] == null)) return null;
  const msgs = [];
  let ok = true;
  for (let j = 1; j < 3; j++) {
    const a = order[j - 1], b = order[j];
    if (combat[b] >= combat[a]) {
      ok = false;
      msgs.push(`${three[b].name} va più veloce di ${three[a].name}: deve stare sotto di almeno 1, togli ${combat[b] - combat[a] + 1} SPD a ${three[b].name} (o aggiungile a ${three[a].name}).`);
    } else if (combat[a] - combat[b] > 1) {
      msgs.push(`${three[b].name} può salire fino a ${combat[a] - 1} in battaglia (+${combat[a] - combat[b] - 1} SPD) restando dopo ${three[a].name}.`);
    }
  }
  return (
    <GamePanel>
      <div style={{ fontSize: 12, color: "var(--text-faint)", marginBottom: 6 }}>Ordine dei turni (SPD in battaglia, con torre e leader)</div>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        {order.map((k, j) => (
          <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
            {j > 0 && <span style={{ color: "var(--text-faint)" }}>›</span>}
            <GameMonster name={three[k].name} lead={three[k].lead} idx={idx} size={30} />
            <b style={{ color: C.red }}>{combat[k]}</b>
          </span>
        ))}
        <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, color: ok ? C.green : C.red }}>{ok ? "✓ ordine giusto" : "✗ ordine sbagliato"}</span>
      </div>
      {msgs.map((m, i) => <div key={i} style={{ fontSize: 12, color: ok ? C.yellow : "#ffb3b5", marginTop: 6 }}>{m}</div>)}
    </GamePanel>
  );
}
