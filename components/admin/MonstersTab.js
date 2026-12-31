"use client";
import { useEffect, useState } from "react";
import MonsterCrest, { invalidateMonsterCache, invalidateTwinCache } from "../MonsterCrest";
import MonsterPicker from "../MonsterPicker";
import Sticker from "../Sticker";
import { dataOraIt } from "../../lib/format";
import { Spinner, Loading, Hint, Result, Fold, callApi } from "./shared";

export default function MonstersTab({ isAdmin }) {
  // Cambia dopo ogni sincronizzazione: skill e coppie si ricaricano da sole.
  const [version, setVersion] = useState(0);
  return (
    <div>
      {isAdmin && <SyncCard onSynced={() => setVersion((v) => v + 1)} />}
      {isAdmin && <SkillCheckCard key={`skill-${version}`} />}
      <TwinPairsCard key={`twins-${version}`} />
      <Fold title="Nomignoli di gilda"><Aliases /></Fold>
      <Fold title="Aggiungi un mostro a mano"><ManualMonsters /></Fold>
    </div>
  );
}

function SyncCard({ onSynced }) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);
  const [fresh, setFresh] = useState([]);

  async function sync() {
    setBusy(true);
    setResult(null);
    const r = await callApi("/api/admin/monsters/sync", "POST");
    setBusy(false);
    if (!r.ok) return setResult({ ok: false, text: r.error });
    const { count, doppioniSistemati, collabAuto, newSinceLastSync } = r.data;
    setResult({
      ok: true,
      text: `Bestiario aggiornato: ${count} mostri.` +
        (doppioniSistemati?.length ? ` Doppioni sistemati: ${doppioniSistemati.length}.` : "") +
        (collabAuto?.added ? ` Collab nuovi abbinati: ${collabAuto.added}.` : ""),
    });
    setFresh(newSinceLastSync || []);
    invalidateMonsterCache();
    invalidateTwinCache();
    onSynced();
  }

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <button className="btn btn-primary" disabled={busy} onClick={sync}>{busy && <Spinner />}🔃 Sincronizza bestiario</button>
      {busy && <Sticker name="letto" size={90} alt="" style={{ marginLeft: 10, verticalAlign: "middle" }} />}
      <Hint style={{ margin: "8px 0 0" }}>Scarica da swarfarm mostri, icone, statistiche e skill. Lancialo quando escono mostri nuovi o un collab.</Hint>
      <Result result={result} />
      {fresh.length > 0 && (
        <div style={{ marginTop: 8, display: "flex", alignItems: "flex-start", gap: 8 }}>
          <Sticker name="saltella" size={52} style={{ flexShrink: 0 }} />
          <div>
            <div className="f-mono" style={{ fontSize: 10.5, color: "var(--gold)", marginBottom: 4 }}>MOSTRI NUOVI ({fresh.length})</div>
            <p style={{ fontSize: 12, color: "var(--text-muted)", margin: 0 }}>{fresh.map((m) => m.name).join(", ")}</p>
          </div>
        </div>
      )}
    </div>
  );
}

