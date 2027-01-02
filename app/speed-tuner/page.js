"use client";
import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import dynamic from "next/dynamic";
import Header from "../../components/Header";
import LoadingScreen from "../../components/LoadingScreen";
import NumStep, { useNarrow, useTouch } from "../../components/NumStep";
import { unitFromShape } from "../../lib/speedTunerUnit";
import {
  combatSpeed, speedBuffPct, liveSpeed, autoLead, leadFor, simulate, defIgnore,
  chillBuffsOf, allyBuffsOf, buffSpdOf, MAX_ALLY_BUFFS, DEFAULT_TOWER_BY_MODE, landChance, spdDmgBonus,
} from "../../lib/speedTunerCalc";

// SPEED TUNER (21/12/2026, Flora + Roberto). Impaginazione ispirata a SWCalc:
// due squadre (verde = noi, rossa = nemico), schede mostro, timeline a tick.
// Le formule e le loro fonti sono in lib/speedTunerCalc.js.
// Visibile a tutti i membri e al rank Accademia (che vede SOLO questo).

// Si scarica solo quando serve: la pagina è pubblica e chi è fuori non lo vede.
const TeamLoader = dynamic(() => import("../../components/TeamLoader"), { ssr: false });
const STORE_KEY = "hwh_speed_tuner_v1";
const TEAMS = [
  { id: "green", label: "Green team", color: "var(--green)", soft: "var(--green-soft)" },
  { id: "red", label: "Red team", color: "var(--red)", soft: "var(--red-soft)" },
];
const BLUE = "#4d7ec2";
// Pulsanti barra (ATK bar, Barra a sé, Fast Pace...) bianchi, per non confonderli col LEAD dorato (Flora, 31/12/2026).
const BAR_WHITE = "#ecebf3";
const BLUE_SOFT = "rgba(77,126,194,.22)";
// Contenuto UNICO per tutta la pagina (le due squadre giocano la stessa
// cosa): Siege 3 mostri, Arena 4, Dungeon 5. Cambiarlo svuota tutto.
const MODES = [
  { id: "siege", label: "Siege", max: 3 },
  { id: "arena", label: "Arena", max: 4 },
  { id: "dungeon", label: "Dungeon", max: 5 },
];
const maxFor = (mode) => MODES.find((m) => m.id === mode)?.max ?? 3;
const blankUnit = (name) => ({ key: newKey(), name, plus: "", eff: "", swift: false, receivesBuff: true, chillBuffs: 2, baseManual: "" });
const emptyTeam = () => ({ units: [], leadOverride: "", tower: "" });
const num = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };
const fmt = (v) => (Math.round(v * 100) / 100).toLocaleString("it-IT", { maximumFractionDigits: 2 });
let keySeq = 1;
const newKey = () => `u${Date.now().toString(36)}${keySeq++}`;

// Icone degli effetti del gioco (da SWARFARM, vedi sync): speed buff,
// Immunity, Shield. Se un'icona manca o non si carica resta il simbolo/lettera.
// DEF ignorata turno per turno dalla timeline: key del mostro -> [{ n, pct, foe, foeBuffed, foeName }].
const DefCtx = createContext(new Map());
const FxCtx = createContext(null);
function FxIcon({ kind, fallback, title, size = 13 }) {
  const fx = useContext(FxCtx);
  const [bad, setBad] = useState(false);
  const src = fx?.[kind];
  if (!src || bad) return fallback;
  return <img src={src} alt={title || kind} title={title} width={size} height={size} onError={() => setBad(true)} style={{ verticalAlign: "middle", borderRadius: 2, flexShrink: 0 }} />;
}

