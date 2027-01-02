"use client";
// Parte 3 del brief: il miglior runaggio con le rune del proprio account.
// Il JSON di SWEX si riduce nel browser (solo mostri, rune e artefatti) e si salva sul
// sito nel proprio account: si carica una volta e resta finché non lo si
// aggiorna. Con il plugin personale di SWEX si aggiorna da solo a ogni login
// (Flora, 29/12/2026).
import { useEffect, useRef, useState } from "react";
import { GameMonster, GamePanel, SetChip, StatPanel, comIdsOf, monsterOf, C, deckSpeedContext } from "./GameBits";
import GearView from "./GearView";
import { getTwinPairs } from "../MonsterCrest";
import { TeamResult, STATUS_COLOR } from "./BuildChecker";
import { compactAccount, optimizeDeck, ownedUnit } from "../../lib/runeOptimizer";
import { makeTurns } from "../../lib/teamTurns";
import { newUnit, headSpd } from "../../lib/teamModel";
import { profileOf, fxTotals } from "../../lib/artifacts";
import { evaluateTeam, STATUS_LABEL } from "../../lib/presetReq";
import { normalizeMonsterName } from "../../lib/textUtils";

const KEY = "hwh_account_v1";

function loadAccount() {
  try { const raw = localStorage.getItem(KEY); return raw ? JSON.parse(raw) : null; } catch { return null; }
}

// I turni veri del deck (buff, barre, SPD UP degli artefatti addosso), come in "I miei team".
// Se i dati dello Speed Tuner non arrivano si va senza: resta l'ordine.
async function deckTurns({ three, order, idx, acct, idsByName }) {
  const mons = three.map((u) => monsterOf(idx, u.name)), owned = three.map((u) => ownedUnit(acct, idsByName.get(normalizeMonsterName(u.name)) || []));
  if (!order || owned.some((u) => !u)) return null;
  const d = await fetch(`/api/speed-tuner/monsters?ids=${mons.map((m) => m?.com2usId).filter(Boolean).join()}`).then((r) => r.json()).catch(() => null), by = new Map((d?.monsters || []).map((m) => [m.c, m]));
  const units = three.map((u) => newUnit(u.name)), arts = owned.map((u) => (u.arts || []).map((id) => acct.arts?.[id]).filter(Boolean));
  const turns = makeTurns({ units, ord: order, shapes: mons.map((m) => by.get(m?.com2usId) || null), profiles: owned.map((u, i) => profileOf(u.mid, u.mid === mons[i]?.com2usId ? mons[i].arts : null, u, acct)), effs: arts.map((l) => fxTotals([206], l)[0][1]), bases: owned.map((u) => u.spd) });
  return { ...turns, head: units.map((u, i) => headSpd(u, owned[i].spd)) };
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
          ? <>Account{acct.wizard ? <> <b style={{ color: "var(--text)" }}>{acct.wizard}</b></> : ""} · {Object.keys(acct.runes).length} rune{acct.arts ? ` · ${Object.keys(acct.arts).length} artefatti` : ""} · aggiornato il {new Date(meta?.at || acct.at).toLocaleString("it-IT", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}{meta?.source === "swex" ? " da SWEX (automatico)" : ""}</>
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
            Se usi SWEX sul PC, scarica il <b>tuo</b> plugin e mettilo nella cartella <b>plugins</b> di SWEX, poi riavvia SWEX. Da lì, ogni volta che entri nel gioco con SWEX acceso, mostri, rune e artefatti qui si aggiornano da soli.
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginTop: 8 }}>
              <a className="btn btn-gold" href="/api/account-json/plugin" download="HuntersWarsAccount.js" style={{ textDecoration: "none" }}>⬇ Scarica il mio plugin SWEX</a>
            </div>
            <div style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 6 }}>Il plugin manda solo mostri, rune, artefatti e team salvati, nient'altro del profilo. Se l'hai scaricato prima del 2/1/2027 riscaricalo: quello vecchio non manda artefatti e squadre farming. Il file è solo tuo: non passarlo ad altri.</div>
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
  const [res, setRes] = useState(null);
  const [showPanel, setShowPanel] = useState(false);
  // si calcola da solo appena c'è l'account (niente tasto da premere)
  useEffect(() => { if (acct && deck.req && idx) run(); }, [acct, idx, deck.id]);

  async function run() {
    if (!acct || !deck.req) return;
    setBusy(true); setRes(null); setErr("");
    const pairs = await getTwinPairs();
    await new Promise((r) => setTimeout(r, 30));
    try {
      const idsByName = new Map();
      for (const u of deck.units.slice(0, 3)) {
        idsByName.set(normalizeMonsterName(u.name), comIdsOf(idx, pairs, u.name));
      }
      const three = deck.units.slice(0, 3);
      const { order, leadSpd } = deckSpeedContext(deck, idx, normalizeMonsterName);
      const turns = await deckTurns({ three, order, idx, acct, idsByName });
      const out = optimizeDeck({ turns, deckUnits: three, req: deck.req, acct, idsByName, normalize: normalizeMonsterName, turnOrder: order, leadSpd });
      if (out.status === "ok") {
        const team = evaluateTeam(deck.req, out.units.map((u) => ({ sets: u.sets, stats: u.stats || {} })), out.units.map((u) => u.name));
        setRes({ ...out, team });
      } else setRes(out);
    } catch (x) {
      setErr("Errore nel calcolo: " + (x?.message || x));
    }
    setBusy(false);
  }

  if (!deck.req) return <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Questo deck non ha ancora i requisiti: serve che un Admin o un Deck Builder li inserisca.</p>;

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
              <GamePanel key={i} gold={!!deck.units[i].lead}>
                <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 8, flexWrap: "wrap" }}>
                  <GameMonster name={u.name} lead={deck.units[i].lead} idx={idx} size={42} />
                  <div style={{ flex: 1, minWidth: 140 }}>
                    <div className="f-display" style={{ fontSize: 15 }}>{u.name}</div>
                    <div style={{ fontSize: 11.5, fontWeight: 800, color: STATUS_COLOR[ev?.status] }}>{ev?.score} · {STATUS_LABEL[ev?.status]}{u.version === "acc" ? " · set accettabile" : ""}</div>
                  </div>
                  <SetChip sets={u.sets} size={18} />
                </div>
                <GearView key={u.runes.map((r) => r.id).join()} u={u} idx={idx} size={160} gap={12} stats={<StatPanel reqUnit={ru} base={u.base} values={u.stats} totals={["spd"]} />} />
              </GamePanel>
            );
          })}
        </>
      )}
    </div>
  );
}