// Speed Tuner: a ogni sincronizzazione ogni mostro viene provato in una battaglia
// finta e confrontato col testo della skill (lib/skillCheck.js).
function SkillCheckCard() {
  const [d, setD] = useState(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { callApi("/api/admin/skill-audit").then((r) => setD(r.data)); }, []);
  if (!d) return <div className="card" style={{ marginBottom: 12 }}><Loading>Controllo skill...</Loading></div>;
  const check = d.check;
  // Anche le frasi che il lettore non ha capito sono da sistemare.
  const unread = (d.list || []).filter((m) => !m.w || m.w === "warn");
  const bad = [...(check?.toFix || []), ...unread.map((m) => ({ n: m.n, i: m.i, x: m.s.map((t) => ({ t: "frase non capita", c: typeof t === "string" ? t : t.t })) }))];
  const color = !check ? "var(--border)" : bad.length ? "var(--red)" : "var(--green)";
  return (
    <div className="card" style={{ marginBottom: 12, borderColor: color }}>
      <div className="section-label">Speed Tuner — controllo skill</div>
      {!check ? <Hint style={{ margin: 0 }}>Ancora nessun controllo: premi &quot;Sincronizza bestiario&quot;.</Hint> : (
        <>
          <div style={{ fontWeight: 700, fontSize: 13.5, color }}>
            {bad.length ? `Da sistemare: ${bad.length} mostri su ${check.checked}` : `Tutti i ${check.checked} mostri a posto`}
          </div>
          <Hint style={{ margin: "4px 0 0" }}>La timeline di ogni mostro viene confrontata con il testo delle sue skill. Ultimo controllo: {dataOraIt(d.at)}.</Hint>
          {bad.length > 0 && <button type="button" className="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => setOpen((v) => !v)}>{open ? "Chiudi" : "Vedi quali"}</button>}
          {open && bad.map((m, k) => (
            <div key={k} style={{ marginTop: 10, fontSize: 12.5 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}>{m.i && <img src={m.i} alt="" width={24} height={24} style={{ borderRadius: 4 }} />}{m.n}</div>
              {m.x.map((x, i) => <div key={i} style={{ marginTop: 3 }}><b>{x.t}</b>: {x.c}{x.x ? ` (${x.x})` : ""}{x.text && <span style={{ color: "var(--text-faint)" }}> “{x.text}”</span>}</div>)}
            </div>
          ))}
          <div style={{ marginTop: 10 }}>
            <a className="btn btn-ghost" href="/api/admin/skill-audit?full=1" download="skill-tutti-i-mostri.json">⬇ Skill di tutti i mostri (.json)</a>
          </div>
        </>
      )}
    </div>
  );
}

// Coppie collab <-> versione normale: due mostri diversi in game (nome, ID e
// aspetto) ma con kit e stat identici. Il sito li tratta come UN solo mostro,
// così i counter non si duplicano e le statistiche si sommano.
function TwinPairsCard() {
  const [pairs, setPairs] = useState(null);
  const [auto, setAuto] = useState(new Set());
  const [query, setQuery] = useState("");
  const [alt, setAlt] = useState("");
  const [canonical, setCanonical] = useState("");
  const [result, setResult] = useState(null);

  async function load() {
    const r = await callApi("/api/admin/monsters/twins");
    if (!r.ok) return setResult({ ok: false, text: r.error });
    setPairs(r.data.pairs || []);
    setAuto(new Set((r.data.autoLast?.pairs || []).map((p) => p.altName.toLowerCase())));
  }
  useEffect(() => { load(); }, []);

  async function save(body, text) {
    const r = await callApi("/api/admin/monsters/twins", "POST", body);
    setResult(r.ok ? { ok: true, text } : { ok: false, text: r.error });
    if (!r.ok) return;
    invalidateTwinCache();
    setAlt(""); setCanonical("");
    load();
  }

  if (!pairs) return <div className="card" style={{ marginBottom: 12 }}><Loading /><Result result={result} /></div>;
  // Un nome qualsiasi della coppia trova la riga; ordine alfabetico per versione normale.
  const q = query.trim().toLowerCase();
  const rows = pairs.flatMap((p) => p.alts.map((a) => ({ alt: a, canonical: p.canonical })))
    .filter((r) => !q || r.alt.toLowerCase().includes(q) || r.canonical.toLowerCase().includes(q))
    .sort((a, b) => a.canonical.localeCompare(b.canonical) || a.alt.localeCompare(b.alt));
  const total = pairs.reduce((s, p) => s + p.alts.length, 0);

  return (
    <div className="card" style={{ marginBottom: 12 }}>
      <div className="section-label">Collab ↔ versione normale ({total})</div>
      <Hint>
        Un mostro collab e la sua versione normale valgono come lo stesso mostro. I collab nuovi si abbinano da soli a ogni
        sincronizzazione; se ne manca uno, aggiungilo qui.
      </Hint>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <div style={{ flex: 1, minWidth: 190 }}><MonsterPicker value={alt} onChange={setAlt} placeholder="Mostro collab" /></div>
        <span style={{ color: "var(--text-faint)" }}>→</span>
        <div style={{ flex: 1, minWidth: 190 }}><MonsterPicker value={canonical} onChange={setCanonical} placeholder="Versione normale" /></div>
        <button className="btn btn-gold" disabled={!alt.trim() || !canonical.trim()} onClick={() => save({ altName: alt, canonicalName: canonical }, `Coppia salvata: ${alt} → ${canonical}.`)}>+ Aggiungi</button>
      </div>
      <Result result={result} />
      <details style={{ marginTop: 14 }}>
        <summary style={{ cursor: "pointer", fontSize: 12.5, color: "var(--text-muted)" }}>Vedi tutte le coppie</summary>
        <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Cerca un mostro..." style={{ margin: "10px 0", maxWidth: 320 }} />
        {rows.length === 0 && <Hint>Nessuna coppia trovata.</Hint>}
        {rows.map((r) => (
          <div key={r.alt} style={{ display: "flex", alignItems: "center", gap: 8, padding: "4px 0", flexWrap: "wrap", fontSize: 13 }}>
            <MonsterCrest name={r.alt} size={28} noSplit />
            <span style={{ textTransform: "capitalize" }}>{r.alt}</span>
            <span style={{ color: "var(--text-faint)" }}>→</span>
            <MonsterCrest name={r.canonical} size={28} noSplit />
            <span>{r.canonical}</span>
            {auto.has(r.alt.toLowerCase()) && <span className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)" }}>automatica</span>}
            <button className="btn btn-ghost" style={{ marginLeft: "auto", fontSize: 11, padding: "3px 9px" }} onClick={() => save({ action: "remove", altName: r.alt }, "Coppia tolta: non verrà riaggiunta da sola.")}>✕ Togli</button>
          </div>
        ))}
      </details>
    </div>
  );
}

function Aliases() {
  const [aliases, setAliases] = useState(null);
  const [nickname, setNickname] = useState("");
  const [officialName, setOfficialName] = useState("");
  const [result, setResult] = useState(null);
  useEffect(() => { callApi("/api/admin/aliases").then((r) => setAliases(r.data.aliases || {})); }, []);

  async function send(method, body) {
    const r = await callApi("/api/admin/aliases", method, body);
    setResult(r.ok ? null : { ok: false, text: r.error });
    if (!r.ok) return;
    setAliases(r.data.aliases);
    setNickname(""); setOfficialName("");
    invalidateMonsterCache();
  }

  return (
    <>
      <Hint>Come chiamate un mostro in gilda: scrivendo il nomignolo il sito mostra il mostro giusto.</Hint>
      <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
        <input value={nickname} onChange={(e) => setNickname(e.target.value)} placeholder="Nomignolo" style={{ flex: 1, minWidth: 150 }} />
        <span style={{ color: "var(--text-faint)" }}>→</span>
        <div style={{ flex: 1, minWidth: 190 }}><MonsterPicker value={officialName} onChange={setOfficialName} placeholder="Mostro vero" /></div>
        <button className="btn btn-gold" disabled={!nickname.trim() || !officialName.trim()} onClick={() => send("POST", { nickname, officialName })}>+ Aggiungi</button>
      </div>
      <Result result={result} />
      {!aliases ? <Loading /> : Object.entries(aliases).map(([k, v]) => (
        <div key={k} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "5px 0" }}>
          <span>{k} → {v}</span>
          <button className="btn btn-ghost" style={{ marginLeft: "auto", fontSize: 11, padding: "3px 9px" }} onClick={() => send("DELETE", { nickname: k })}>✕ Togli</button>
        </div>
      ))}
    </>
  );
}