export default function SpeedTunerPage() {
  const [user, setUser] = useState(null);
  const [db, setDb] = useState(null);
  // Telefono o tablet in orizzontale: un team sotto l'altro, 3 mostri per riga (Flora, 31/12/2026).
  const phone = useNarrow(640), touch = useTouch(), land = touch && !phone;
  const [state, setState] = useState(() => ({ mode: "siege", green: emptyTeam(), red: emptyTeam(), ticks: "" }));
  const loaded = useRef(false);
  const [loader, setLoader] = useState(null); // "green" | "red": dove va il team preso da un altro tool

  useEffect(() => {
    // Pagina pubblica: chi non ha un account la usa lo stesso (senza menu del sito).
    fetch("/api/me").then((r) => r.json()).then((d) => setUser(d.user && d.user.status === "approved" ? d.user : false)).catch(() => setUser(false));
    // Conteggio utilizzo per l'Admin: una chiamata, senza aspettarla; se
    // fallisce non succede niente. Codice anonimo del browser per contare gli
    // esterni una volta sola (niente dati personali).
    try {
      let vid = localStorage.getItem("hwh_st_vid");
      if (!vid) { vid = (crypto.randomUUID?.() || String(Math.random()).slice(2)).replace(/[^\w-]/g, "").slice(0, 36); localStorage.setItem("hwh_st_vid", vid); }
      fetch("/api/speed-tuner/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ev: "open", vid }), keepalive: true }).catch(() => {});
    } catch { /* niente */ }
    fetch("/api/speed-tuner/monsters").then((r) => r.json()).then((d) => setDb(d.monsters ? d : { monsters: [], hasSkills: false }));
    try {
      const saved = JSON.parse(localStorage.getItem(STORE_KEY) || "null");
      if (saved?.green && saved?.red) setState({ ...saved, mode: saved.mode || (() => { const n = Math.max(saved.green.units?.length || 0, saved.red.units?.length || 0); return n >= 5 ? "dungeon" : n === 4 ? "arena" : "siege"; })(), ticks: saved.ticks === 40 ? "" : saved.ticks ?? "" }); // 40 era il vecchio fisso: ora automatico
    } catch { /* storage non disponibile: si parte vuoti */ }
    loaded.current = true;
  }, []);
  useEffect(() => {
    if (!loaded.current) return;
    try { localStorage.setItem(STORE_KEY, JSON.stringify(state)); } catch { /* niente */ }
  }, [state]);

  // Per nome; anche il nome collab/normale unito (es. "Rigna" -> Water Ciri),
  // così le squadre salvate prima del merge si trovano ancora.
  const byName = useMemo(() => {
    const map = new Map();
    for (const m of db?.monsters || []) { map.set(m.n, m); for (const a of m.alt || []) if (!map.has(a)) map.set(a, m); }
    return map;
  }, [db]);
  // Forme dello stesso mostro (Flora, 22/12/2026): stessa famiglia + stesso
  // elemento -> base / 1A / 2A (o base / awaken). Per ogni forma si prende la
  // voce senza "(ID …)" se ce n'è una.
  const formsOf = useMemo(() => {
    const groups = new Map();
    for (const m of db?.monsters || []) {
      if (m.f == null || m.aw == null) continue;
      const k = `${m.f}|${m.e}`;
      if (!groups.has(k)) groups.set(k, new Map());
      const g = groups.get(k);
      const cur = g.get(m.aw);
      if (!cur || (/\(ID \d+\)$/.test(cur.n) && !/\(ID \d+\)$/.test(m.n))) g.set(m.aw, m);
    }
    return (m) => {
      if (!m || m.f == null) return null;
      const g = groups.get(`${m.f}|${m.e}`);
      if (!g || g.size < 2) return null;
      const has2 = g.has(2);
      // Pulsanti delle forme solo se hanno preso una forma "a metà" (Flora, 31/12/2026):
      // la base, oppure la prima awaken quando esiste la 2A. Sulla forma finale niente.
      if (m.aw === 2 || (m.aw === 1 && !has2)) return null;
      const label = (aw) => (aw === 0 ? "base" : aw === 2 ? "2A" : has2 ? "1A" : "awaken");
      return [...g.entries()].sort((a, b) => a[0] - b[0]).map(([aw, x]) => ({ aw, label: label(aw), name: x.n, active: aw === m.aw }));
    };
  }, [db]);
  const byCom = useMemo(() => new Map((db?.monsters || []).filter((m) => m.c != null).map((m) => [m.c, m])), [db]);
  const [dungeons, setDungeons] = useState(null);
  const [extra, setExtra] = useState({}); // boss non giocabili: com2usId -> [nome, icona]
  // Nome + icona di un nemico: dal bestiario, altrimenti dai boss salvati a parte.
  const enemyInfo = (com) => {
    const m = byCom.get(com);
    if (m) return { n: m.n, i: m.i };
    const x = extra[com];
    return x ? { n: x[0], i: x[1] } : { n: `Nemico ${com ?? "?"}`, i: null };
  };
  useEffect(() => {
    if (state.mode !== "dungeon" || dungeons) return;
    fetch("/api/speed-tuner/dungeons").then((r) => r.json()).then((d) => { setDungeons(d.dungeons || []); setExtra(d.extra || {}); }).catch(() => setDungeons([]));
  }, [state.mode]);

  // Dati del mostro dalla sync (aggiornati con le patch) + campi della scheda.
  function enrich(u, teamUnits) {
    const m = byName.get(u.name) || {};
    const auto = unitFromShape(m, u, { mode: state.mode || "siege", adv: !!(state.advanced || state.effects) });
    // Barra coi suoi skill-up, anche negli eventi di ADVANCED.
    const mUp = { ...m, a: auto.support?.atbAllPct ?? m.a, o: auto.support?.atbOnePct ?? m.o };
    const counted = !!buffSpdOf(u.name); // Elsharion e Miles: la speed per i buff ha già il suo contatore
    return {
      ...u,
      element: m.e || null,
      base: u.baseManual != null && u.baseManual !== "" ? num(u.baseManual) : m.s ?? 0,
      baseKnown: m.s != null,
      icon: m.i || u.icon || null,
      icon2: m.ai || null, // collab unito: seconda metà dell'icona
      altNames: m.alt || null,
      displayName: m.n || u.name,
      forms: u.fixedSpeed ? null : formsOf(m),
      leaderSkill: m.l ? { attribute: "Attack Speed", ...m.l } : null,
      // Speed buff a sé stesso e speed che si accumula in battaglia (da SWARFARM).
      // Agrius: tutta la passiva (speed buff a sé + DEF) solo contro i boss (Flora, 29/12/2026).
      ...auto,
      // ADVANCED (Flora, 29/12/2026): eventi di battaglia messi a mano, solo se acceso.
      spdEvent: counted ? null : m.ev || aeSpd(m.ae),
      advEv: counted && m.ae ? { ...m.ae, spd: undefined } : m.ae || null,
      advSpd: (state.advanced || state.effects) && u.fixed == null && !u.fixedSpeed && u.advSpdOn ? advSpdOf(u, counted ? null : m.ev || aeSpd(m.ae)) : null,
      advBar: (state.advanced || state.effects) && u.fixed == null && !u.fixedSpeed && u.advBarOn ? advBarOf(u, m.ae) : null,
      advAlly: (state.advanced || state.effects) && u.fixed == null && !u.fixedSpeed && u.advAllyOn ? advAllyOf(u, mUp) : null,
      advBuff: (state.advanced || state.effects) && u.fixed == null && !u.fixedSpeed && u.advBuffOn ? advBuffOf(u, m.ae) : null,
      advPush: (state.advanced || state.effects) && u.fixed == null && !u.fixedSpeed && u.advPushOn ? advPushOf(u, m.ae) : null,
      advSteal: (state.advanced || state.effects) && u.fixed == null && !u.fixedSpeed && u.advStealOn && buffSpdOf(u.name)?.steal ? advStealOf(u) : null,
      fixed: u.fixedSpeed != null && u.fixedSpeed !== "" ? num(u.fixedSpeed) : null, // nemico di dungeon: speed già finale
      teamSize: teamUnits.length,
    };
  }

  const computed = useMemo(() => {
    const out = {};
    for (const t of TEAMS) {
      const team = state[t.id];
      const units = team.units.map((u) => enrich(u, team.units));
      const mode = state.mode || "siege";
      const tower = team.tower === "" || team.tower == null ? DEFAULT_TOWER_BY_MODE[mode] : num(team.tower);
      const auto = autoLead(units, mode);
      const override = team.leadOverride !== "" && team.leadOverride != null ? { amount: num(team.leadOverride), element: null } : null;
      const lead = override || auto;
      const hasBuffGiver = units.some((u) => u.support?.buff || u.support?.fastPace || u.support?.oneBuff);
      for (const u of units) {
        u.lead = leadFor(u, lead);
        u.total = u.fixed != null ? u.fixed : combatSpeed({ base: u.base, plus: u.plus, swift: u.swift, lead: u.lead, tower });
        // Chi dà lo speed buff alla squadra lo riceve sempre anche lui (Flora, 31/12/2026).
        u.givesBuff = !!u.support?.buff && !u.support?.buffNoSelf;
        u.receivesBuff = u.givesBuff || u.receivesBuff !== false;
        u.start = liveSpeed(u, false);
      }
      // Speed col buff della squadra; a Elsharion e Miles contano anche i buff che prendono gli altri.
      const nBuffed = units.some((u) => u.support?.buff) ? units.filter((u) => u.receivesBuff).length : 1;
      for (const u of units) u.buffed = hasBuffGiver && u.receivesBuff ? liveSpeed(u, true, 0, false, nBuffed) : null;
      out[t.id] = {
        units, auto, lead, hasBuffGiver, mode, tower,
        supports: units.filter((u) => u.support || u.selfBuff || u.stack),
      };
    }
    return out;
  }, [state, byName, db]);

  const sim = useMemo(() => {
    const all = [];
    // In Siege/Arena l'avversario è facoltativo: chiuso = non entra nella timeline.
    const redOn = state.mode === "dungeon" || !!state.redOpen;
    TEAMS.forEach((t) => { if (t.id === "red" && !redOn) return; computed[t.id].units.forEach((u, i) => all.push({ ...u, team: t.id, order: i })); });
    const teams = {};
    // Tick: a mano se scritti, altrimenti automatici = finché TUTTI i mostri
    // hanno fatto 2 turni (primo giro + inizio del secondo), niente di più.
    const manual = num(state.ticks) ? Math.min(120, Math.max(5, num(state.ticks))) : null;
    function segment(units, init) {
      // I tick scritti a mano decidono solo quante colonne si vedono. Speed nei riquadri,
      // icone, scaletta e DEF ignorata si leggono dalla battaglia intera (`seen`): con
      // "Tick 5" chi non faceva in tempo a muovere restava scritto senza speed buff
      // (Roberto, 1/1/2027: Orochi 340 invece di 442, ma la barra saliva già giusta).
      const whole = simulate(units, teams, 120, init);
      const full = manual ? simulate(units, teams, manual, init) : whole;
      let auto = 120;
      const counts = new Map(units.map((u) => [u.key, 0]));
      for (let t = 0; units.length && t < 120; t++) {
        for (const u of units) if (whole.get(u.key)[t].acted) counts.set(u.key, counts.get(u.key) + 1);
        if ([...counts.values()].every((c) => c >= 2)) { auto = t + 1; break; }
      }
      const cut = manual ?? auto;
      const seen = new Map([...whole].map(([k, r]) => [k, r.slice(0, Math.max(cut, auto))]));
      const rows = new Map([...full].map(([k, r]) => [k, r.slice(0, cut)]));
      // Scaletta (Roberto, 21/12/2026): ogni mostro con la speed con cui fa il
      // SUO PRIMO turno. Se a quel turno ha già lo speed buff -> speed buffata
      // (sale in scaletta); chi il buff lo mette (Adriana) al primo turno non
      // ce l'ha -> speed normale. Righe dalla più veloce alla più lenta.
      const firstCell = (u) => whole.get(u.key).find((x) => x.acted);
      const firstTurn = (u) => firstCell(u)?.acted ?? Infinity;
      const firstBuffed = new Map(units.map((u) => [u.key, !!firstCell(u)?.buffed]));
      const boxSpeed = new Map(units.map((u) => [u.key, u.buffSpd ? liveSpeed(u, firstBuffed.get(u.key), 0, false, firstCell(u)?.othersBuffed || 0) : firstBuffed.get(u.key) ? liveSpeed(u, true) : u.start]));
      // Scaletta = ordine VERO del primo giro (Flora/Roberto, 23/12/2026):
      // in cima chi fa #1, poi #2, #3... calcolato con buff e barre attivi o
      // spenti come sono impostati, uguale con qualsiasi numero di tick.
      const order = [...units].sort((a, b) => firstTurn(a) - firstTurn(b) || boxSpeed.get(b.key) - boxSpeed.get(a.key) || (a.team === b.team ? a.order - b.order : a.team === "green" ? -1 : 1));
      // Momenti in cui chi li dà usa speed buff e barra (anche più volte, con la ricarica).
      const events = full.uses
        .filter((x) => x.tick <= cut)
        .map((x) => ({ team: x.team, kind: x.kind, tick: x.tick, pct: x.pct, who: x.who, name: units.find((u) => u.key === x.key)?.name || "?", target: x.target ? units.find((u) => u.key === x.target)?.name : null }));
      return { rows, seen, order, events, cd: full.cd, targets: full.targets, firstBuffed, boxSpeed };
    }
    // Dungeon: il piano si gioca ondata per ondata con LO STESSO team. A ogni
    // ondata barre da 0 e buff cancellati (Flora, 21/12/2026), ma le ricariche
    // delle skill continuano dall'ondata prima.
    const waveNums = [...new Set(all.filter((u) => u.team === "red" && u.wave != null).map((u) => u.wave))].sort((x, y) => x - y);
    if (state.mode === "dungeon" && waveNums.length) {
      const green = all.filter((u) => u.team === "green");
      const segs = [];
      let cd = {};
      let targets = {};
      for (const w of waveNums) {
        // Ricariche NON portate avanti: quanto dura un'ondata dipende da quando
        // muoiono i nemici, che qui non si simula. Da un taglio arbitrario della
        // timeline uscivano ricariche finte (es. Konamiya ferma 2 turni). In
        // pratica ogni ondata parte come la prima (Flora, 21/12/2026).
        const seg = segment([...green, ...all.filter((u) => u.team === "red" && u.wave === w)], { cd: {}, targets });
        targets = seg.targets;
        segs.push({ ...seg, cdIn: Object.entries(cd).filter(([, v]) => v.buff > 0 || v.all > 0 || v.one > 0).map(([k, v]) => ({ name: green.find((u) => u.key === k)?.name || "?", turns: Math.max(v.buff, v.all, v.one) })), title: w === waveNums[waveNums.length - 1] && waveNums.length > 1 ? `Ondata ${w} (boss)` : `Ondata ${w}` });
        cd = seg.cd;
      }
      return { segments: segs };
    }
    return { segments: [segment(all, {})] };
  }, [computed, state]);

  const defTurns = useMemo(() => {
    const out = new Map();
    // Tutte le ondate (dungeon/piani): il bersaglio può stare in un'ondata dopo la prima.
    for (const seg of sim.segments || []) {
      for (const [k, r] of seg.seen) {
        const list = r.filter((c) => c.acted && c.defIgn).map((c) => ({ n: c.acted, ...c.defIgn }));
        if (list.length && !out.has(k)) out.set(k, list);
      }
    }
    return out;
  }, [sim]);

  // ----- modifiche allo stato -----
  const setTeam = (tid, patch) => setState((s) => ({ ...s, [tid]: { ...s[tid], ...patch } }));
  const setUnit = (tid, key, patch) => setState((s) => ({
    ...s, [tid]: { ...s[tid], units: s[tid].units.map((u) => (u.key === key ? { ...u, ...patch } : u)) },
  }));
  function addUnit(tid, name) {
    setState((s) => {
      const team = s[tid];
      if (team.units.length >= maxFor(s.mode)) return s;
      // Cambia la squadra: il lead scritto a mano si azzera e torna automatico.
      return { ...s, [tid]: { ...team, units: [...team.units, blankUnit(name)], leadOverride: "" } };
    });
  }
  // Modalità Dungeon: il Red team si riempie con un'ondata vera del piano.
  function loadWave(enemies) {
    setState((s) => ({
      ...s,
      red: {
        ...emptyTeam(),
        units: enemies.map(([com, spd, wave]) => {
          const m = enemyInfo(com);
          return { key: newKey(), name: m.n, icon: m.i, wave, fixedSpeed: spd ?? "", receivesBuff: true, plus: "", eff: "", swift: false, baseManual: "" };
        }),
      },
    }));
  }

  // Team preso da un altro tool: solo i mostri, leader per primo, tutto il resto vuoto.
  // La torre resta quella già scritta: è della gilda, non del team.
  function loadTeam(tid, names) {
    if (state[tid].units.length && !confirm(`Sostituire il ${tid === "red" ? "Red" : "Green"} team?`)) return;
    setState((s) => ({ ...s, [tid]: { ...emptyTeam(), tower: s[tid].tower, units: names.slice(0, maxFor(s.mode)).map(blankUnit) } }));
    setLoader(null);
  }

  // Copia un team nell'altro (Flora, 21/12/2026): stessi mostri, +SPD, Swift,
  // SPD eff, buff, lead e torre, così non si riscrive niente. Chiavi nuove.
  function copyTeam(from, to) {
    const src = state[from];
    if (!src.units.length) return;
    if (state[to].units.length && !confirm(`Sostituire il ${to === "red" ? "Red" : "Green"} team con una copia del ${from === "red" ? "Red" : "Green"} team?`)) return;
    setState((s) => ({
      ...s,
      ...(to === "red" ? { redOpen: true } : {}),
      [to]: {
        ...s[from],
        units: s[from].units.slice(0, maxFor(s.mode)).map((u) => ({ ...u, key: newKey(), wave: undefined, fixedSpeed: "" })),
      },
    }));
  }

  function removeUnit(tid, key) {
    setState((s) => {
      const team = s[tid];
      return {
        ...s, [tid]: {
          ...team, units: team.units.filter((u) => u.key !== key), leadOverride: "",
        },
      };
    });
  }

  if (user === null || !db) return <LoadingScreen />;
  const enemyOf = (tid) => (tid === "green" ? "red" : "green");
  const act = { padding: phone ? "2px 6px" : "2px 7px", fontSize: 11 }; // tasti in alto di ogni team: una riga sola anche su telefono

  return (
    <FxCtx.Provider value={db?.fx || null}><DefCtx.Provider value={defTurns}>
    <div>
      {user ? <Header user={user} /> : (
        <div style={{ borderBottom: "1px solid var(--border-soft)", background: "var(--bg-soft)", padding: "10px 20px", display: "flex", alignItems: "center", gap: 10 }}>
          <img src="/logo.jpg" alt="" style={{ width: 30, height: 30, borderRadius: 999, border: "1px solid var(--gold)" }} />
          <span className="f-display" style={{ color: "var(--gold)" }}>Hunters Wars</span>
          <div style={{ flex: 1 }} />
          <a href="/login" className="f-mono" style={{ fontSize: 11.5, color: "var(--text-faint)" }}>Membri della gilda: accedi</a>
        </div>
      )}
      <div style={{ maxWidth: 1280, margin: "0 auto", padding: "14px 16px 40px" }}>
        <div style={{ display: "flex", alignItems: "baseline", gap: 12, marginBottom: 10, flexWrap: "wrap" }}>
          <h1 className="f-display" style={{ margin: 0, fontSize: 22 }}>⏱ Speed Tuner</h1>
          {!db.hasSpeed && (
            <span style={{ fontSize: 12, color: "var(--ember)" }}>
              Le speed base non sono ancora sincronizzate: un Admin deve rilanciare la sincronizzazione dei mostri. Intanto puoi scrivere la base a mano.
            </span>
          )}
          <div style={{ display: "flex", gap: 4 }}>
            {MODES.map((m) => (
              <button
                key={m.id}
                className={`btn ${state.mode === m.id ? "btn-gold" : "btn-ghost"}`}
                style={{ padding: "4px 12px", fontSize: 12.5 }}
                onClick={() => {
                  if (state.mode === m.id) return;
                  const full = state.green.units.length || state.red.units.length;
                  if (full && !confirm(`Passare a ${m.label}? Le squadre si svuotano.`)) return;
                  setState({ mode: m.id, green: emptyTeam(), red: emptyTeam(), ticks: "", effects: state.effects, advanced: state.advanced });
                  try { fetch("/api/speed-tuner/track", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ev: "mode", mode: m.id }), keepalive: true }).catch(() => {}); } catch { /* niente */ }
                }}
              >{m.label}</button>
            ))}
          </div>
          <div style={{ flex: 1 }} />
          <button className="btn btn-ghost" onClick={() => { if (confirm("Svuotare entrambe le squadre?")) setState({ mode: state.mode, green: emptyTeam(), red: emptyTeam(), ticks: state.ticks, effects: state.effects, advanced: state.advanced }); }}>Azzera tutto</button>
        </div>

        {/* ADVANCED sopra tutto, prima delle squadre (Flora, 31/12/2026). Opzione "Effetti" (25/12/2026): ACC/RES,
            stun/pushback delle skill e Despair, per ogni mostro, divisi per team. */}
        {/* ADVANCED (Flora, 29/12/2026): gli eventi di battaglia il tool li ignora;
            chi vuole essere preciso li mette a mano qui. */}
        {!(state.advanced || state.effects) && (
          <button className="btn btn-ghost" style={{ marginBottom: 12 }}
            title="Per chi vuole essere super preciso: effetti sui nemici (pushback, ruba barra, slow, stun, Despair) ed eventi in battaglia"
            onClick={() => setState((s) => ({ ...s, advanced: true, effects: true }))}>＋ ADVANCED: effetti ed eventi in battaglia</button>
        )}
        {(state.advanced || state.effects) && (
          <div className="card" style={{ marginBottom: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 4 }}>
              <div style={{ fontWeight: 700 }}>ADVANCED: effetti ed eventi in battaglia</div>
              <div style={{ flex: 1 }} />
              <button className="btn btn-ghost" style={{ padding: "2px 7px", fontSize: 11 }} title="Chiudi: la timeline torna senza eventi"
                onClick={() => setState((s) => ({ ...s, advanced: false, effects: false }))}>Chiudi</button>
            </div>
            <div style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 6 }}>
              <b>Effetti</b>: acceso = la timeline mostra cosa succede <b>se entra</b> (% = skill × (100% − resistenza); resistenza = RES bersaglio − ACC, min 15%), ogni volta che la skill è pronta.{" "}
              <b>Eventi</b>: il tool non sa quando succedono (uccisioni, critici, stati, HP…), lo dici tu. <b>Speed extra</b> vale dal suo turno N in poi; <b>Barra a sé</b> e <b>Toglie barra</b> scattano alla fine dei suoi turni scelti (100% a sé = turno extra). Se il mostro ha una frase così nelle skill, il numero è già scritto.
            </div>
            {TEAMS.filter((t) => t.id === "green" || state.mode === "dungeon" || state.redOpen).map((t) => {
              const list = computed[t.id].units.filter((u) => u.fixed == null);
              if (!list.length) return null;
              return (
                <div key={t.id} style={{ marginBottom: 10 }}>
                  <div style={{ fontSize: 12, fontWeight: 700, color: t.color, marginBottom: 4 }}>{t.label}</div>
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(250px, 1fr))", gap: 6 }}>
                    {list.map((u) => (
                      <div key={u.key} style={{ border: `1px solid ${t.color}`, borderRadius: 7, padding: 5, background: "var(--bg-soft)" }}>
                        <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
                          <Icon src={u.icon} src2={u.icon2} name={u.displayName} el={u.element} size={18} />
                          <span style={{ fontSize: 11, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>{u.displayName}</span>
                        </div>
                        <EffectsRow u={u} enemies={computed[enemyOf(t.id)]} foeLabel={t.id === "green" ? "Red" : "Green"} onUnit={(p) => setUnit(t.id, u.key, p)} />
                        <div style={{ fontSize: 9.5, fontWeight: 700, color: "var(--text-faint)", margin: "6px 0 0", borderTop: "1px solid var(--border)", paddingTop: 4 }}>Eventi in battaglia</div>
                        <AdvancedRow u={u} mates={list.filter((x) => x.key !== u.key)} enemies={computed[enemyOf(t.id)]} onUnit={(p) => setUnit(t.id, u.key, p)} />
                      </div>
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
        <div style={{ display: "grid", gap: 12, alignItems: state.mode === "dungeon" ? "start" : "stretch",
          // Verde e rosso affiancati (Flora, 21/12/2026); su schermi stretti uno sotto l'altro.
          // Avversario chiuso in Siege/Arena: il verde prende tutta la riga.
          gridTemplateColumns: land ? "minmax(0, 1fr)" : (state.mode !== "dungeon" && !state.redOpen) ? "1fr" : "repeat(auto-fit, minmax(min(100%, 520px), 1fr))" }}>
          {TEAMS.map((t) => (t.id === "red" && state.mode !== "dungeon" && !state.redOpen) ? (
            <button key="red" className="btn btn-ghost" style={{ justifySelf: "start", alignSelf: "start", color: "var(--red)", borderColor: "var(--red)" }}
              onClick={() => setState((s) => ({ ...s, redOpen: true }))}
              title="Serve solo per vedere se un nemico ti cutta o per la DEF di Ciri/Rigna">
              ＋ Avversario (facoltativo){state.red.units.length ? ` · ${state.red.units.length} mostri salvati` : ""}
            </button>
          ) : (
            <div key={t.id} style={{ display: "grid", minWidth: 0 }}>
            <TeamPanel pair={state.mode !== "dungeon" && !!state.redOpen}
              actions={<>
                {/* Solo chi vede gli altri tool: non gli esterni né l'Accademia. */}
                {user && user.role !== "academy" && (t.id === "green" || state.mode !== "dungeon") && (
                  <button className="btn btn-ghost" style={act} onClick={() => setLoader(t.id)}>{phone ? "Carica" : "Carica team"}</button>
                )}
                {state[t.id].units.length > 0 && (
                  <button className="btn btn-ghost" style={act}
                    onClick={() => { if (confirm(`Svuotare solo il ${t.label}?`)) setState((s) => ({ ...s, [t.id]: emptyTeam() })); }}
                    title="Toglie tutti i mostri solo da questo team">Svuota</button>
                )}
                {state.mode !== "dungeon" && state[t.id].units.length > 0 && (
                  <button className="btn btn-ghost" style={act}
                    onClick={() => copyTeam(t.id, enemyOf(t.id))}
                    title="Copia mostri e impostazioni nell'altro team">⧉ Copia nel {t.id === "green" ? "Red" : "Green"}</button>
                )}
                {t.id === "red" && state.mode !== "dungeon" && (
                  <button className="btn btn-ghost" style={{ ...act, marginLeft: "auto" }}
                    onClick={() => setState((s) => ({ ...s, redOpen: false }))} title="Chiudi avversario: la timeline torna solo al tuo team" aria-label="Chiudi avversario">{phone ? "✕" : "✕ Chiudi"}</button>
                )}
              </>}
              key={t.id} max={maxFor(state.mode)}
              onLeader={(k) => setState((s) => { const us = s[t.id].units; const u = us.find((x) => x.key === k); return { ...s, [t.id]: { ...s[t.id], leadOverride: "", units: [u, ...us.filter((x) => x.key !== k)] } }; })}
              dungeonPicker={state.mode === "dungeon" && t.id === "red" ? <DungeonPicker dungeons={dungeons} enemyInfo={enemyInfo} onLoad={loadWave} /> : null} t={t} team={state[t.id]} comp={computed[t.id]} monsters={db.monsters}
              enemies={computed[enemyOf(t.id)]}
              onTeam={(p) => setTeam(t.id, p)} onUnit={(k, p) => setUnit(t.id, k, p)}
              onAdd={(n) => addUnit(t.id, n)} onRemove={(k) => removeUnit(t.id, k)}
            />
            </div>
          ))}
        </div>

        {loader && <TeamLoader title={`Carica nel ${loader === "red" ? "Red" : "Green"} team`} monsters={db.monsters} onClose={() => setLoader(null)} onPick={(names) => loadTeam(loader, names)} />}
        <Timeline sim={sim} ticks={state.ticks} onTicks={(v) => setState((s) => ({ ...s, ticks: v }))} />
      </div>
    </div>
    </DefCtx.Provider></FxCtx.Provider>
  );
}

function TeamPanel({ pair, actions, max, dungeonPicker, onLeader, t, team, comp, monsters, enemies, onTeam, onUnit, onAdd, onRemove }) {
  // Nemici di un piano (speed fissa): niente buff/barra da impostare.
  const allFixed = comp.units.length > 0 && comp.units.every((u) => u.fixed != null);
  // Telefono (Roberto/Flora, 31/12/2026): una riga compatta per mostro, così
  // i 3+3 mostri stanno in poco spazio e la timeline è subito sotto.
  // Le carte grandi restano solo per PC (Flora, 31/12/2026): telefono e tablet,
  // anche in orizzontale, usano le righe compatte.
  const small = useNarrow(640);
  const touch = useTouch();
  const narrow = small || touch;
  // Arena coi due team affiancati: 2 + 2, così il quarto mostro non resta da solo sotto.
  const stacked = useNarrow(1090);
  const row3 = touch && !small; // in orizzontale: 3 per riga, dal quarto a capo
  const cols = row3 ? "repeat(3, minmax(0, 1fr))" : narrow ? "minmax(0, 1fr)" : pair && max === 4 && !stacked ? "repeat(2, minmax(0, 1fr))" : "repeat(auto-fill, minmax(150px, 1fr))";
  return (
    <div className="card" style={{ border: `1px solid ${t.color}`, padding: 10, display: "flex", flexDirection: "column", minWidth: 0 }}>
      {/* Due righe fisse, uguali per Green e Red: così le carte restano allineate
          a qualsiasi larghezza (Roberto, 31/12/2026). */}
      <div style={{ display: "flex", alignItems: "center", gap: narrow ? 5 : 8, flexWrap: "wrap", marginBottom: 7 }}>
        <strong style={{ color: t.color, fontSize: 14, whiteSpace: "nowrap" }}>{t.label}</strong>
        {actions}
      </div>
      {!allFixed && <div style={{ display: "flex", alignItems: "center", gap: narrow ? 10 : 16, marginBottom: 9 }}>
        <Field label="Lead %">
          <NumStep
            min="0" value={team.leadOverride}
            placeholder={comp.auto ? String(comp.auto.amount) : "0"}
            title={comp.auto ? `Leader (primo mostro): ${comp.auto.from}, +${comp.auto.amount}%${comp.auto.element ? ` solo ${comp.auto.element}` : ""}` : comp.units[0] ? `Leader (primo mostro): ${comp.units[0].name}, nessun lead di speed` : "Il leader è il primo mostro"}
            onChange={(e) => onTeam({ leadOverride: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value))) })}
          />
        </Field>
        <Field label="Torre %">
          <NumStep min="0" value={team.tower === "" || team.tower == null ? "" : team.tower} placeholder={String(comp.tower)} onChange={(e) => onTeam({ tower: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value) || 0)) })} />
        </Field>
      </div>}

      {dungeonPicker}
      <div style={{ display: "grid", flex: narrow ? undefined : 1, gridTemplateColumns: cols, gap: narrow ? 6 : 8 }}>
        {comp.units.map((u, i) => {
          const Card = narrow ? UnitRow : UnitCard;
          return <Card key={u.key} row3={row3} u={u} t={t} isLeader={i === 0 && u.fixed == null} onLeader={() => onLeader(u.key)} hasBuffGiver={comp.hasBuffGiver} mates={comp.units.filter((x) => x.key !== u.key)} enemies={enemies} onUnit={(p) => onUnit(u.key, p)} onRemove={() => onRemove(u.key)} />;
        })}
        {team.units.length < max && <AddMonster monsters={monsters} onAdd={onAdd} />}
      </div>
    </div>
  );
}

