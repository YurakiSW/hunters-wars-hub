"use client";
// Speed Tuner: richiama un team da qualsiasi altro tool del sito (Flora, 2/1/2027).
// Si portano SOLO i mostri, leader per primo: niente rune, speed o altri dati.
import { useEffect, useMemo, useState } from "react";
import Modal from "./Modal";
import { callApi } from "./admin/shared";
import { getMonsterList } from "./MonsterCrest";
import { TeamTile } from "./team/TeamBits";
import { normalizeMonsterName } from "../lib/textUtils";

const byLead = (units) => { const l = units.find((u) => u.lead); return (l ? [l, ...units.filter((u) => u !== l)] : units).map((u) => u.name); };
const unitsOf = (list) => (list || []).map((t) => ({ names: byLead((t.units || []).slice(0, 3)) }));
// Ogni tool: stesso nome del menu, da dove si legge e come si ricavano i team.
const TOOLS = [
  { id: "mine", label: "I miei team", reads: [["/api/my-teams", (d) => unitsOf(d.teams)]] },
  { id: "deck", label: "ATK Deck", reads: [["/api/decks", (d) => unitsOf(d.decks)]] },
  { id: "counters", label: "Counters", reads: [["/api/defs", (d) => (d.defs || []).filter((x) => x.status !== "rejected").flatMap((x) => [
    { names: x.monsters, note: "difesa nemica" },
    ...(x.counters || []).filter((c) => c.status !== "rejected").map((c) => ({ names: byLead((c.units || []).slice(0, 3)), vs: x.monsters })),
  ])]] },
  { id: "gilda", label: "Difese Gilda", reads: [["/api/guild-defenses", (d) => (d.teams || []).map((t) => ({ names: t.monsterNames }))]] },
  { id: "def", label: "DEF Builds", reads: [["/api/def-teams", (d) => unitsOf(d.teams)], ["/api/def-builds", (d) => unitsOf(d.cards)]] },
];
const chip = (on) => ({ padding: "6px 11px", fontSize: 12.5, fontWeight: 700, borderRadius: 8, border: `1px solid ${on ? "var(--gold)" : "var(--border)"}`, background: on ? "rgba(211,169,79,.14)" : "transparent", color: on ? "var(--gold)" : "var(--text-muted)" });
const PAGE = 24;
// Riaprendo il pannello non si rilegge tutto: le risposte valgono 2 minuti.
const cache = new Map();
function read(url) {
  const c = cache.get(url);
  if (c && Date.now() - c.at < 120000) return c.p;
  const p = callApi(url).then((r) => { if (!r.ok) { cache.delete(url); throw new Error(r.error); } return r.data; });
  cache.set(url, { at: Date.now(), p });
  return p;
}