function ManualMonsters() {
  const [manual, setManual] = useState(null);
  const [name, setName] = useState("");
  const [iconUrl, setIconUrl] = useState("");
  const [result, setResult] = useState(null);
  useEffect(() => { callApi("/api/admin/monsters?manualOnly=1").then((r) => setManual(r.data.manual || [])); }, []);

  async function send(method, body) {
    const r = await callApi("/api/admin/monsters", method, body);
    setResult(r.ok ? null : { ok: false, text: r.error });
    if (!r.ok) return;
    setManual(r.data.manual);
    setName(""); setIconUrl("");
    invalidateMonsterCache();
  }

  return (
    <>
      <Hint>Per un mostro appena uscito in game che swarfarm non ha ancora. Quando arriva con la sincronizzazione, toglilo da qui.</Hint>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <input placeholder="Nome mostro" value={name} onChange={(e) => setName(e.target.value)} style={{ flex: 1, minWidth: 150 }} />
        <input placeholder="URL icona (facoltativo)" value={iconUrl} onChange={(e) => setIconUrl(e.target.value)} style={{ flex: 1, minWidth: 150 }} />
        <button className="btn btn-gold" onClick={() => send("POST", { name, iconUrl })} disabled={!name.trim()}>+ Aggiungi</button>
      </div>
      <Result result={result} />
      {!manual ? <Loading /> : manual.map((m) => (
        <div key={m.name} style={{ display: "flex", alignItems: "center", gap: 8, fontSize: 13, padding: "5px 0" }}>
          <span>{m.name}</span>
          <button className="btn btn-ghost" style={{ marginLeft: "auto", fontSize: 11, padding: "3px 9px" }} onClick={() => send("DELETE", { name: m.name })}>✕ Togli</button>
        </div>
      ))}
    </>
  );
}