function Field({ label, children }) {
  return (
    <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 11, color: "var(--text-faint)", whiteSpace: "nowrap" }}>
      {label}
      <span style={{ fontSize: 12, width: 102 }}>{children}</span>
    </label>
  );
}

// Cornice "come in gioco" anche qui (Flora, 29/12/2026): stessa di MonsterCrest,
// dentro la dimensione già decisa.
const EL_ICON = { fire: "/game/fire.png", water: "/game/water.png", wind: "/game/wind.png", light: "/game/light.png", dark: "/game/dark.png" };
function Icon({ src, src2, name, size = 34, el, lead = false }) {
  const [bad, setBad] = useState(false);
  const pad = Math.max(2, Math.round(size * 0.05));
  const inner = size - pad * 2;
  const radius = Math.max(5, Math.round(size * 0.17));
  const e = EL_ICON[String(el || "").toLowerCase()];
  const starSize = Math.max(6, Math.round(size * 0.14));
  let pic;
  if (src && src2) {
    pic = (
      <span style={{ width: inner, height: inner, display: "inline-flex" }}>
        <img src={src} alt="" style={{ width: inner / 2, height: inner, objectFit: "cover", objectPosition: "left" }} />
        <img src={src2} alt="" style={{ width: inner / 2, height: inner, objectFit: "cover", objectPosition: "right" }} />
      </span>
    );
  } else if (!src || bad) {
    pic = <span style={{ width: inner, height: inner, background: "var(--surface-hover)", display: "inline-flex", alignItems: "center", justifyContent: "center", fontSize: Math.max(8, inner * 0.34), fontWeight: 700 }}>{String(name || "?").slice(0, 2)}</span>;
  } else {
    pic = <img src={src} alt={name} width={inner} height={inner} onError={() => setBad(true)} style={{ display: "block" }} />;
  }
  return (
    <span title={name} style={{ position: "relative", width: size, height: size, padding: pad, boxSizing: "border-box", borderRadius: radius, flexShrink: 0, display: "inline-flex",
      background: lead ? "linear-gradient(135deg,#ffe08a,#b8862e 55%,#ffe7a3)" : "linear-gradient(135deg,#8b7aa8,#463a5c 55%,#a796c4)", boxShadow: "0 0 0 1px #1a1424" }}>
      <span style={{ width: inner, height: inner, borderRadius: Math.max(3, radius - pad), overflow: "hidden", display: "inline-flex" }}>{pic}</span>
      {size >= 30 && (
        <span style={{ position: "absolute", top: Math.max(0, pad - 2), left: "50%", transform: "translateX(-50%)", display: "flex", pointerEvents: "none" }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <img key={i} src="/game/star-awakened.png" alt="" style={{ width: starSize, height: starSize, marginLeft: i ? -Math.round(starSize * 0.22) : 0 }} />)}
        </span>
      )}
      {e && size >= 22 && <img src={e} alt="" style={{ position: "absolute", right: -2, bottom: -2, width: Math.round(size * 0.3), height: Math.round(size * 0.3), pointerEvents: "none" }} />}
    </span>
  );
}

// Buff in testa contati a mano: i suoi per Chilling, quelli sugli altri per Elsharion e Miles.
const headBuffs = (u) => (u.chilling ? chillBuffsOf(u) : u.buffSpd ? allyBuffsOf(u) : 0);

const buffWho = (u) => (u.buffSpd.foes ? "Buff su alleati, lui e nemici" : "Buff sugli alleati e su di lui");
const buffStep = (u, n) => (u.buffSpd.flat ? `${u.buffSpd.flat * n} speed` : `${u.buffSpd.pct * n}% speed base`);

// Righe "− numero +" della carta (PC e telefono): buff di Chilling, buff sugli altri
// di Elsharion e Miles, skill-up della barra (Andrei, 31/12/2026).
function CounterRows({ u, onUnit, chip, fontSize, gap = 0 }) {
  const rows = [
    u.chilling && { id: "chill", label: "Buff in testa", n: chillBuffsOf(u), max: 10, set: (n) => ({ chillBuffs: n }) },
    u.buffSpd && { id: "ally", label: buffWho(u), n: allyBuffsOf(u), max: MAX_ALLY_BUFFS, after: `+${buffStep(u, allyBuffsOf(u))}`, title: `Conta i buff di partenza (Will, Shield…) ${u.buffSpd.foes ? "su tutti, alleati e nemici" : "su tutta la squadra"}: ${buffStep(u, 1)} l'uno, massimo ${buffStep(u, MAX_ALLY_BUFFS)}. Lo speed buff dato in battaglia si aggiunge da solo.`, set: (n) => ({ allyBuffs: n }) },
    ...(u.barUps || []).map((x) => ({
      id: x.k, label: x.k === "self" ? "Skill-up barra a sé" : "Skill-up barra", n: x.lv, max: x.max, of: true, after: `+${itn(x.pct)}%`,
      title: "Quanti skill-up della barra ha il tuo mostro. 0 = il valore scritto nella skill.", set: (n) => ({ barLv: { ...(u.barLv || {}), [x.k]: n } }),
    })),
  ].filter(Boolean);
  return rows.map((x) => (
    <div key={x.id} title={x.title} style={{ display: "flex", alignItems: "center", flexWrap: "wrap", gap: 5, fontSize, marginBottom: gap, color: "var(--text-faint)" }}>
      {x.label}
      <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
        <button aria-label="meno" disabled={x.n <= 0} onClick={() => onUnit(x.set(x.n - 1))} style={{ ...chip(false, BLUE), opacity: x.n <= 0 ? 0.4 : 1 }}>−</button>
        <strong style={{ color: BLUE, minWidth: 12, textAlign: "center" }}>{x.n}{x.of ? `/${x.max}` : ""}</strong>
        <button aria-label="più" disabled={x.n >= x.max} onClick={() => onUnit(x.set(x.n + 1))} style={{ ...chip(false, BLUE), opacity: x.n >= x.max ? 0.4 : 1 }}>+</button>
      </span>
      {x.after && <strong style={{ color: "var(--green)" }}>{x.after}</strong>}
    </div>
  ));
}