export default function TeamLoader({ title, monsters, onPick, onClose }) {
  const [got, setGot] = useState({}); // tool -> team, oppure "errore"
  const [tool, setTool] = useState("all");
  const [q, setQ] = useState("");
  const [shown, setShown] = useState(PAGE);
  const [star, setStar] = useState(null); // 4 | 5 | null
  const [natural, setNatural] = useState(new Map());
  useEffect(() => { getMonsterList().then((l) => setNatural(new Map((l || []).filter((m) => m.naturalStars != null).map((m) => [normalizeMonsterName(m.name), m.naturalStars])))); }, []);
  useEffect(() => {
    let alive = true;
    for (const t of TOOLS) {
      Promise.all(t.reads.map(([url, teams]) => read(url).then(teams)))
        .then((l) => alive && setGot((g) => ({ ...g, [t.id]: l.flat() })))
        .catch(() => alive && setGot((g) => ({ ...g, [t.id]: "errore" })));
    }
    return () => { alive = false; };
  }, []);

  const find = useMemo(() => {
    const map = new Map();
    for (const m of monsters) for (const n of [m.n, ...(m.alt || [])]) if (!map.has(normalizeMonsterName(n))) map.set(normalizeMonsterName(n), m);
    return (name) => map.get(normalizeMonsterName(name)) || map.get(normalizeMonsterName(String(name || "").replace(/ \(ID \d+\)$/, "")));
  }, [monsters]);
  // Stesso team in più tool = una voce sola, con scritto da dove viene.
  const teams = useMemo(() => {
    const out = new Map();
    for (const t of TOOLS) for (const x of Array.isArray(got[t.id]) ? got[t.id] : []) {
      const mons = (x.names || []).map(find).filter(Boolean);
      if (!mons.length) continue;
      const names = mons.map((m) => m.n), key = [names[0], ...names.slice(1).sort()].join("|");
      if (!out.has(key)) out.set(key, { key, names, words: mons.flatMap((m) => [m.n, ...(m.alt || [])]).join(" ").toLowerCase(), from: {}, vs: [] });
      const e = out.get(key);
      e.from[t.id] ??= { label: t.label, notes: new Set() };
      if (x.note) e.from[t.id].notes.add(x.note);
      if (x.vs) e.vs.push(x.vs.join(" / "));
    }
    return [...out.values()];
  }, [got, find]);

  const words = q.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Come in ATK Deck: basta un 5★ naturale e il team vale solo sulle torri 5★.
  const isFive = (t) => t.names.some((n) => natural.get(normalizeMonsterName(n)) === 5);
  const inTool = teams.filter((t) => (tool === "all" || t.from[tool]) && (!star || isFive(t) === (star === 5)));
  const own = inTool.filter((t) => words.every((w) => t.words.includes(w)));
  // In fondo i counter CONTRO il mostro cercato.
  const against = words.length ? inTool.filter((t) => !own.includes(t) && (tool === "all" || tool === "counters") && t.vs.some((v) => words.every((w) => v.toLowerCase().includes(w)))) : [];
  const list = [...own, ...against];
  const waiting = TOOLS.filter((t) => (tool === "all" || tool === t.id) && !got[t.id]);
  const broken = TOOLS.filter((t) => (tool === "all" || tool === t.id) && got[t.id] === "errore");
  const info = (t) => {
    const parts = Object.entries(t.from).filter(([id]) => tool === "all" || id === tool).map(([, f]) => [f.label, ...f.notes].join(": "));
    const vs = t.vs.find((v) => words.length && words.every((w) => v.toLowerCase().includes(w))) || t.vs[0];
    if (vs && (tool === "all" || tool === "counters")) parts.push(`contro ${vs}${t.vs.length > 1 ? ` +${t.vs.length - 1}` : ""}`);
    return parts.join(" · ");
  };
  const faint = { color: "var(--text-faint)", fontSize: 13, margin: 0 };
  return (
    <Modal title={title} onClose={onClose} wide>
      <div style={{ position: "sticky", top: -24, zIndex: 2, background: "var(--surface)", padding: "4px 0 10px" }}>
        <div style={{ display: "flex", gap: 6 }}>
          <input placeholder="Cerca per mostro..." value={q} onChange={(e) => { setQ(e.target.value); setShown(PAGE); }} style={{ fontSize: 16, flex: 1, minWidth: 0 }} />
          {[4, 5].map((n) => <button key={n} aria-pressed={star === n} aria-label={`Solo team ${n} stelle`} onClick={() => { setStar(star === n ? null : n); setShown(PAGE); }} style={{ ...chip(star === n), flexShrink: 0, fontSize: 14 }}>{n}★</button>)}
        </div>
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginTop: 8 }}>
          {[{ id: "all", label: "Tutti" }, ...TOOLS].map((t) => {
            const on = tool === t.id;
            return <button key={t.id} aria-pressed={on} onClick={() => { setTool(t.id); setShown(PAGE); }}
              style={chip(on)}>{t.label}</button>;
          })}
        </div>
      </div>
      <div style={{ display: "grid", gap: 8, gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 290px), 1fr))" }}>
        {list.slice(0, shown).map((t) => (
          <TeamTile key={t.key} units={t.names.map((name, i) => ({ name, lead: i === 0, setsOpt: null }))} onOpen={() => onPick(t.names)}>
            <span style={{ fontSize: 11, color: "var(--text-faint)" }}>{info(t)}</span>
          </TeamTile>
        ))}
      </div>
      {list.length > shown && <button className="btn btn-ghost" style={{ width: "100%", marginTop: 10 }} onClick={() => setShown(shown + PAGE)}>Mostra altri ({list.length - shown})</button>}
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: list.length ? 10 : 0 }}>
        {waiting.length > 0 && <p style={faint}>Caricamento...</p>}
        {broken.length > 0 && <p style={{ ...faint, color: "var(--red)" }}>Non si è caricato: {broken.map((t) => t.label).join(", ")}. Chiudi e riapri per riprovare.</p>}
        {!list.length && !waiting.length && !broken.length && <p style={faint}>{words.length || star ? "Nessun team trovato." : "Qui non ci sono ancora team."}</p>}
      </div>
    </Modal>
  );
}
