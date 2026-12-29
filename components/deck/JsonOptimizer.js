"use client";
// Parte 3 del brief: il miglior runaggio con le rune del proprio account.
// Il JSON di SWEX si riduce nel browser (solo mostri e rune) e si salva sul
// sito nel proprio account: si carica una volta e resta finché non lo si
// aggiorna. Con il plugin personale di SWEX si aggiorna da solo a ogni login
// (Flora, 29/12/2026).
import { useEffect, useRef, useState } from "react";
import { GameMonster, GamePanel, RuneHex, SetChip, StatPanel, SetIcon, monsterOf, C } from "./GameBits";
import { TeamResult, UnitBars, STATUS_COLOR } from "./BuildChecker";
import { compactAccount, optimizeDeck, statLine } from "../../lib/runeOptimizer";
import { evaluateTeam, STAT_CODE_LABEL, STATUS_LABEL } from "../../lib/presetReq";
import { normalizeMonsterName } from "../../lib/textUtils";

const KEY = "hwh_account_v1";
let twinsCache = null;
function getTwins() {
  if (!twinsCache) twinsCache = fetch("/api/admin/monsters/twins").then((r) => r.json()).then((d) => d.pairs || []).catch(() => []);
  return twinsCache;
}

export function loadAccount() {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

function RuneCard({ r, idx }) {
  const main = statLine(r.pri), pre = statLine(r.pre);
  const owner = r.onMid != null ? idx?.byComId?.get(r.onMid)?.name : null;
  const f = (s) => `${s.label} +${s.value}${s.pct ? "%" : ""}`;
  return (
    <div style={{ background: "rgba(0,0,0,.25)", border: "1px solid rgba(211,169,79,.35)", borderRadius: 8, padding: "6px 8px", fontSize: 11.5, minWidth: 0 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 5, marginBottom: 3 }}>
        <SetIcon name={r.set} size={16} />
        <b style={{ fontSize: 12 }}>{r.set} ({r.slot})</b>
        <span style={{ color: "var(--text-faint)" }}>+{r.up}</span>
        {r.usedElsewhere && <span title="Questa runa è usata anche in altri team salvati o in difesa: se la potenzi o la cambi, cambia anche lì." style={{ marginLeft: "auto", fontSize: 10, color: C.yellow, border: `1px solid ${C.yellow}`, borderRadius: 4, padding: "0 4px" }}>usata altrove</span>}
      </div>
      {main && <div style={{ fontWeight: 800, color: C.gold }}>{f(main)}</div>}
      {pre && <div style={{ color: "#cdb6ff" }}>{f(pre)}</div>}
      {(r.sec || []).map((e, i) => { const s = statLine(e); return s && <div key={i} style={{ color: "var(--text-muted)" }}>{f(s)}{s.grind ? <span style={{ color: C.yellow }}> (macina {s.grind})</span> : null}{s.gem ? <span style={{ color: "#cdb6ff" }}> (gemma)</span> : null}</div>; })}
      <div style={{ color: "var(--text-faint)", marginTop: 3, fontSize: 10.5 }}>{r.already ? "Già su questo mostro" : owner ? `Ora su: ${owner}` : "Nell'inventario"}</div>
    </div>
  );
}

// Caricamento dell'account (file o plugin SWEX). Usato sia nella pagina ATK
// Deck ("Le mie rune") sia dentro il deck quando l'account manca.
export function useAccount({ metaOnly = false } = {}) {
  const [acct, setAcct] = useState(null);
  const [meta, setMeta] = useState(null);
  const [loaded, setLoaded] = useState(false);
  useEffect(() => {
    const local = loadAccount();
    if (local) setAcct(local);
    if (metaOnly) {
      fetch("/api/account-json?meta=1").then((r) => (r.ok ? r.json() : null)).then((d) => { if (d?.meta) setMeta(d.meta); }).catch(() => {}).finally(() => setLoaded(true));
      return;
    }
    fetch("/api/account-json").then((r) => (r.ok ? r.json() : null)).then((d) => {
      if (d?.account) {
        setAcct(d.account); setMeta(d.meta);
        try { localStorage.setItem(KEY, JSON.stringify(d.account)); } catch {}
      }
    }).catch(() => {}).finally(() => setLoaded(true));
  }, []);
  return { acct, setAcct, meta, setMeta, loaded };
}

export function AccountPanel({ acct, meta, onSaved }) {
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  const [showAuto, setShowAuto] = useState(false);
  const fileRef = useRef(null);
  async function onFile(e) {
    const f = e.target.files?.[0];
    if (!f) return;
    setErr(""); setBusy(true);
    try {
      const text = await f.text();
      const c = compactAccount(JSON.parse(text));
      try { localStorage.setItem(KEY, JSON.stringify(c)); } catch { /* troppo grande: resta solo per questa visita */ }
      const res = await fetch("/api/account-json", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ account: c }) });
      const d = await res.json().catch(() => ({}));
      if (!res.ok) setErr(`Letto, ma non salvato sul sito: ${d.error || res.status}`);
      onSaved(c, res.ok ? d.meta : null);
    } catch (x) {
      setErr(x?.message?.includes("JSON") ? "Il file non è un JSON valido." : x.message || "File non leggibile.");
    }
    setBusy(false);
    if (fileRef.current) fileRef.current.value = "";
  }
  return (
    <div>
      <div style={{ fontSize: 12.5, color: "var(--text-muted)", lineHeight: 1.5 }}>
        {acct
          ? <>Account{acct.wizard ? <> <b style={{ color: "var(--text)" }}>{acct.wizard}</b></> : ""} · {Object.keys(acct.runes).length} rune · aggiornato il {new Date(meta?.at || acct.at).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{meta?.source === "swex" ? " da SWEX (automatico)" : ""}</>
          : <>Carica <b>una volta</b> il file <b>.json</b> che crea SWEX (quello col tuo nome, tipo Nome-123456.json). Resta salvato nel tuo profilo e lo aggiorni quando vuoi.</>}
      </div>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
        <button className="btn btn-primary" onClick={() => fileRef.current?.click()} disabled={busy}>{busy ? "Carico…" : acct ? "Aggiorna con un JSON nuovo" : "Carica il mio JSON"}</button>
        <input ref={fileRef} type="file" accept=".json,application/json" onChange={onFile} style={{ display: "none" }} />
      </div>
      {err && <div style={{ color: C.red, fontSize: 12.5, marginTop: 8 }}>{err}</div>}
      <div style={{ marginTop: 10, borderTop: "1px solid rgba(211,169,79,.2)", paddingTop: 8 }}>
        <button onClick={() => setShowAuto((v) => !v)} style={{ background: "none", border: "none", color: C.gold, fontSize: 12.5, fontWeight: 700, padding: 0, cursor: "pointer" }}>{showAuto ? "▾" : "▸"} Aggiornamento automatico con SWEX</button>
        {showAuto && (
          <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 6, lineHeight: 1.5 }}>
            Se usi SWEX sul PC, scarica il <b>tuo</b> plugin e mettilo nella cartella <b>plugins</b> di SWEX, poi riavvia SWEX. Da lì, ogni volta che entri nel gioco con SWEX acceso, mostri e rune qui si aggiornano da soli.
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <a className="btn btn-gold" href="/api/account-json/plugin" download="HuntersWarsAccount.js" style={{ textDecoration: "none" }}>⬇ Scarica il mio plugin SWEX</a>
              <button className="btn btn-ghost" onClick={async () => { if (!confirm("Creare una chiave nuova? Il plugin già installato smette di funzionare finché non scarichi e metti quello nuovo.")) return; await fetch("/api/account-json/key", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ renew: true }) }); alert("Chiave cambiata: riscarica il plugin."); }}>Cambia chiave</button>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 6 }}>Il plugin manda solo mostri e rune, nient'altro del profilo. Dentro c'è una chiave personale: non passarlo ad altri.</div>
          </div>
        )}
      </div>
    </div>
  );
}