function UnitCard({ u, t, isLeader, onLeader, hasBuffGiver, mates, enemies, onUnit, onRemove }) {
  const inputStyle = { width: "100%", padding: "3px 5px", fontSize: 12 };
  const showBlue = (hasBuffGiver && u.receivesBuff) || headBuffs(u) > 0;
  const nowSpeed = hasBuffGiver && u.receivesBuff ? u.buffed : u.start;
  return (
    <div style={{ position: "relative", border: `${isLeader ? 2 : 1}px solid ${isLeader ? "var(--gold)" : t.color}`, borderRadius: 8, padding: isLeader ? 6 : 7, display: "flex", flexDirection: "column", background: isLeader ? "linear-gradient(180deg, var(--gold-soft), var(--bg-soft) 45%)" : "var(--bg-soft)" }}>
      <button onClick={onRemove} title="Togli" style={{ position: "absolute", top: 2, right: 4, background: "none", border: "none", color: "var(--text-faint)", cursor: "pointer", fontSize: 13 }}>×</button>
      <div style={{ display: "flex", gap: 6, alignItems: "flex-start", marginBottom: 5, paddingRight: 10 }}>
        <Icon src={u.icon} src2={u.icon2} name={u.displayName} el={u.element} lead={isLeader} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 11.5, fontWeight: 700, lineHeight: 1.2, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: isLeader ? "var(--gold)" : undefined }} title={u.name}>
            {u.displayName}
          </div>
          <div style={{ fontSize: 10, color: "var(--text-faint)" }}>{u.fixed != null ? (u.wave ? `Ondata ${u.wave}` : "Nemico del piano") : u.element || "—"}</div>
          {u.fixed == null && <div style={{ fontSize: 10, color: "var(--text-faint)" }}>
            S. base{" "}
            {u.baseKnown ? u.base : (
              <NumStep min="0" value={u.baseManual} onChange={(e) => onUnit({ baseManual: e.target.value })} style={{ width: 42, padding: "0 3px", fontSize: 10 }} />
            )}
          </div>}
        </div>
      </div>
      {u.altNames?.length > 0 && <div style={{ fontSize: 9.5, color: "var(--text-faint)", marginTop: -3, marginBottom: 3 }}>anche: {u.altNames.join(", ")}</div>}
      {/* Forme dello stesso mostro: la carta diventa quella forma, restano
          SPD rune, Swift, buff e leader. */}
      {u.forms && (
        <div style={{ display: "flex", justifyContent: "center", gap: 3, marginBottom: 4 }}>
          {u.forms.map((f) => (
            <button key={f.aw} onClick={f.active ? undefined : () => onUnit({ name: f.name, icon: null })}
              title={f.name}
              style={{ ...chipStyle(f.active, "var(--violet)"), padding: "0 7px", fontSize: 9.5, lineHeight: "15px", cursor: f.active ? "default" : "pointer" }}>{f.label}</button>
          ))}
        </div>
      )}
      {/* Leader = primo mostro (come in gioco): acceso sul leader, clic su
          uno spento per farlo diventare leader. Centrato nella carta. */}
      {u.fixed == null && (
        <div style={{ display: "flex", justifyContent: "center", marginBottom: 5 }}>
          <button onClick={isLeader ? undefined : onLeader} style={{ ...chipStyle(isLeader, "var(--gold)"), padding: "0 7px", fontSize: 9, borderRadius: 5, lineHeight: "15px", cursor: isLeader ? "default" : "pointer" }}
            title={isLeader ? "È il leader: vale la sua leader skill" : "Clic per farlo leader"}>LEAD</button>
        </div>
      )}
      {u.fixed != null ? (
        <label style={{ display: "block", fontSize: 9.5, color: "var(--text-faint)", marginBottom: 5 }}>Speed del piano (fissa)
          <NumStep min="0" value={u.fixedSpeed} onChange={(e) => onUnit({ fixedSpeed: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value))) })} style={inputStyle} />
        </label>
      ) : (<>
      <div style={{ display: "flex", flexWrap: "wrap", gap: "4px 8px", marginBottom: 5 }}>
        <label style={{ flex: "1 1 115px", minWidth: 0, fontSize: 9.5, color: "var(--text-faint)" }} title="La speed delle rune: il numero VERDE accanto alla SPD nella scheda del mostro (es. 106 +111 → scrivi 111)">SPD rune
          <NumStep min="0" value={u.plus} onChange={(e) => onUnit({ plus: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value))) })} style={inputStyle} />
        </label>
        <label style={{ flex: "1 1 115px", minWidth: 0, fontSize: 9.5, color: "var(--text-faint)" }}>SPD eff %
          <NumStep min="0" value={u.eff} onChange={(e) => onUnit({ eff: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value))) })} style={inputStyle} />
        </label>
      </div>
      {/* Swift e skill di supporto del mostro (Flora, 21/12/2026: tasti sulla carta).
          Acceso = la usa a ogni turno in cui è pronta (autoplay). */}
      <div style={{ display: "flex", gap: 4, flexWrap: "wrap", marginBottom: 5 }}>
        <button
          onClick={() => onUnit({ swift: !u.swift })}
          title="Il +speed scritto in gioco contiene già Swift: il tool lo ricalcola con un solo arrotondamento, come il gioco"
          style={chipStyle(u.swift, "var(--ember)")}
        >Swift</button>
      {u.support && (<>
          {u.support.buffHas && (
            <button onClick={() => onUnit({ buffOn: !u.support.buff })} style={chipStyle(u.support.buff, BLUE)}
              title={`Dà lo speed buff alla squadra${u.support.buffCd ? ` (ricarica ${u.support.buffCd})` : ""}. Clic per ${u.support.buff ? "spegnere" : "accendere"}.`}>
              <span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><FxIcon kind="speed" title="Speed buff" size={13} fallback="⏩" />SPD buff</span>
            </button>
          )}
          {u.support.atbAllPct != null && (
            <button onClick={() => onUnit({ atbAllOn: u.support.atbAll == null })} style={chipStyle(u.support.atbAll != null, BAR_WHITE)}
              title={`Barra +${itn(u.support.atbAllPct)}% a tutti gli alleati${u.support.atbAllCd ? ` (ricarica ${u.support.atbAllCd})` : ""}${u.support.atbAllCond ? ". Solo a condizione (es. Mihyang: solo se con la seconda skill toglie buff): accendilo solo se succede" : ""}. Clic per ${u.support.atbAll != null ? "spegnere" : "accendere"}.`}>
              ATK bar
            </button>
          )}
          {u.support.atbOnePct != null && (
            <button onClick={() => onUnit({ atbOneOn: u.support.atbOne == null })} style={chipStyle(u.support.atbOne != null, BAR_WHITE)}
              title={`${u.support.oneExtra ? "Turno extra: " : ""}Barra ${u.support.atbOnePct >= 100 ? "piena" : `+${u.support.atbOnePct}%`} a un alleato${u.support.atbOneCd ? ` (ricarica ${u.support.atbOneCd})` : ""}${u.support.atbOneCond ? ". Solo a condizione: accendilo solo se succede" : ""}. Clic per ${u.support.atbOne != null ? "spegnere" : "accendere"}.`}>
              ATK bar 1
            </button>
          )}
          {u.support.selfAtbPct != null && (
            <button onClick={() => onUnit({ selfAtbOn: u.support.selfAtb == null })} style={chipStyle(u.support.selfAtb != null, BAR_WHITE)}
              title={`Barra a sé ${u.support.selfAtbPct >= 100 ? "piena (turno extra)" : `+${itn(u.support.selfAtbPct)}%`}${u.support.selfAtbCd ? ` (ricarica ${u.support.selfAtbCd})` : ""}${u.support.selfAtbCond ? ". Solo a condizione (critico, uccisione, probabilità…): accendilo solo se succede" : ""}. Clic per ${u.support.selfAtb != null ? "spegnere" : "accendere"}.`}>
              Barra a sé
            </button>
          )}
          {u.support.homo?.map((x) => (
            <button key={x.id} onClick={() => onUnit({ homoOn: { ...(u.homoOn || {}), [x.id]: !u.homoOn?.[x.id] } })} style={chipStyle(!!u.homoOn?.[x.id], BAR_WHITE)}
              title={`${x.tip} Accendila solo se il tuo Homunculus ha questa skill.`}>
              {x.label}
            </button>
          ))}
          {u.support.fastPaceHas && (
            <button onClick={() => onUnit({ fastPaceOn: !u.support.fastPace })} style={chipStyle(u.support.fastPace, BAR_WHITE)}
              title="Fast Pace (Homunculus Luce, percorso Alpha): porta la barra di TUTTI al 100%, alleati e nemici e anche sé stesso (a barra uguale muove il più veloce), e dà lo speed buff per 2 turni all'alleato scelto. Ricarica 4 (al massimo delle skill-up). Accendilo solo se il tuo Homunculus ha questa skill.">
              Fast Pace
            </button>
          )}
          {u.support.fastPace && (
            <select value={u.fastPaceTarget || ""} onChange={(e) => onUnit({ fastPaceTarget: e.target.value })} style={{ fontSize: 10.5, padding: "1px 3px", width: "100%" }} title="A chi va lo speed buff di Fast Pace">
              {mates.map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>speed buff a: {x.name}</option>)}
              <option value={u.key}>speed buff a: sé stesso</option>
            </select>
          )}
          {(u.support.imm?.who === "one" || u.support.immMore?.who === "one") && (
            <select value={u.immTarget || ""} onChange={(e) => onUnit({ immTarget: e.target.value })} style={{ fontSize: 10.5, padding: "1px 3px", width: "100%" }} title="A chi dà l'Immunità">
              {mates.map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>Immunità a: {x.name}</option>)}
            </select>
          )}
          {u.support.atbOne != null && (
            <select value={u.oneTarget || ""} onChange={(e) => onUnit({ oneTarget: e.target.value })} style={{ fontSize: 10.5, padding: "1px 3px", width: "100%" }} title="A chi dà la barra. Auto = all'alleato con la barra più bassa in quel momento (come in autoplay)">
              <option value="">barra a: auto ({u.support.oneRule === "highest" ? "barra più alta" : "barra più bassa"})</option>
              {mates.map((x) => <option key={x.key} value={x.key}>barra a: {x.name}</option>)}
            </select>
          )}
      </>)}
      </div>
      </>)}
      {hasBuffGiver && (
        <div style={{ display: "flex", gap: 4, marginBottom: 5 }}>
          <button onClick={u.givesBuff ? undefined : () => onUnit({ receivesBuff: !u.receivesBuff })} title={u.givesBuff ? "Lo speed buff lo dà lei: lo riceve sempre anche lei" : "Clic per dire se riceve lo speed buff"} style={{ ...chipStyle(u.receivesBuff, BLUE), flex: 1, whiteSpace: "nowrap", cursor: u.givesBuff ? "default" : "pointer" }}><FxIcon kind="speed" title="Speed buff" size={14} fallback="⏩" /> Speed buff</button>
        </div>
      )}
      <CounterRows u={u} onUnit={onUnit} chip={chipStyle} fontSize={10} gap={5} />
      {u.defBossOnly && !u.dungeonMode
        ? <div style={{ marginTop: 5, fontSize: 10, color: "var(--violet)" }} title="Testo di gioco: ignora la DEF in proporzione alla differenza di speed nelle battaglie contro i boss">Passiva (speed buff a sé e DEF ignorata) solo contro i <b>boss</b>: la vedi in modalità Dungeon.</div>
        : (u.defIgnoreSpd || u.spdDmgMax) && <DefIgnoreRow u={u} mySpeed={nowSpeed} enemies={enemies} onUnit={onUnit} />}
      {/* In fondo alla carta: i totali restano alla stessa altezza per tutti. */}
      <div style={{ flex: 1, minHeight: 5 }} />
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 4, minHeight: 25, borderRadius: 6, padding: "3px 6px", background: showBlue ? BLUE_SOFT : "var(--surface)" }}>
        <span style={{ fontSize: 10, color: "var(--text-muted)", whiteSpace: "nowrap" }}>{u.total} in gioco</span>
        {showBlue && (
          <span style={{ display: "inline-flex", alignItems: "baseline", gap: 4 }} title="Speed con speed buff e/o buff in testa">
            <strong style={{ color: "var(--green)", fontSize: 13 }}>{fmt(nowSpeed)}</strong>
            <span style={{ fontSize: 10, color: "var(--green)", fontWeight: 700 }}>totale</span>
          </span>
        )}
      </div>
    </div>
  );
}

// Versione telefono della carta (Roberto/Flora, 31/12/2026): riga compatta.
//  riga 1: icona, nome, elemento e speed base, LEAD, ×
//  riga 2: Swift, skill di supporto, "Extra" (opzioni rare)
//  riga 3: Rune, Eff %, In gioco, Buff (tocca Buff per riceverlo o no)
function UnitRow({ row3, u, t, isLeader, onLeader, hasBuffGiver, mates, enemies, onUnit, onRemove }) {
  const [open, setOpen] = useState(false);
  const showBlue = (hasBuffGiver && u.receivesBuff) || headBuffs(u) > 0;
  const nowSpeed = hasBuffGiver && u.receivesBuff ? u.buffed : u.start;
  const inputStyle = { width: "100%", padding: "3px 4px", fontSize: 14, height: 28 };
  const small = useNarrow(380), tiny = small || row3; // poco spazio: tutto più stretto, niente fuori dal riquadro
  const box = { display: "flex", flexDirection: "column", gap: 2, minWidth: 0, background: "var(--surface)", borderRadius: 7, padding: tiny ? "3px 3px" : "3px 5px" };
  const lab = { fontSize: 9.5, color: "var(--text-faint)", lineHeight: 1.1 };
  // 3 per riga: Rune ed Eff sopra, In gioco e Buff sotto, su una riga bassa.
  const line = row3 ? { flexDirection: "row", alignItems: "center", justifyContent: "space-between", padding: "0 6px" } : null;
  const bigLh = row3 ? "24px" : "28px";
  const sp = u.support;
  const chip = (on, color) => ({ ...chipStyle(on, color), padding: "2px 8px", fontSize: 11, lineHeight: "16px" });
  const hasExtra = !!(sp?.homo?.length || sp?.fastPaceHas || (sp?.atbOne != null) || (sp?.imm?.who === "one" || sp?.immMore?.who === "one") || u.chilling || u.buffSpd || u.barUps?.length || u.defIgnoreSpd || u.spdDmgMax || u.defBossOnly || (u.fixed == null && !u.baseKnown));
  return (
    <div style={{ border: `${isLeader ? 2 : 1}px solid ${isLeader ? "var(--gold)" : t.color}`, borderRadius: 9, padding: 6, minWidth: 0, display: "flex", flexDirection: "column", background: isLeader ? "linear-gradient(180deg, var(--gold-soft), var(--bg-soft) 60%)" : "var(--bg-soft)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 7 }}>
        <Icon src={u.icon} src2={u.icon2} name={u.displayName} el={u.element} lead={isLeader} size={34} />
        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ fontSize: 13, fontWeight: 700, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", color: isLeader ? "var(--gold)" : undefined }} title={u.name}>{u.displayName}</div>
          <div style={{ fontSize: 10.5, color: "var(--text-faint)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>
            {u.fixed != null ? (u.wave ? `Ondata ${u.wave}` : "Nemico del piano") : `${u.element || "—"} · S. base ${u.baseKnown ? u.base : "?"}`}
          </div>
          {u.altNames?.length > 0 && <div style={{ fontSize: 9.5, color: "var(--text-faint)", whiteSpace: "nowrap", overflow: "hidden", textOverflow: "ellipsis" }}>anche: {u.altNames.join(", ")}</div>}
        </div>
        {u.fixed == null && (
          <button onClick={isLeader ? undefined : onLeader} style={{ ...chip(isLeader, "var(--gold)"), padding: "2px 7px" }} title={isLeader ? "È il leader" : "Clic per farlo leader"}>L</button>
        )}
        <button onClick={onRemove} title="Togli" style={{ background: "none", border: "none", color: "var(--text-faint)", cursor: "pointer", fontSize: 17, padding: "0 2px" }}>×</button>
      </div>
      {u.fixed == null && (
        <div style={{ display: "flex", gap: 4, flexWrap: "wrap", margin: "5px 0" }}>
          {u.forms?.map((f) => (
            <button key={f.aw} onClick={f.active ? undefined : () => onUnit({ name: f.name, icon: null })} title={f.name} style={chip(f.active, "var(--violet)")}>{f.label}</button>
          ))}
          <button onClick={() => onUnit({ swift: !u.swift })} style={chip(u.swift, "var(--ember)")}>Swift</button>
          {sp?.buffHas && <button onClick={() => onUnit({ buffOn: !sp.buff })} style={chip(sp.buff, BLUE)} title="Dà lo speed buff alla squadra"><span style={{ display: "inline-flex", alignItems: "center", gap: 4 }}><FxIcon kind="speed" title="Speed buff" size={13} fallback="⏩" />SPD buff</span></button>}
          {sp?.atbAllPct != null && <button onClick={() => onUnit({ atbAllOn: sp.atbAll == null })} style={chip(sp.atbAll != null, BAR_WHITE)} title={`Barra +${itn(sp.atbAllPct)}% a tutti${sp.atbAllCond ? " (solo a condizione)" : ""}`}>ATK bar</button>}
          {sp?.atbOnePct != null && <button onClick={() => onUnit({ atbOneOn: sp.atbOne == null })} style={chip(sp.atbOne != null, BAR_WHITE)} title={`${sp.oneExtra ? "Turno extra" : `Barra +${itn(sp.atbOnePct)}%`} a un alleato${sp.oneBuff ? " + speed buff solo a lui" : ""}${sp.atbOneCond ? " (solo a condizione)" : ""}`}>ATK bar 1</button>}
          {sp?.selfAtbPct != null && <button onClick={() => onUnit({ selfAtbOn: sp.selfAtb == null })} style={chip(sp.selfAtb != null, BAR_WHITE)} title={`Barra a sé +${itn(sp.selfAtbPct)}%${sp.selfAtbCond ? " (solo a condizione)" : ""}`}>Barra a sé</button>}
          {hasExtra && <button onClick={() => setOpen((o) => !o)} style={{ ...chip(open, "var(--violet)"), marginLeft: "auto" }}>Extra {open ? "▴" : "▾"}</button>}
        </div>
      )}
      {row3 && <div style={{ flex: 1 }} />}
      {u.fixed != null ? (
        <div style={box}><span style={lab}>Speed del piano (fissa)</span>
          <NumStep min="0" value={u.fixedSpeed} onChange={(e) => onUnit({ fixedSpeed: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value))) })} style={inputStyle} />
        </div>
      ) : (
        <div style={{ display: "grid", gridTemplateColumns: row3 ? "minmax(0, 1fr) minmax(0, 1fr)" : tiny ? "minmax(0, 1fr) minmax(0, 1fr) 44px 60px" : "1.25fr 1.25fr .75fr .85fr", gap: 4 }}>
          <div style={box}><span style={lab}>Rune</span>
            <NumStep compact={tiny} min="0" value={u.plus} onChange={(e) => onUnit({ plus: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value))) })} style={inputStyle} />
          </div>
          <div style={box}><span style={lab}>Eff %</span>
            <NumStep compact={tiny} min="0" value={u.eff} onChange={(e) => onUnit({ eff: e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value))) })} style={inputStyle} />
          </div>
          <div style={{ ...box, ...line }}><span style={lab}>In gioco</span><strong style={{ fontSize: 15, lineHeight: bigLh }}>{u.total}</strong></div>
          {hasBuffGiver || u.chilling || u.buffSpd ? (
            <button onClick={hasBuffGiver && !u.givesBuff ? () => onUnit({ receivesBuff: !u.receivesBuff }) : undefined}
              style={{ ...box, ...line, textAlign: "left", cursor: hasBuffGiver && !u.givesBuff ? "pointer" : "default", border: `1px solid ${showBlue ? BLUE : "var(--border)"}`, background: showBlue ? BLUE_SOFT : "var(--surface)" }}
              title={u.givesBuff ? "Lo speed buff lo dà lei: lo riceve sempre anche lei" : "Tocca per dire se riceve lo speed buff"}>
              <span style={{ ...lab, display: "inline-flex", alignItems: "center", gap: 3 }}><FxIcon kind="speed" title="Speed buff" size={12} fallback="⏩" />{!row3 && " Buff"}</span>
              <strong style={{ fontSize: 15, lineHeight: bigLh, color: showBlue ? "var(--green)" : "var(--text-faint)" }}>{showBlue ? fmt(nowSpeed) : "no"}</strong>
            </button>
          ) : <div style={{ ...box, ...line }}><span style={lab}>Buff</span><strong style={{ fontSize: 15, lineHeight: bigLh, color: "var(--text-faint)" }}>—</strong></div>}
        </div>
      )}
      {open && hasExtra && (
        <div style={{ marginTop: 6, paddingTop: 6, borderTop: "1px solid var(--border)", display: "flex", flexDirection: "column", gap: 5 }}>
          {u.fixed == null && !u.baseKnown && (
            <label style={lab}>Speed base
              <NumStep min="0" value={u.baseManual} onChange={(e) => onUnit({ baseManual: e.target.value })} style={inputStyle} />
            </label>
          )}
          {(sp?.homo?.length || sp?.fastPaceHas) && (
            <div style={{ display: "flex", gap: 4, flexWrap: "wrap" }}>
              {sp.homo?.map((x) => (
                <button key={x.id} onClick={() => onUnit({ homoOn: { ...(u.homoOn || {}), [x.id]: !u.homoOn?.[x.id] } })} style={chip(!!u.homoOn?.[x.id], BAR_WHITE)} title={x.tip}>{x.label}</button>
              ))}
              {sp.fastPaceHas && <button onClick={() => onUnit({ fastPaceOn: !sp.fastPace })} style={chip(sp.fastPace, BAR_WHITE)} title="Fast Pace: barra di tutti al 100% e speed buff all'alleato scelto">Fast Pace</button>}
            </div>
          )}
          {sp?.fastPace && (
            <select value={u.fastPaceTarget || ""} onChange={(e) => onUnit({ fastPaceTarget: e.target.value })} style={{ fontSize: 13, padding: "4px" }}>
              {mates.map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>speed buff a: {x.name}</option>)}
              <option value={u.key}>speed buff a: sé stesso</option>
            </select>
          )}
          {(sp?.imm?.who === "one" || sp?.immMore?.who === "one") && (
            <select value={u.immTarget || ""} onChange={(e) => onUnit({ immTarget: e.target.value })} style={{ fontSize: 13, padding: "4px" }}>
              {mates.map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>Immunità a: {x.name}</option>)}
            </select>
          )}
          {sp?.atbOne != null && (
            <select value={u.oneTarget || ""} onChange={(e) => onUnit({ oneTarget: e.target.value })} style={{ fontSize: 13, padding: "4px" }}>
              <option value="">barra a: auto ({sp.oneRule === "highest" ? "barra più alta" : "barra più bassa"})</option>
              {mates.map((x) => <option key={x.key} value={x.key}>barra a: {x.name}</option>)}
            </select>
          )}
          <CounterRows u={u} onUnit={onUnit} chip={chip} fontSize={12} />
          {u.defBossOnly && !u.dungeonMode
            ? <div style={{ fontSize: 11, color: "var(--violet)" }}>Passiva solo contro i <b>boss</b>: la vedi in modalità Dungeon.</div>
            : (u.defIgnoreSpd || u.spdDmgMax) && <DefIgnoreRow u={u} mySpeed={nowSpeed} enemies={enemies} onUnit={onUnit} />}
        </div>
      )}
    </div>
  );
}