export default function JsonOptimizer({ deck, idx }) {
  const { acct, setAcct, meta, setMeta, loaded } = useAccount();
  const [err, setErr] = useState("");
  const [busy, setBusy] = useState(false);
  // Le rune delle difese non contano: i team d'attacco salvati usano qualsiasi
  // runa, basta che non stia su due mostri dello stesso team (Flora, 29/12/2026).
  const exclude = false;
  const [res, setRes] = useState(null);
  const [open, setOpen] = useState({});
  const [showPanel, setShowPanel] = useState(false);
  // si calcola da solo appena c'è l'account (niente tasto da premere)
  useEffect(() => { if (acct && deck.req && idx) run(); /* eslint-disable-next-line */ }, [acct, exclude, idx, deck.id]);

  async function run() {
    if (!acct || !deck.req) return;
    setBusy(true); setRes(null); setErr("");
    const pairs = await getTwins();
    await new Promise((r) => setTimeout(r, 30));
    try {
      const idsByName = new Map();
      for (const u of deck.units.slice(0, 3)) {
        const n = normalizeMonsterName(u.name);
        const ids = new Set();
        const m = monsterOf(idx, u.name);
        if (m?.com2usId != null) ids.add(m.com2usId);
        const pair = pairs.find((p) => normalizeMonsterName(p.canonical) === n || p.alts.some((a) => normalizeMonsterName(a) === n));
        if (pair) for (const nm of [pair.canonical, ...pair.alts]) { const mm = monsterOf(idx, nm); if (mm?.com2usId != null) ids.add(mm.com2usId); }
        idsByName.set(n, [...ids]);
      }
      // ordine dei turni del deck e leader skill di SPD (Siege: area Guild/General)
      const three = deck.units.slice(0, 3);
      const order = (deck.turnOrder || []).map((n) => three.findIndex((u) => normalizeMonsterName(u.name) === normalizeMonsterName(n))).filter((i) => i >= 0);
      const leader = three.find((u) => u.lead) || three[0];
      const ls = monsterOf(idx, leader?.name)?.leaderSkill;
      const leadSpd = three.map((u) => {
        if (!ls || ls.attribute !== "Attack Speed" || !["Guild", "General"].includes(ls.area)) return 0;
        if (ls.element && String(ls.element).toLowerCase() !== String(monsterOf(idx, u.name)?.element || "").toLowerCase()) return 0;
        return Number(ls.amount) || 0;
      });
      const out = optimizeDeck({ deckUnits: three, req: deck.req, acct, idsByName, normalize: normalizeMonsterName, excludeSiegeDef: exclude, turnOrder: order.length === 3 ? order : null, leadSpd });
      if (out.status === "ok") {
        const team = evaluateTeam(deck.req, out.units.map((u) => ({ sets: u.sets, stats: u.stats || {} })), out.units.map((u) => u.name));
        setRes({ ...out, team });
      } else setRes(out);
    } catch (x) {
      setErr("Errore nel calcolo: " + (x?.message || x));
    }
    setBusy(false);
  }

  if (!deck.req) return <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Questo deck non ha ancora i requisiti: serve che un admin o un deck manager li inserisca.</p>;

  const verdict = res?.team ? (res.team.status === "opt" ? "Ottimale: le tue rune bastano per il runaggio migliore." : res.team.status === "acc" ? "Accettabile: il deck si può usare. Sotto cosa manca per l'ottimale." : "Non realizzabile con le rune attuali: questa è la combinazione più vicina.") : null;

  if (loaded && !acct) {
    return (
      <GamePanel>
        <div style={{ fontWeight: 800, color: C.gold, marginBottom: 6 }}>Il runaggio fatto con le TUE rune</div>
        <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginBottom: 10 }}>Il sito sceglie fra tutte le tue rune le 6 migliori per ogni mostro di questo deck e ti dice se arrivi all'ottimale. Serve solo caricare il tuo account una volta.</div>
        <AccountPanel acct={null} meta={null} onSaved={(c, m) => { setAcct(c); setMeta(m); }} />
      </GamePanel>
    );
  }

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
      {acct && (
        <div style={{ display: "flex", gap: 10, alignItems: "center", flexWrap: "wrap", fontSize: 12 }}>
          <span style={{ color: "var(--text-faint)" }}>Le tue rune{acct.wizard ? ` (${acct.wizard})` : ""} · aggiornate il {new Date(meta?.at || acct.at).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}</span>
          <button onClick={() => setShowPanel((v) => !v)} style={{ background: "none", border: "none", color: "var(--violet)", fontSize: 12, padding: 0, cursor: "pointer" }}>aggiorna</button>
        </div>
      )}
      {showPanel && <GamePanel><AccountPanel acct={acct} meta={meta} onSaved={(c, m) => { setAcct(c); setMeta(m); setShowPanel(false); }} /></GamePanel>}
      {busy && <div style={{ fontSize: 13, color: "var(--text-muted)", textAlign: "center" }}>Cerco la combinazione migliore fra le tue rune…</div>}
      {err && <div style={{ color: C.red, fontSize: 12.5 }}>{err}</div>}

      {res?.status === "missing" && (
        <GamePanel><div style={{ color: C.red, fontWeight: 800 }}>Non hai: {res.missing.join(", ")}</div><div style={{ fontSize: 12, color: "var(--text-muted)", marginTop: 4 }}>Il deck si calcola solo se hai tutti e 3 i mostri.</div></GamePanel>
      )}

      {res?.status === "ok" && (
        <>
          <TeamResult deck={deck} team={res.team} idx={idx} title={verdict} />
          {res.orderInfo && (
            <GamePanel>
              <div style={{ fontSize: 12, color: "var(--text-faint)", marginBottom: 6 }}>Ordine dei turni (SPD in battaglia, con torre e leader)</div>
              <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                {res.orderInfo.order.map((k, j) => (
                  <span key={k} style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
                    {j > 0 && <span style={{ color: "var(--text-faint)" }}>›</span>}
                    <GameMonster name={res.units[k].name} lead={deck.units[k].lead} idx={idx} size={30} />
                    <b style={{ color: C.red }}>{res.orderInfo.combat[k]}</b>
                  </span>
                ))}
                <span style={{ marginLeft: "auto", fontSize: 12, fontWeight: 700, color: res.orderInfo.ok ? C.green : C.red }}>
                  {res.orderInfo.ok ? "✓ turni accordati" : "✗ con le tue rune l'ordine dei turni non torna"}
                </span>
              </div>
            </GamePanel>
          )}
          {res.units.map((u, i) => {
            const ru = deck.req.units?.[i];
            const ev = res.team.units[i];
            return (
              <GamePanel key={i}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                  <GameMonster name={u.name} lead={deck.units[i].lead} idx={idx} size={42} />
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div className="f-display" style={{ fontSize: 15 }}>{u.name}</div>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: STATUS_COLOR[ev?.status] }}>{ev?.score} · {STATUS_LABEL[ev?.status]}{u.version === "acc" ? " · set accettabile" : ""}</div>
                  </div>
                  <SetChip sets={u.sets} size={18} />
                </div>
                <div style={{ display: "flex", gap: 12, alignItems: "center", flexWrap: "wrap", justifyContent: "space-between" }}>
                  <StatPanel reqUnit={ru} base={u.base} values={u.stats} />
                  <RuneHex size={160} runes={u.runes.map((r) => ({ slot: r.slot, set: r.set, main: [2, 4, 6].includes(r.slot) ? STAT_CODE_LABEL[r.pri?.[0]] : null }))} />
                  <div style={{ flex: "1 1 220px", minWidth: 0 }}><UnitBars reqUnit={ru} ev={ev} /></div>
                </div>
                <button onClick={() => setOpen((o) => ({ ...o, [i]: !o[i] }))} style={{ background: "none", border: "none", color: "var(--violet)", fontSize: 12, padding: "8px 0 0", cursor: "pointer" }}>{open[i] ? "▾ Nascondi le rune" : "▸ Vedi le 6 rune (stat, macine, dove sono ora)"}</button>
                {open[i] && (
                  <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))", gap: 6, marginTop: 6 }}>
                    {u.runes.map((r) => <RuneCard key={r.id} r={r} idx={idx} />)}
                  </div>
                )}
              </GamePanel>
            );
          })}
        </>
      )}
    </div>
  );
}