// Opzione "Effetti": ACC/RES del mostro e i suoi pushback/stun, ognuno con
// la probabilità che entri sul bersaglio scelto:
//   resistenza = RES bersaglio − ACC di chi lancia (minimo 15%)
//   entra = probabilità skill × (1 − resistenza), su più colpi 1 − (1−p)^colpi
function EffectsRow({ u, enemies, foeLabel, onUnit }) {
  const foes = enemies?.units || [];
  const setArr = (key, i, v) => { const a = [...(u[key] || [])]; a[i] = v; onUnit({ [key]: a }); };
  const small = { fontSize: 10, color: "var(--text-faint)" };
  return (
    <div style={{ marginTop: 4 }}>
      {/* Solo quello che serve a QUESTO mostro (Flora, 29/12/2026): ACC se ha
          effetti negativi o Despair, RES se gli avversari ne hanno. */}
      {(() => { const myHx = (u.hostileAll || []).length > 0 || !!u.despair; const foeHx = foes.some((f) => (f.hostileAll || []).length > 0 || f.despair); return (myHx || foeHx) && (
      <div style={{ display: "flex", gap: 4 }}>
        {myHx && <label style={{ flex: 1, ...small, display: "flex", alignItems: "center", gap: 3 }}>ACC
          <NumStep min={0} max={100} value={u.acc ?? ""} placeholder="0" onChange={(e) => onUnit({ acc: e.target.value })} style={{ width: "100%", padding: "1px 4px", fontSize: 11, height: 22 }} />
        </label>}
        {foeHx && <label style={{ flex: 1, ...small, display: "flex", alignItems: "center", gap: 3 }} title="Resistenza: conta solo contro gli effetti negativi degli avversari">RES
          <NumStep min={0} max={100} value={u.res ?? ""} placeholder="100" onChange={(e) => onUnit({ res: e.target.value })} style={{ width: "100%", padding: "1px 4px", fontSize: 11, height: 22 }} />
        </label>}
      </div>); })()}
      {(() => {
        // Set Despair: lo accendi se il mostro lo monta (il tool non vede le rune).
        const tgtKey = u.despairTarget || foes[0]?.key || "";
        const tgt = foes.find((f) => f.key === tgtKey);
        const p = landChance({ chance: 25, hits: 1, resist: true }, u.acc === "" || u.acc == null ? 0 : u.acc, tgt ? (tgt.res === "" || tgt.res == null ? 100 : tgt.res) : 100);
        return (
          <div style={{ marginTop: 3 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <button onClick={() => onUnit({ despair: !u.despair })} style={{ ...chipStyle(!!u.despair, "var(--red)"), padding: "0 7px", fontSize: 10 }}
                title="Set Despair: 25% di stun a ogni attacco (passa dalla resistenza). Accendilo se il mostro monta Despair: la timeline mostra lo stun se entra, a ogni suo turno.">Despair</button>
              {u.despair && <span style={{ fontSize: 11, fontWeight: 700, color: p >= 0.6 ? "var(--green)" : p >= 0.3 ? "var(--gold)" : "var(--red)" }}>{Math.round(p * 100)}%</span>}
            </div>
            {u.despair && foes.length > 0 && (
              <select value={tgtKey} onChange={(e) => onUnit({ despairTarget: e.target.value })} style={{ fontSize: 10, padding: "0 3px", width: "100%", marginTop: 2, height: 20 }}>
                {foes.map((f) => <option key={f.key} value={f.key}>bersaglio ({foeLabel}): {f.displayName || f.name}</option>)}
              </select>
            )}
          </div>
        );
      })()}
      {(u.hostileAll || []).map((h) => {
        const on = !!u.hxOn?.[h.id];
        const tgtKey = u.hxTarget?.[h.id] || foes[0]?.key || "";
        const tgt = foes.find((f) => f.key === tgtKey);
        const p = landChance(h, u.acc === "" || u.acc == null ? 0 : u.acc, tgt ? (tgt.res === "" || tgt.res == null ? 100 : tgt.res) : 100);
        const label = h.kind === "selfstun" ? "Si stunna" : h.kind === "stun" ? `Stun${h.turns > 1 ? ` ${h.turns}t` : ""}` : h.kind === "slow" ? `Slow ${h.turns || 2}t` : `${h.absorb ? "Ruba" : "Barra −"}${h.pct >= 100 ? "100" : h.pct}%`;
        return (
          <div key={h.id} style={{ marginTop: 3 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 5 }}>
              <button onClick={() => setArr("hxOn", h.id, !on)} style={{ ...chipStyle(on, "var(--red)"), padding: "0 7px", fontSize: 10 }}
                title={`${h.kind === "selfstun" ? "Usa la skill che lo lascia stunnato: salta il turno dopo" : h.kind === "stun" ? "Stun" : h.kind === "slow" ? "Slow (−30% di speed)" : h.absorb ? "Ruba barra (la toglie al nemico e la dà a te)" : "Pushback"}${h.aoe ? " a tutti i nemici" : ""} · probabilità della skill ${h.chance}%${h.hits > 1 ? ` × ${h.hits} colpi` : ""}${h.resist ? "" : " · ignora la resistenza"}${h.cond ? " · solo a una condizione" : ""}${h.cd ? ` · ricarica ${h.cd}` : ""}. Acceso = la timeline mostra cosa succede se entra.`}>
                {label}{h.aoe ? " (tutti)" : ""}
              </button>
              {on && <span style={{ fontSize: 11, fontWeight: 700, color: p >= 0.6 ? "var(--green)" : p >= 0.3 ? "var(--gold)" : "var(--red)" }}>{Math.round(p * 100)}%</span>}
              {h.cond && <span style={small}>cond.</span>}
            </div>
            {on && !h.aoe && h.kind !== "selfstun" && foes.length > 0 && (
              <select value={tgtKey} onChange={(e) => setArr("hxTarget", h.id, e.target.value)} style={{ fontSize: 10, padding: "0 3px", width: "100%", marginTop: 2, height: 20 }}>
                {foes.map((f) => <option key={f.key} value={f.key}>bersaglio ({foeLabel}): {f.displayName || f.name}</option>)}
              </select>
            )}
          </div>
        );
      })}
    </div>
  );
}

// ADVANCED: valori della speed extra (dal bestiario se c'è un numero, se no a mano).
function advSpdOf(u, ev) {
  const unit = u.advSpdUnit || (ev && ev.flat != null && ev.pct == null ? "pt" : "%");
  const def = ev ? (unit === "pt" ? ev.flat : ev.pct) : null;
  const v = u.advSpdVal !== "" && u.advSpdVal != null ? Number(u.advSpdVal) : def;
  if (!Number.isFinite(v) || !v) return null;
  const from = Math.max(1, Math.round(Number(u.advSpdFrom) || 1));
  return unit === "pt" ? { flat: v, from } : { pct: v, from };
}
// Eventi letti dalle frasi delle skill (sync): speed propria a condizione.
function aeSpd(ae) {
  const x = ae?.spd;
  if (!x || (x.pct == null && x.flat == null)) return x ? { pct: null, flat: null, text: x.text } : null;
  const sg = x.neg ? -1 : 1;
  return x.pct != null ? { pct: sg * x.pct, text: x.text } : { flat: sg * x.flat, text: x.text };
}
const aeNum = (x, neg) => (x?.pct != null ? (x.neg && neg ? -x.pct : x.pct) : null);
function advBarOf(u, ae) {
  const pct = u.advBarPct !== "" && u.advBarPct != null ? Number(u.advBarPct) : aeNum(ae?.bar, true) ?? 100;
  const at = String(u.advBarAt || "").split(/[^\d]+/).map(Number).filter((n) => n >= 1);
  if (!pct || !at.length) return null;
  return at.slice(0, 10).map((n) => ({ at: n, pct, extra: !!ae?.bar?.extra && pct >= 100 }));
}

function advAllyOf(u, m) {
  // "A tutti gli alleati" sale anche a chi la lancia, tranne "excluding yourself" / "other allies".
  const noSelf = !!m?.an || /\b(?:excluding|except)\s+yourself\b|\bother\s+allies\b/i.test(m?.ae?.ally?.text || "");
  // Solo "a un alleato" a condizione (es. barra piena a un alleato se uccide).
  if (!(m?.a > 0 && m?.ax) && m?.o > 0 && m?.ox) {
    const pct = u.advAllyPct !== "" && u.advAllyPct != null ? Number(u.advAllyPct) : m.o;
    const at = String(u.advAllyAt || "").split(/[^\d]+/).map(Number).filter((x) => x >= 1);
    if (!pct || !at.length) return null;
    return at.slice(0, 10).map((x) => ({ at: x, pct, one: true, target: u.advAllyTarget || null }));
  }
  if (!(m?.a > 0 && m?.ax)) {
    // Barra agli alleati letta dalle frasi (passive, condizioni...): a tutti o a uno.
    const pct = u.advAllyPct !== "" && u.advAllyPct != null ? Number(u.advAllyPct) : m?.ae?.ally?.pct ?? 0;
    const at = String(u.advAllyAt || "").split(/[^\d]+/).map(Number).filter((x) => x >= 1);
    if (!pct || !at.length) return null;
    return at.slice(0, 10).map((x) => ({ at: x, pct, one: !!u.advAllyTarget, target: u.advAllyTarget || null, noSelf }));
  }
  const step = m?.a > 0 ? m.a : 15;
  const n = Number(u.advAllyN || 1);
  const pct = u.advAllyPct !== "" && u.advAllyPct != null ? Number(u.advAllyPct) : step * n;
  const at = String(u.advAllyAt || "").split(/[^\d]+/).map(Number).filter((x) => x >= 1);
  if (!pct || !at.length) return null;
  return at.slice(0, 10).map((x) => ({ at: x, pct, noSelf }));
}

function advBuffOf(u, ae) {
  const at = String(u.advBuffAt || "").split(/[^\d]+/).map(Number).filter((n) => n >= 1);
  if (!at.length) return null;
  const turns = Number((String(ae?.buff?.text || "").match(/for\s+(\d+)\s+turn/i) || [])[1] || 2);
  return at.slice(0, 10).map((n) => ({ at: n, turns, target: u.advBuffTarget || null }));
}

function advPushOf(u, ae) {
  const pct = u.advPushPct !== "" && u.advPushPct != null ? Number(u.advPushPct) : aeNum(ae?.push, false) ?? 0;
  const at = String(u.advPushAt || "").split(/[^\d]+/).map(Number).filter((n) => n >= 1);
  if (!(pct > 0) || !at.length) return null;
  const absorb = /\babsorbs?\b[^.]*\bAttack Bar/i.test(ae?.push?.text || "");
  return at.slice(0, 10).map((n) => ({ at: n, pct, absorb, all: u.advPushTarget === "*", target: u.advPushTarget && u.advPushTarget !== "*" ? u.advPushTarget : null }));
}

// Elsharion: buff rubato al nemico e dato a tutti gli alleati nei turni scelti.
function advStealOf(u) {
  const at = String(u.advStealAt || "").split(/[^\d]+/).map(Number).filter((n) => n >= 1);
  return at.length ? at.slice(0, 10).map((n) => ({ at: n, speed: u.advStealKind === "spd", target: u.advStealTarget || null })) : null;
}

function AdvancedRow({ u, mates = [], enemies, onUnit }) {
  const ev = u.spdEvent;
  // Solo gli eventi che il mostro ha nelle skill (Flora, 29/12/2026); "altro"
  // apre tutto per chi vuole forzare un caso che il bestiario non riconosce.
  const ae = u.advEv || {};
  const hasSpd = !!ev || !!ae.spd || u.advSpdOn;
  const hasBar = (u.support?.selfAtbPct != null && u.support?.selfAtbCond) || !!ae.bar || u.advBarOn;
  const hasPush = (u.hostileAll || []).some((h) => h.kind === "atb") || !!ae.push || u.advPushOn;
  const hasBuff = !!ae.buff || u.advBuffOn;
  const hasSteal = !!u.buffSpd?.steal;
  const all = !!u.advAll;
  const hasFp = !!u.support?.fastPace;
  // Barra agli alleati solo a condizione (Mihyang: +15% per buff tolto).
  const oneOnly = !u.support?.atbAllCond && u.support?.atbOnePct != null && u.support?.atbOneCond;
  const hasAlly = (u.support?.atbAllPct != null && u.support?.atbAllCond) || oneOnly || !!ae.ally || u.advAllyOn;
  const genAlly = !u.support?.atbAllCond && !oneOnly;
  const allyStep = u.support?.atbAllPct || 15;
  const hasReset = !!u.support?.resetHas;
  if (!all && !hasSpd && !hasBar && !hasPush && !hasFp && !hasReset && !hasAlly && !hasBuff && !hasSteal) {
    return (
      <div style={{ marginTop: 3, fontSize: 10, color: "var(--text-faint)" }}>
        Nessun evento che cambia barra o speed nelle sue skill.{" "}
        <button onClick={() => onUnit({ advAll: true })} style={{ background: "none", border: "none", color: "var(--violet)", fontSize: 10, padding: 0, cursor: "pointer" }}>forza a mano</button>
      </div>
    );
  }
  const unit = u.advSpdUnit || (ev && ev.flat != null && ev.pct == null ? "pt" : "%");
  const def = ev ? (unit === "pt" ? ev.flat : ev.pct) : null;
  const small = { fontSize: 10, color: "var(--text-faint)" };
  const inp = { width: 46, padding: "1px 3px", fontSize: 11, height: 22 };
  return (
    <div style={{ marginTop: 4, display: "grid", gap: 4 }}>
      {[...new Set([ev?.text, ...["spd", "bar", "push", "ally", "buff"].flatMap((k) => [ae[k]?.text, ...(ae[k]?.more || [])])].filter(Boolean))].map((tx, i) => (
        <div key={i} style={{ ...small, fontStyle: "italic", lineHeight: 1.3 }} title={tx}>“{tx.length > 110 ? tx.slice(0, 110) + "…" : tx}”</div>
      ))}
      {(all || hasSpd) && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <button onClick={() => onUnit({ advSpdOn: !u.advSpdOn })} style={chipStyle(!!u.advSpdOn, BLUE)} title="Speed in più (o in meno) da un evento della battaglia: stato speciale, HP, debuff addosso…">Speed extra</button>
        <NumStep value={u.advSpdVal ?? ""} placeholder={def != null ? String(def) : "0"} onChange={(e) => onUnit({ advSpdVal: e.target.value, advSpdOn: true })} style={inp} />
        <select value={unit} onChange={(e) => onUnit({ advSpdUnit: e.target.value })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", height: 22 }} title="% = sulla speed base, come le skill; punti = speed piatta">
          <option value="%">% base</option><option value="pt">punti</option>
        </select>
        <span style={small}>dal turno</span>
        <NumStep min={1} value={u.advSpdFrom ?? ""} placeholder="1" onChange={(e) => onUnit({ advSpdFrom: e.target.value, advSpdOn: true })} style={{ ...inp, width: 36 }} title="Dal suo turno N in poi (1 = da subito)" />
      </div>}
      {(all || hasBar) && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <button onClick={() => onUnit({ advBarOn: !u.advBarOn })} style={chipStyle(!!u.advBarOn, "var(--green)")} title="Barra in più a sé in un suo turno preciso: uccisione, critico, turno extra (100%)…">Barra a sé</button>
        <NumStep value={u.advBarPct ?? ""} placeholder={String(aeNum(ae.bar, true) ?? 100)} title="Anche negativo: barra persa" onChange={(e) => onUnit({ advBarPct: e.target.value, advBarOn: true })} style={inp} />
        <span style={small}>% al turno</span>
        <input value={u.advBarAt ?? ""} placeholder="es. 1, 3" onChange={(e) => onUnit({ advBarAt: e.target.value, advBarOn: true })} style={{ ...inp, width: 60 }} title="Suoi turni in cui succede, separati da virgola" />
      </div>}
      {(all || hasPush) && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <button onClick={() => onUnit({ advPushOn: !u.advPushOn })} style={chipStyle(!!u.advPushOn, "#c0392b")} title="Barra tolta al nemico in un suo turno preciso (pushback che scatta solo con un evento)">Toglie barra</button>
        <NumStep min={0} value={u.advPushPct ?? ""} placeholder={ae.push?.pct != null ? String(ae.push.pct) : "%"} onChange={(e) => onUnit({ advPushPct: e.target.value, advPushOn: true })} style={inp} />
        <select value={u.advPushTarget || ""} onChange={(e) => onUnit({ advPushTarget: e.target.value })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", maxWidth: 110, height: 22 }}>
          {(enemies?.units || []).map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>a {x.displayName || x.name}</option>)}
          <option value="*">a tutti</option>
        </select>
        <span style={small}>al turno</span>
        <input value={u.advPushAt ?? ""} placeholder="es. 2" onChange={(e) => onUnit({ advPushAt: e.target.value, advPushOn: true })} style={{ ...inp, width: 50 }} title="Suoi turni in cui succede, separati da virgola" />
      </div>}
      {(all || hasAlly) && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <button onClick={() => onUnit({ advAllyOn: !u.advAllyOn })} style={chipStyle(!!u.advAllyOn, BAR_WHITE)} title={`Barra a tutti gli alleati in un suo turno preciso. Per Mihyang: +${allyStep}% per ogni buff tolto con Blade Fan (da 1 a 3)`}>Barra agli alleati</button>
        {u.support?.atbAllCond && <>
          <select value={u.advAllyN || 1} onChange={(e) => onUnit({ advAllyN: Number(e.target.value), advAllyPct: "", advAllyOn: true })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", height: 22 }} title="Quanti buff toglie">
            {[1, 2, 3].map((n) => <option key={n} value={n}>{n} buff = +{allyStep * n}%</option>)}
          </select>
        </>}
        {!u.support?.atbAllCond && <NumStep value={u.advAllyPct ?? ""} placeholder={oneOnly ? String(u.support.atbOnePct) : ae.ally?.pct != null ? String(ae.ally.pct) : "%"} onChange={(e) => onUnit({ advAllyPct: e.target.value, advAllyOn: true })} style={inp} />}
        {genAlly && <select value={u.advAllyTarget || ""} onChange={(e) => onUnit({ advAllyTarget: e.target.value, advAllyOn: true })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", maxWidth: 110, height: 22 }}>
          <option value="">a tutti</option>
          {mates.map((x) => <option key={x.key} value={x.key}>a {x.displayName || x.name}</option>)}
        </select>}
        {oneOnly && <select value={u.advAllyTarget || ""} onChange={(e) => onUnit({ advAllyTarget: e.target.value, advAllyOn: true })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", maxWidth: 110, height: 22 }}>
          {mates.map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>a {x.displayName || x.name}</option>)}
        </select>}
        <span style={small}>al turno</span>
        <input value={u.advAllyAt ?? ""} placeholder="es. 1" onChange={(e) => onUnit({ advAllyAt: e.target.value, advAllyOn: true })} style={{ ...inp, width: 50 }} title="Suoi turni in cui succede, separati da virgola" />
      </div>}
      {(all || hasBuff) && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <button onClick={() => onUnit({ advBuffOn: !u.advBuffOn })} style={chipStyle(!!u.advBuffOn, BLUE)} title="Speed buff a UN alleato in un suo turno preciso (es. Kovarci, Puppeteer, Harg)">Speed buff a</button>
        <select value={u.advBuffTarget || ""} onChange={(e) => onUnit({ advBuffTarget: e.target.value, advBuffOn: true })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", maxWidth: 110, height: 22 }}>
          {mates.map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>{x.displayName || x.name}</option>)}
        </select>
        <span style={small}>al turno</span>
        <input value={u.advBuffAt ?? ""} placeholder="es. 1" onChange={(e) => onUnit({ advBuffAt: e.target.value, advBuffOn: true })} style={{ ...inp, width: 50 }} title="Suoi turni in cui lo dà, separati da virgola" />
      </div>}
      {hasSteal && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <button onClick={() => onUnit({ advStealOn: !u.advStealOn })} style={chipStyle(!!u.advStealOn, BLUE)} title="Se il furto riesce: il buff passa a tutti gli alleati, lui compreso, per 2 turni (+5 di speed a testa). Vale solo nei turni che scrivi">Ruba</button>
        <select value={u.advStealKind || ""} onChange={(e) => onUnit({ advStealKind: e.target.value, advStealOn: true })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", height: 22 }} title="Lo speed buff rubato dà anche il +30% di speed a tutta la squadra">
          <option value="">un buff</option><option value="spd">lo speed buff</option>
        </select>
        {(enemies?.units || []).length > 0 && <select value={u.advStealTarget || ""} onChange={(e) => onUnit({ advStealTarget: e.target.value, advStealOn: true })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", maxWidth: 110, height: 22 }}>
          {enemies.units.map((x, i) => <option key={x.key} value={i === 0 ? "" : x.key}>a {x.displayName || x.name}</option>)}
        </select>}
        <span style={small}>al turno</span>
        <input value={u.advStealAt ?? ""} placeholder="es. 1" onChange={(e) => onUnit({ advStealAt: e.target.value, advStealOn: true })} style={{ ...inp, width: 50 }} title="Suoi turni in cui il furto riesce, separati da virgola" />
      </div>}
      {hasReset && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <button onClick={() => onUnit({ resetOn: !u.resetOn })} style={chipStyle(!!u.resetOn, BAR_WHITE)} title="Illusion of Time (S3 di Jamire): azzera le ricariche di tutti gli alleati, così rifanno subito le skill (es. Fast Pace di Homunculus)">Reset ricariche</button>
        <span style={small}>al suo turno</span>
        <select value={u.resetTurn || 2} onChange={(e) => onUnit({ resetTurn: Number(e.target.value), resetOn: true })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", height: 22 }}>
          {[1, 2, 3, 4, 5, 6].map((n) => <option key={n} value={n}>{n}°</option>)}
        </select>
      </div>}
      {hasFp && <div style={{ display: "flex", alignItems: "center", gap: 3, flexWrap: "wrap" }}>
        <span style={small}>Fast Pace, dalla 2ª volta buff a</span>
        <select value={u.fastPaceTarget2 || ""} onChange={(e) => onUnit({ fastPaceTarget2: e.target.value })} style={{ fontSize: 10, padding: "1px 2px", width: "auto", maxWidth: 120, height: 22 }} title="Se Fast Pace torna pronta (es. reset di Jamire), a chi va lo speed buff dalla seconda volta">
          <option value="">come la 1ª</option>
          {mates.map((x) => <option key={x.key} value={x.key}>{x.displayName || x.name}</option>)}
          <option value={u.key}>sé stesso</option>
        </select>
      </div>}
      {!all && <button onClick={() => onUnit({ advAll: true })} style={{ background: "none", border: "none", color: "var(--violet)", fontSize: 10, padding: 0, cursor: "pointer", textAlign: "left" }}>+ altri eventi a mano</button>}
    </div>
  );
}

function DefIgnoreRow({ u, mySpeed, enemies, onUnit }) {
  const pick = enemies.units.find((e) => e.key === u.defTarget);
  const enemySpeed = pick ? (enemies.hasBuffGiver && pick.receivesBuff ? pick.buffed : pick.start) : null;
  const target = u.defTargetSpeed !== "" && u.defTargetSpeed != null ? num(u.defTargetSpeed) : enemySpeed;
  const r = target != null && u.defIgnoreSpd ? defIgnore(mySpeed, target, u.defFullAt) : null;
  const dmg = target != null && u.spdDmgMax ? spdDmgBonus(mySpeed, target, u.spdDmgMax) : null;
  // Speed buff a sé dopo ogni suo turno (Agrius, Roberto 29/12/2026): dal 2° turno è buffato.
  const buffedMe = u.selfBuff && (u.selfBuff.cd ?? 1) <= 1 ? mySpeed * (1 + speedBuffPct(u.eff) / 100) : null;
  const rb = r && buffedMe != null ? defIgnore(buffedMe, target, u.defFullAt) : null;
  const defMap = useContext(DefCtx);
  const turns = u.defIgnoreSpd ? defMap.get(u.key) : null;
  // Chi si mette lo speed buff dopo aver attaccato: il 2° turno si legge subito, senza
  // aprire niente (Roberto, 2/1/2027). Se dopo resta uguale basta una riga sola.
  const next = buffedMe != null ? turns?.[1] : null;
  const same = next && turns.slice(2, 4).every((x) => fmt(x.pct) === fmt(next.pct) && x.foe === next.foe);
  const from = next ? 2 : 1;
  const later = same ? [] : turns?.slice(from, 4) || [];
  return (
    <div style={{ marginTop: 5, fontSize: 10, color: "var(--violet)", lineHeight: 1.35 }}>
      <div style={{ fontWeight: 700, marginBottom: 2 }} title="Più sei veloce del nemico, più DEF ignori. Scegli il nemico dal Red team oppure scrivi a mano la sua speed.">
        {u.defIgnoreSpd ? "DEF ignorata contro:" : "Bonus danno contro:"}
      </div>
      <div style={{ display: "flex", gap: 3, alignItems: "center" }}>
        <select value={u.defTarget || ""} onChange={(e) => onUnit({ defTarget: e.target.value, defTargetSpeed: "" })} style={{ flex: 1, fontSize: 10, padding: "1px 2px", minWidth: 0 }}>
          <option value="">nemico…</option>
          {enemies.units.map((e) => <option key={e.key} value={e.key}>{e.name}</option>)}
        </select>
        <NumStep min="0" value={u.defTargetSpeed ?? ""} placeholder={enemySpeed != null ? String(Math.round(enemySpeed)) : "o speed"} title="Oppure scrivi la speed del nemico" onChange={(e) => onUnit({ defTargetSpeed: e.target.value })} style={{ width: 58, fontSize: 10, padding: "1px 3px" }} />
      </div>
      {turns?.length ? (
        <div title="Al primo turno di questo mostro nella timeline, con la speed del bersaglio in quel momento (buffato o no).">
          <div>1° turno: <strong>{fmt(turns[0].pct)}%</strong> <span style={{ color: "var(--text-faint)" }}>({turns[0].foeName ? `${turns[0].foeName} ` : ""}{fmt(turns[0].foe)}{turns[0].foeBuffed ? " buffata" : ""}) · 100% con {turns[0].needed}</span></div>
          {next && <div>{same ? "Dal 2° turno" : "2° turno"}: <strong>{fmt(next.pct)}%</strong> <span style={{ color: "var(--text-faint)" }}>(si mette lo speed buff: {fmt(next.me)}{next.foe !== turns[0].foe ? ` contro ${fmt(next.foe)}` : ""})</span></div>}
          {later.length > 0 && (
            <details style={{ marginTop: 1 }}>
              <summary style={{ cursor: "pointer", color: "var(--text-faint)", fontSize: 9 }}>turni dopo</summary>
              {later.map((x, i) => (
                <div key={i}>{i + from + 1}° turno: <strong>{fmt(x.pct)}%</strong> <span style={{ color: "var(--text-faint)" }}>({x.foeName ? `${x.foeName} ` : ""}{fmt(x.foe)}{x.foeBuffed ? " buffata" : ""})</span></div>
              ))}
            </details>
          )}
        </div>
      ) : r && (
        <>
          <div>{u.selfBuff ? "1° turno: " : ""}Ignori il <strong>{fmt(r.pct)}%</strong> della DEF · 100% con {r.needed}</div>
          {rb && <div>Dal 2° turno: <strong>{fmt(rb.pct)}%</strong> <span style={{ color: "var(--text-faint)" }}>(si mette lo speed buff: {fmt(buffedMe)})</span></div>}
        </>
      )}
      {dmg && <div title="Stima della community: +50% di danno ogni 25 di speed in più del nemico. Da verificare in gioco.">Danno <strong>+{fmt(dmg.pct)}%</strong> · massimo (+{dmg.max}%) con {dmg.needed} <span style={{ color: "var(--text-faint)" }}>(stima)</span></div>}
      {u.defIgnoreSpd && <div style={{ color: "var(--text-faint)", fontSize: 9 }}>100% della DEF con +{u.defFullAt || 126} di speed sul bersaglio</div>}
    </div>
  );
}

function chipStyle(on, color) {
  return {
    fontSize: 10.5, fontWeight: 700, padding: "3px 7px", borderRadius: 6, cursor: "pointer",
    border: `1px solid ${on ? color : "var(--border)"}`, background: on ? color : "transparent",
    color: on ? (color === BAR_WHITE ? "#1a1424" : "#fff") : "var(--text-muted)",
  };
}

function AddMonster({ monsters, onAdd }) {
  const [q, setQ] = useState("");
  // Ricerca (Nicola, 29/12/2026): prima chi INIZIA col testo, poi chi lo
  // contiene; niente doppioni "(ID ...)" tra i suggerimenti (come nel resto
  // del sito); più risultati, così con 2 lettere il nome giusto non resta fuori.
  const qq = q.trim().toLowerCase();
  const list = qq.length >= 2
    ? monsters
      .filter((m) => !/ \(ID \d+\)$/.test(m.n))
      .map((m) => {
        const names = [m.n, ...(m.alt || [])].map((x) => x.toLowerCase());
        const starts = names.some((x) => x.startsWith(qq) || x.split(/\s+/).some((w) => w.startsWith(qq)));
        return { m, hit: names.some((x) => x.includes(qq)), starts };
      })
      .filter((x) => x.hit)
      .sort((a, b) => (a.starts === b.starts ? a.m.n.localeCompare(b.m.n) : a.starts ? -1 : 1))
      .slice(0, 30)
      .map((x) => x.m)
    : [];
  // Cercando il nome NON risvegliato esce anche la forma risvegliata (prima),
  // così chi non ricorda il nome la vede (Flora, 31/12/2026).
  if (list.length) {
    const fam = new Map();
    for (const m of monsters) if (m.f != null && m.aw != null && !/ \(ID \d+\)$/.test(m.n)) {
      const k = `${m.f}|${m.e}`;
      if (!fam.has(k)) fam.set(k, []);
      fam.get(k).push(m);
    }
    const seen = new Set(list.map((m) => m.n));
    const out = [];
    for (const m of list) {
      if (m.aw === 0 && m.f != null) {
        for (const x of (fam.get(`${m.f}|${m.e}`) || []).filter((y) => y.aw > 0).sort((a, b) => b.aw - a.aw)) {
          if (!seen.has(x.n)) { seen.add(x.n); out.push(x); }
        }
      }
      out.push(m);
    }
    list.splice(0, list.length, ...out.slice(0, 40));
  }
  return (
    <div style={{ position: "relative", border: "1px dashed var(--border)", borderRadius: 8, padding: 7, minHeight: 60 }}>
      <input placeholder="+ mostro" title="Nome in inglese, almeno 2 lettere" value={q} onChange={(e) => setQ(e.target.value)}
        autoComplete="off" autoCorrect="off" autoCapitalize="off" spellCheck="false" style={{ width: "100%", fontSize: 12 }} />
      {list.length > 0 && (
        // Risultati DENTRO il riquadro (Flora, 23/12/2026): sopra/sotto le
        // altre carte su telefono finivano dietro alle sezioni successive.
        <div style={{ marginTop: 4, width: "100%", maxHeight: 300, overflowY: "auto", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}>
          {list.map((m) => (
            <button key={m.n} onClick={() => { onAdd(m.n); setQ(""); }}
              style={{ display: "flex", alignItems: "center", gap: 8, width: "100%", padding: "5px 8px", background: "none", border: "none", color: "var(--text)", cursor: "pointer", textAlign: "left", fontSize: 12 }}>
              <Icon src={m.i} src2={m.ai} name={m.n} el={m.e} size={26} />
              <span style={{ flex: 1 }}>{m.n}{m.alt?.length ? <span style={{ color: "var(--text-faint)" }}> / {m.alt.join(" / ")}</span> : null}</span>
              <span className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)" }}>{m.s ?? "?"}</span>
            </button>
          ))}
        </div>
      )}
    </div>
  );
}

function Timeline({ sim, ticks, onTicks }) {
  const segs = sim.segments;
  const first = segs[0];
  const n = first.order.length ? first.rows.get(first.order[0].key).length : 0;
  return (
    <div className="card" style={{ marginTop: 12, padding: 10 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 6 }}>
        <strong style={{ fontSize: 13 }}>Timeline</strong>
        {/* Niente elenco eventi qui (Flora, 31/12/2026): sono già nella timeline e nelle righe sotto. */}
        <div style={{ flex: 1 }} />
        <label style={{ fontSize: 11, color: "var(--text-faint)" }}>Tick{" "}
          <NumStep min="5" max="120" value={ticks} placeholder={`auto ${n}`} title="Vuoto = automatico: finché tutti hanno fatto 2 turni" onChange={(e) => onTicks(e.target.value === "" ? "" : String(Math.max(0, Number(e.target.value) || 0)))} style={{ width: 84, fontSize: 11 }} />
        </label>
      </div>
      {!first.order.length ? (
        <p style={{ fontSize: 12, color: "var(--text-faint)", margin: 0 }}>Aggiungi i mostri alle squadre.</p>
      ) : segs.map((seg, si) => (
        <div key={si} style={{ marginTop: si ? 10 : 0 }}>
          {segs.length > 1 && (
            <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", marginBottom: 4 }}>
              <strong style={{ fontSize: 12, color: "var(--red)" }}>{seg.title}</strong>
              {seg.cdIn?.length > 0 && (
                <span style={{ fontSize: 11, color: "var(--text-faint)" }}>
                  in ricarica dall'ondata prima: {seg.cdIn.map((x) => `${x.name} ${x.turns} turni`).join(", ")}
                </span>
              )}
            </div>
          )}
          <TickTable seg={seg} />
        </div>
      ))}
    </div>
  );
}

function TickTable({ seg }) {
  const n = seg.order.length ? seg.rows.get(seg.order[0].key).length : 0;
  return (
    <div style={{ overflowX: "auto", overflowY: "hidden" }}>
      <table style={{ borderCollapse: "separate", borderSpacing: 2, fontSize: 10.5 }}>
        <thead>
          <tr>
            <th />
            {Array.from({ length: n }, (_, i) => <th key={i} className="f-mono" style={{ color: "var(--text-faint)", fontWeight: 400, minWidth: 34 }}>{i + 1}</th>)}
          </tr>
        </thead>
        <tbody>
          {seg.order.map((u) => {
            const color = u.team === "green" ? "var(--green)" : "var(--red)";
            const soft = u.team === "green" ? "var(--green-soft)" : "var(--red-soft)";
            // Parte già buffato (speed buff da un'ondata prima) o coi buff in testa (Chilling, Elsharion, Miles).
            // Riquadro davanti alla riga (come lo schema di Roberto): blu con
            // l'icona dello speed buff e la speed GIÀ buffata se in questa
            // battaglia il mostro riceve lo speed buff (in qualsiasi tick);
            // altrimenti grigio con la speed normale. "S" arancione = Swift.
            // Blu = al suo primo turno ha già lo speed buff (Roberto).
            const getsBuff = !!seg.firstBuffed?.get(u.key);
            // Riceve la barra da una skill di squadra, anche se nei tick mostrati non fa in
            // tempo a muovere (Roberto, 1/1/2027: con Bernard sembrava la desse a uno solo).
            const getsBar = seg.seen.get(u.key).some((c) => c.barGot || c.boosted);
            const blue = getsBuff || headBuffs(u) > 0;
            const shown = seg.boxSpeed?.get(u.key) ?? u.start;
            return (
              <tr key={u.key}>
                <td style={{ whiteSpace: "nowrap", paddingRight: 6, position: "sticky", left: 0, zIndex: 1, background: "var(--bg-soft)" }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 5 }}>
                    <Icon src={u.icon} src2={u.icon2} name={u.displayName} el={u.element} size={24} />
                    {u.swift && <span title="Swift" style={{ fontSize: 9.5, fontWeight: 800, background: "var(--ember)", color: "#fff", borderRadius: 4, padding: "1px 4px" }}>S</span>}
                    <span title={getsBuff ? `Con speed buff (senza: ${fmt(u.start)})` : "Speed in battaglia"} style={{ display: "inline-flex", alignItems: "center", gap: 3, padding: "2px 6px", borderRadius: 5, fontWeight: 700, background: blue ? BLUE : "var(--surface)", color: blue ? "#fff" : "var(--text-muted)", border: `1px solid ${color}` }}>
                      {fmt(shown)}
                      {(getsBuff || seg.seen.get(u.key).some((c) => c.buffed)) && <FxIcon kind="speed" title={getsBuff ? "Speed buff (già al primo turno)" : "Speed buff (arriva durante la battaglia, es. se lo lancia lui)"} fallback={<span style={{ fontSize: 10 }}>⏩</span>} />}
                      {getsBar && <span title="Riceve barra" style={{ fontSize: 9.5, fontWeight: 800, background: "#fff", color: "#1a1626", borderRadius: 3, padding: "0 3px" }}>⤴</span>}
                      {u.chilling && chillBuffsOf(u) >= 1 && <FxIcon kind="immunity" title="Immunità" fallback={<BuffDot l="W" title="Will (Immunità)" />} />}
                      {u.chilling && chillBuffsOf(u) >= 2 && <FxIcon kind="shield" title="Shield" fallback={<BuffDot l="S" title="Shield" />} />}
                      {u.chilling && chillBuffsOf(u) > 2 && <BuffDot l={`+${chillBuffsOf(u) - 2}`} title="Altri buff in testa" />}
                      {u.buffSpd && allyBuffsOf(u) > 0 && <BuffDot l={`+${allyBuffsOf(u)}`} title={buffWho(u)} />}
                    </span>
                  </span>
                </td>
                {seg.rows.get(u.key).map((c, i) => (
                  <td key={i} className="f-mono" style={{
                    textAlign: "center", padding: "2px 3px", borderRadius: 4,
                    background: c.acted ? color : soft, color: c.acted ? "#fff" : "var(--text-muted)",
                    fontWeight: c.acted ? 700 : 400, borderBottom: c.buffed ? `3px solid ${BLUE}` : "3px solid transparent",
                    boxShadow: c.boosted ? "inset 0 0 0 2px #fff" : undefined,
                  }} title={cellTitle(c, u)}>
                    {c.acted ? `#${c.acted}` : Math.round(c.atb)}
                    {cellNote(c)}
                  </td>
                ))}
              </tr>
            );
          })}
        </tbody>
      </table>
      {/* Legenda compatta (Flora, 25/12/2026): tutto su poche righe. */}
      <div style={{ fontSize: 10, lineHeight: 1.35, color: "var(--text-faint)", marginTop: 5, display: "flex", gap: "2px 10px", flexWrap: "wrap" }}>
        <span><FxIcon kind="speed" title="Speed buff" size={10} fallback={<b style={{ color: BLUE }}>⏩</b>} /> dà/riceve speed buff</span>
        <span><b style={{ color: "var(--gold)" }}>⤴</b> barra a tutti · <b style={{ color: "var(--gold)" }}>⤴1</b> a uno</span>
        <span><b style={{ color: "#fff" }}>+30</b> barra ricevuta</span>
        <span><b>cd2</b> ricarica</span>
        <span>bordo bianco: turno grazie alla barra</span>
        <span>riga blu: buff attivo</span>
        <span style={{ color: "#ff8a8a" }}>−30 / stun / salta: effetti negativi (se entrano)</span>
      </div>
      <Specs seg={seg} />
    </div>
  );
}

// Cosa succede in una cella della timeline (Flora, 21/12/2026: buff e barre
// vanno sempre mostrati, quando si attivano e quando si possono attivare).
// "34,5" e non "34.5".
const itn = (v) => String(v).replace(".", ",");
const USED_ICON = { self: "", buff: "⏩", all: "⤴", one: "⤴1", reset: "⟲", imm: "🛡" };
// Specifiche delle skill (Flora, 21/12/2026): sulle carte solo i tasti,
// i dettagli (quanto, ricarica, condizione) qui sotto la timeline.
function Specs({ seg }) {
  const list = seg.order.filter((u) => u.support || u.selfBuff || u.stack || u.buffSpd);
  if (!list.length) return null;
  const pct = (v) => (v >= 100 ? "piena" : `+${itn(v)}%`);
  return (
    <div style={{ fontSize: 11, color: "var(--text-muted)", marginTop: 8, borderTop: "1px solid var(--border-soft)", paddingTop: 6, display: "grid", gap: 2 }}>
      {list.map((u) => {
        const sp = u.support || {};
        const bits = [
          sp.buffHas && `§SPD§speed buff alla squadra per ${sp.buffTurns || 2} turn${sp.buffTurns === 1 ? "o" : "i"}${sp.buffCd ? ` · ricarica ${sp.buffCd}` : ""}${sp.buff ? "" : " (spento)"}`,
          sp.atbAllPct != null && `⤴ barra ${pct(sp.atbAllPct)} a tutti${sp.atbAllCd ? ` · ricarica ${sp.atbAllCd}` : ""}${sp.atbAllCond ? " · solo a condizione" : ""}${sp.atbAll != null ? "" : " (spento)"}`,
          sp.atbOnePct != null && `⤴1 ${sp.oneExtra ? "turno extra" : `barra ${pct(sp.atbOnePct)}`} a un alleato${sp.oneBuff ? ` + speed buff a lui per ${sp.oneBuff} turni` : ""}${sp.atbOneCd ? ` · ricarica ${sp.atbOneCd}` : ""}${sp.atbOneCond ? " · solo a condizione" : ""}${sp.atbOne != null ? "" : " (spento)"}`,
          u.selfBuff && `§SPD§speed buff a sé${u.selfBuff.cd > 1 ? ` · ricarica ${u.selfBuff.cd}` : " ogni turno"}`,
          sp.allZero && `porta a 0 la barra di tutti, alleati e nemici, e resta stunnato`,
          sp.imm?.who === "one" && `🛡 Immunità a un alleato per ${sp.imm.turns} turn${sp.imm.turns === 1 ? "o" : "i"} · ricarica ${sp.imm.cd}`,
          sp.fastPace && `Fast Pace: barra al 100% a tutti · ricarica ${sp.fastPaceCd || 4}`,
          sp.resetCdTurn && `⟲ azzera le ricariche degli alleati al suo ${sp.resetCdTurn}° turno`,
          u.buffSpd && `↑ +${buffStep(u, 1)} per ogni buff ${u.buffSpd.foes ? "su alleati, lui e nemici (max 100%)" : "sugli alleati e su di lui (max 100)"}`,
          u.stack && `↑ +${u.stack.flat != null ? `${u.stack.flat} speed` : `${u.stack.pct}%`} ${u.stack.on === "own" ? "a ogni suo turno" : "a ogni turno nemico"} (max ${u.stack.flat != null ? u.stack.cap : `${u.stack.cap}%`})`,
        ].filter(Boolean);
        if (!bits.length) return null;
        return (
          <div key={u.key}>
            <strong style={{ color: u.team === "green" ? "var(--green)" : "var(--red)" }}>{u.displayName || u.name}</strong>: {bits.map((b, i) => (
              <span key={i}>{i > 0 && " · "}{b.startsWith("§SPD§") ? <><FxIcon kind="speed" title="Speed buff" fallback="⏩" /> {b.slice(5)}</> : b}</span>
            ))}
          </div>
        );
      })}
    </div>
  );
}

function cellNote(c) {
  const bits = [];
  if (c.used) bits.push(<span key="u" style={{ display: "inline-flex", gap: 1 }}>{c.used.map((k, i) => k === "buff" ? <FxIcon key={i} kind="speed" title="Dà lo speed buff" size={10} fallback={<span>⏩</span>} /> : <span key={i}>{USED_ICON[k]}</span>)}</span>);
  if (c.cdLeft) bits.push(<span key="c" style={{ opacity: 0.8 }}>cd{c.cdLeft}</span>);
  if (c.barIn) bits.push(<span key="b" style={{ color: "#fff" }}>+{itn(Math.round(c.barIn * 10) / 10)}</span>);
  if (c.stunned) bits.push(<span key="z" style={{ color: "#ff8a8a" }}>salta</span>);
  if (c.selfStun) bits.push(<span key="ss" style={{ color: "#ff8a8a" }}>si stunna</span>);
  if (c.hostile) bits.push(<span key="h" style={{ color: "#ff8a8a" }}>{c.hostile.map((k) => (k === "stun" ? "stun" : k === "slow" ? "slow" : "↓")).join(" ")}</span>);
  if (c.barOut) bits.push(<span key="o" style={{ color: "#ff8a8a" }}>−{c.barOut}</span>);
  if (c.stunIn) bits.push(<span key="s" style={{ color: "#ff8a8a" }}>stun</span>);
  if (c.slowIn) bits.push(<span key="sl" style={{ color: "#ff8a8a" }}>slow</span>);
  if (c.defIgn) bits.push(<span key="d" style={{ color: "#c9b6ff" }}>{Math.round(c.defIgn.pct)}%</span>);
  if (c.stealIn) bits.push(<span key="gi" style={{ color: "#8fb8ff" }}>+buff</span>);
  if (c.stealOut) bits.push(<span key="go" style={{ color: "#ff8a8a" }}>−buff</span>);
  if (c.buffIn) bits.push(<FxIcon key="f" kind="speed" title="Riceve lo speed buff" size={10} fallback={<span style={{ color: "#8fb8ff" }}>⏩</span>} />);
  if (!bits.length) return null;
  return <div style={{ fontSize: 8.5, lineHeight: 1, marginTop: 1, display: "flex", gap: 2, justifyContent: "center", whiteSpace: "nowrap" }}>{bits}</div>;
}
function cellTitle(c, u) {
  const t = [];
  if (c.used?.includes("buff")) t.push(`${u.name} dà lo speed buff alla squadra`);
  if (c.used?.includes("all")) t.push(`${u.name} dà barra a tutti gli alleati`);
  if (c.used?.includes("one")) t.push(`${u.name} dà ${u.support?.oneExtra && !c.alt ? "un turno extra" : "barra"}${u.support?.oneBuff && !c.alt ? " + speed buff" : ""} a un alleato`);
  if (c.used?.includes("reset")) t.push(`${u.name} azzera le ricariche degli alleati`);
  if (c.used?.includes("imm")) t.push(`${u.name} dà l'Immunità`);
  if (c.immIn) t.push("Riceve l'Immunità");
  if (c.extra) t.push("Turno extra: rigioca subito");
  if (c.selfStun) t.push("Si stunna da solo: salta il prossimo turno");
  if (c.immBlock) t.push(u.immune ? "Immune (sua passiva o Immunità): effetto bloccato" : "Immunità: pushback/slow/stun bloccati");
  if (c.cdLeft) t.push(`Skill di supporto in ricarica: pronta tra ${c.cdLeft} turn${c.cdLeft === 1 ? "o" : "i"}`);
  if (c.barIn) t.push(`Riceve +${itn(Math.round(c.barIn * 10) / 10)}% di barra`);
  if (c.buffIn) t.push("Riceve lo speed buff");
  if (c.stealIn) t.push("Riceve il buff rubato (2 turni)");
  if (c.stealOut) t.push("Perde un buff (rubato)");
  if (c.boosted) t.push("Turno preso grazie alla barra di un alleato");
  if (c.stunned) t.push("Stordito: salta il turno (se lo stun è entrato)");
  if (c.barOut) t.push(`Perde ${c.barOut}% di barra (se il pushback è entrato)`);
  if (c.stunIn) t.push("Viene stordito (se entra)");
  if (c.slowIn) t.push("Riceve lo slow: −30% di speed (se entra)");
  if (c.defIgn) t.push(`Ignora il ${fmt(c.defIgn.pct)}% della DEF${c.defIgn.foeName ? ` di ${c.defIgn.foeName}` : ""} (${fmt(c.defIgn.me)} contro ${fmt(c.defIgn.foe)}${c.defIgn.foeBuffed ? ", buffata" : ""})`);
  return t.length ? t.join(" · ") : undefined;
}

function BuffDot({ l, title }) {
  return <span title={title} style={{ fontSize: 8.5, fontWeight: 800, background: BLUE, color: "#fff", borderRadius: 3, padding: "0 3px" }}>{l}</span>;
}

// Modalità Dungeon: cerchi il dungeon per nome, scegli il piano e il Red team
// si riempie con TUTTI i nemici del piano (tutte le ondate insieme, doppioni
// tolti): il team non si cambia tra un'ondata e l'altra, quindi il tuning va
// fatto contro tutto il piano. Dati SWARFARM dalla sync dei mostri.
function DungeonPicker({ dungeons, enemyInfo, onLoad }) {
  const [q, setQ] = useState("");
  const [dId, setDId] = useState("");
  const [li, setLi] = useState("");
  if (dungeons == null) return <div style={{ fontSize: 11.5, color: "var(--text-faint)", marginBottom: 8 }}>Carico i dungeon…</div>;
  if (!dungeons.length) {
    return <div style={{ fontSize: 11.5, color: "var(--ember)", marginBottom: 8 }}>Nemici dei dungeon non ancora sincronizzati: un Admin deve rilanciare la sincronizzazione dei mostri.</div>;
  }
  const d = dungeons.find((x) => String(x.id) === dId);
  const matches = !d && q.trim().length >= 2
    ? dungeons.filter((x) => x.n.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 12)
    : [];
  const lv = d && li !== "" ? d.l[Number(li)] : null;
  // Tutti i nemici del piano, ognuno con la sua ondata.
  const enemies = lv ? lv.w.flatMap((w, wi) => w.map(([c, sp]) => [c, sp, wi + 1])) : [];
  const sel = { fontSize: 11.5, padding: "2px 4px", width: "auto", maxWidth: 220 };
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center", marginBottom: 8, fontSize: 12 }}>
      <span style={{ color: "var(--red)", fontWeight: 700 }}>Dungeon</span>
      {d ? (
        <button className="btn btn-ghost" style={{ padding: "2px 7px", fontSize: 11.5 }} title="Cambia dungeon" onClick={() => { setDId(""); setLi(""); setQ(""); }}>
          {d.n} ✕
        </button>
      ) : (
        <span style={{ position: "relative" }}>
          <input placeholder="cerca dungeon…" value={q} onChange={(e) => setQ(e.target.value)} style={{ fontSize: 11.5, padding: "2px 6px", width: 170 }} />
          {matches.length > 0 && (
            <div style={{ marginTop: 4, width: "100%", maxHeight: 280, overflowY: "auto", background: "var(--surface)", border: "1px solid var(--border)", borderRadius: 8 }}>
              {matches.map((x) => (
                <button key={x.id} onClick={() => { setDId(String(x.id)); setLi(""); }}
                  style={{ display: "block", width: "100%", padding: "5px 8px", background: "none", border: "none", color: "var(--text)", cursor: "pointer", textAlign: "left", fontSize: 12 }}>
                  {x.n} <span style={{ color: "var(--text-faint)", fontSize: 10 }}>{x.c}</span>
                </button>
              ))}
            </div>
          )}
        </span>
      )}
      {d && (
        <select value={li} onChange={(e) => setLi(e.target.value)} style={sel}>
          <option value="">piano…</option>
          {d.l.map((l, i) => <option key={i} value={i}>{`B${l.f}${l.d && l.d !== "Normal" ? ` ${l.d}` : ""}`}</option>)}
        </select>
      )}
      {enemies.length > 0 && (
        <button className="btn btn-ghost" style={{ padding: "3px 8px", fontSize: 11.5, display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }} onClick={() => onLoad(enemies)}>
          Carica tutto il piano
          {enemies.map(([c, s, w], i) => {
            const m = enemyInfo(c);
            return (
              <span key={i} title={`${m.n} · ondata ${w}`} style={{ display: "inline-flex", alignItems: "center", gap: 2, marginLeft: i && enemies[i - 1][2] !== w ? 8 : 0 }}>
                <Icon src={m.i} name={m.n} el={m.e} size={22} />
                <span className="f-mono" style={{ fontSize: 10 }}>{s ?? "?"}</span>
              </span>
            );
          })}
        </button>
      )}
    </div>
  );
}
