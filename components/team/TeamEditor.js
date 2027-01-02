"use client";
// Il costruttore: cosa vuoi da ogni mostro, quali rune non toccare, ottimizza con le
// tue rune, salva, condividi, proponi (Flora, 1/1/2027).
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import ConfirmModal from "../ConfirmModal";
import { getTwinPairs } from "../MonsterCrest";
import { AccountPanel, useAccount } from "../deck/JsonOptimizer";
import { deckSpeedContext, comIdsOf, monsterOf, C } from "../deck/GameBits";
import { normalizeMonsterName } from "../../lib/textUtils";
import { optimizeTeam, readSaved, ownedUnit, turnsOf } from "../../lib/teamOptimizer";
import { profileOf, autoFx, mainAuto, ART_MAIN_NAME } from "../../lib/artifacts";
import { farmGear } from "../../lib/runeOptimizer";
import { orderOf, setTurn } from "../../lib/teamModel";
import { SetIcon } from "../deck/GameBits";
import { STAT_CODE_LABEL, SET_NAMES } from "../../lib/presetReq";
import { callApi } from "../admin/shared";
import { useNarrow } from "../NumStep";
import UnitWish from "./UnitWish";
import TeamResultView from "./TeamResultView";
import TeamCompare from "./TeamCompare";
import StartFrom from "./StartFrom";
import { Panel, StatusBadge, UnitStrip, teamTitle, chatText, copyText, teamLink } from "./TeamBits";

const tabStyle = (on) => ({ flex: 1, padding: "10px 8px", fontSize: 13.5, fontWeight: 800, borderRadius: 9, border: `1px solid ${on ? C.gold : "var(--border)"}`, background: on ? "rgba(211,169,79,.14)" : "transparent", color: on ? C.gold : "var(--text-muted)" });
const artOf = (arts) => Object.fromEntries(arts.map((a, k) => [k ? "right" : "left", a && { main: ART_MAIN_NAME[a.m], fx: a.s.map((e) => e[0]) }]));
const mainsOf = (runes) => Object.fromEntries(runes.filter((r) => r.slot % 2 === 0).map((r) => [r.slot, STAT_CODE_LABEL[r.pri?.[0]] || null]));
// Cambiare cosa si vuole rende vecchio il risultato; le note no.
const wishKey = (t) => JSON.stringify([t.units.map((u) => [u.name, u.lead, u.setsOpt, u.flex, u.main, u.mins, u.stop, u.then, u.buffs, u.art]), t.turns, t.teamSets, t.grind]);

export default function TeamEditor({ initial, user, idx }) {
  const router = useRouter();
  const [team, setTeam] = useState(initial);
  const [saved, setSaved] = useState(JSON.stringify(initial));
  const [others, setOthers] = useState([]);
  const [pairs, setPairs] = useState(null);
  const [tab, setTab] = useState(initial.result ? "runes" : "wish");
  const [busy, setBusy] = useState(null);   // { pct } mentre cerca
  const [found, setFound] = useState(null); // ultimo calcolo: { status, units, key }; draft = risultato non ancora salvato
  const [look, setLook] = useState("new"); // nel confronto: quale dei due si guarda
  const [msg, setMsg] = useState(null);     // { ok, text }
  const [share, setShare] = useState(false);
  const [update, setUpdate] = useState(false); // riquadro per ricaricare il JSON
  const [from, setFrom] = useState(false);  // finestra "parti da uno già pronto"
  const [ask, setAsk] = useState(null);     // conferma: { text, label, go }
  const { acct, setAcct, meta, setMeta, loaded } = useAccount();
  const top = useRef(null);
  const phone = useNarrow(940);             // telefono (anche in orizzontale) e tablet: un mostro per volta, si sceglie dalla striscia
  const [sel, setSel] = useState(0);
  const dirty = JSON.stringify(team) !== saved;
  const isNew = !team.id;

  useEffect(() => { callApi("/api/my-teams").then((r) => setOthers((r.data?.teams || []))); getTwinPairs().then(setPairs); }, []);
  useEffect(() => {
    if (!dirty) return;
    const warn = (e) => { e.preventDefault(); e.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  const patch = (p) => setTeam((t) => ({ ...t, ...p }));
  // cambiato il mostro, le rune trovate prima non valgono più
  const setUnit = (i, u) => setTeam((t) => ({ ...t, units: t.units.map((x, j) => (j === i ? u : x)), result: u.name === t.units[i].name ? t.result : null }));
  // Scelto un mostro, sul telefono si passa da solo al prossimo posto vuoto.
  const pickUnit = (i, u) => {
    setUnit(i, u);
    if (!team.units[i].name && u.name) { const next = team.units.findIndex((x, j) => j !== i && !x.name); setSel(next < 0 ? 0 : next); }
  };
  const setLead = (i) => setTeam((t) => ({ ...t, units: t.units.map((x, j) => ({ ...x, lead: j === i })) }));
  const onTurn = (i, n) => setTeam((t) => ({ ...t, turns: setTurn(t.turns, i, n) }));

  const full = team.units.every((u) => u.name);
  const speed = useMemo(() => (idx && full ? deckSpeedContext({ units: team.units, turnOrder: [] }, idx, normalizeMonsterName).leadSpd : [0, 0, 0]), [team.units, idx, full]);
  const owned = useMemo(() => (acct && idx && pairs ? team.units.map((u) => (u.name ? ownedUnit(acct, comIdsOf(idx, pairs, u.name)) : null)) : null), [acct, idx, pairs, team.units]);

  // Carta di ogni mostro (tipo, skill, buff che dà): da qui gli artefatti scelti a logica.
  const profiles = useMemo(() => team.units.map((w, i) => { const m = idx && w.name ? monsterOf(idx, w.name) : null, u = owned?.[i]; return m ? profileOf(u?.mid ?? m.com2usId, !u || u.mid === m.com2usId ? m.arts : null, u, acct) : null; }), [owned, acct, idx, team.units]);

  // Effetti sui turni dei 3 mostri (speed buff, barre, passive): gli stessi dati dello Speed Tuner.
  const [tuner, setTuner] = useState({}); // id di gioco -> dati
  const comIds = team.units.map((w) => (idx && w.name ? monsterOf(idx, w.name)?.com2usId : null));
  const askIds = comIds.filter((id) => id && !(id in tuner)).join();
  useEffect(() => {
    if (!askIds) return;
    fetch(`/api/speed-tuner/monsters?ids=${askIds}`).then((r) => r.json()).then((d) => setTuner((t) => ({ ...t, ...Object.fromEntries(askIds.split(",").map((id) => [id, null])), ...Object.fromEntries((d.monsters || []).map((m) => [m.c, m])) }))).catch(() => {});
  }, [askIds]);
  const shapes = comIds.map((id) => tuner[id] || null);

  // Rune e artefatti da non toccare: le difese che ho in gioco e gli altri miei team già runati.
  // In difesa si parte con le altre difese escluse, in attacco con niente (le rune dei
  // team d'attacco salvati in gioco si possono ripetere).
  const sources = useMemo(() => {
    const list = [];
    if (acct) {
      const mine = new Set((owned || []).filter(Boolean).map((u) => u.id));
      const not = (o) => Object.entries(o || {}).filter(([, uid]) => !mine.has(uid)).map(([id]) => Number(id)), ids = not(acct.siegeDef);
      if (ids.length) list.push({ k: "game", label: "Difese che ho in gioco", ids, arts: not(acct.siegeArt), on: team.kind === "def" });
      // Le squadre farming si bloccano tutte intere; senza i team nel JSON il tasto chiede di aggiornarlo.
      const farm = farmGear(acct);
      if (!farm || farm.ids.length) list.push({ k: "farm", label: "Squadre farming", ids: farm?.ids || [], arts: farm?.arts || [], on: false, old: !farm });
    }
    for (const t of others) if (t.id !== team.id && t.result) list.push({ k: `t_${t.id}`, label: teamTitle(t), def: t.kind === "def", ids: t.result.runes.flat(), arts: (t.result.arts || []).flat().filter(Boolean), on: team.kind === "def" && t.kind === "def" });
    return list.map((s) => ({ ...s, on: !s.old && (team.ex?.[s.k] ?? s.on) }));
  }, [acct, others, owned, team.kind, team.ex, team.id]);

  // Risultato da mostrare: quello appena calcolato, o quello salvato riletto sull'account.
  const wish = wishKey(team);
  const fresh = found?.status === "ok" && found.wish === wish ? found : null;
  const view = useMemo(() => {
    if (fresh) return fresh.units;
    if (!team.result || !acct || !owned) return null;
    return readSaved({ units: team.units, owned, acct, runeIds: team.result.runes, artIds: team.result.arts, relics: team.result.units.map((u) => u.relic), leadSpd: speed, grind: team.grind, order: orderOf(team), profiles });
  }, [fresh, team, acct, owned, speed, profiles]);
  const order = orderOf(team);
  // Ricalcolato un team che aveva già un risultato: il vecchio resta salvato finché non si sceglie.
  const before = useMemo(() => {
    if (!fresh?.draft) return null;
    const old = JSON.parse(saved), ord = orderOf(old), same = old.units.every((u, i) => u.name === team.units[i].name);
    const units = same && readSaved({ units: old.units, owned, acct, runeIds: old.result.runes, artIds: old.result.arts, relics: old.result.units.map((u) => u.relic), leadSpd: speed, grind: old.grind, order: ord, profiles });
    // rune vendute o mostri cambiati: restano le statistiche salvate allora
    return { team: old, full: !!units, units: units || old.units.map((u, i) => ({ name: u.name, stats: old.result.units[i].stats })), turns: units ? turnsOf({ units: old.units, owned, view: units, order: ord, shapes, profiles }) : null };
  }, [fresh, saved]);

  async function save(t = team) {
    const r = await callApi(t.id ? `/api/my-teams/${t.id}` : "/api/my-teams", t.id ? "PUT" : "POST", { team: t });
    if (!r.ok) { setMsg({ ok: false, text: r.error || r.data?.error || "Non salvato, riprova." }); return null; }
    const next = r.data.team;
    setTeam(next); setSaved(JSON.stringify(next));
    if (!t.id) window.history.replaceState(null, "", `/miei-team/${next.id}`);
    return next;
  }
  async function onSave() { setMsg(null); if (await save()) setMsg({ ok: true, text: "Salvato ✓" }); }

  async function optimize() {
    setMsg(null); setFound(null); setBusy({ pct: 0 });
    top.current?.scrollIntoView({ behavior: "smooth", block: "start" });
    setTab("runes");
    let shown = 0;
    const pause = async (part) => { const pct = Math.round(part * 100); if (pct > shown) { shown = pct; setBusy({ pct }); } await new Promise((r) => setTimeout(r)); };
    await new Promise((r) => setTimeout(r, 40));
    try {
      const off = sources.filter((s) => s.on), banned = new Set(off.flatMap((s) => s.ids)), bannedArts = new Set(off.flatMap((s) => s.arts));
      const out = await optimizeTeam({ units: team.units, owned, acct, order, leadSpd: speed, banned, profiles, shapes, grind: team.grind, prev: team.result?.runes || null, bannedArts, teamSets: team.teamSets, pause });
      if (out.status !== "ok") setFound({ ...out, wish });
      else {
        const result = { at: Date.now(), grind: team.grind, runes: out.units.map((u) => u.runes.map((r) => r.id)), arts: acct.arts ? out.units.map((u) => u.arts.map((a) => a?.id ?? null)) : null, units: out.units.map((u, i) => ({ sets: u.sets, main: mainsOf(u.runes), stats: u.stats, combat: u.combat, relic: u.relic, art: u.arts ? { ...artOf(u.arts), want: mainAuto(autoFx(team.units[i], i, profiles)) } : null })) };
        const old = team.id ? JSON.parse(saved).result : null, key = (r) => JSON.stringify([r.grind, r.runes, r.arts, r.units.map((u) => [u.relic?.main, u.relic?.v])]), equal = old && key(old) === key(result);
        setLook("new");
        setFound({ ...out, wish, draft: old && !equal ? result : null });
        if (!old || equal) await save({ ...team, result });
        if (equal) setMsg({ ok: true, text: "Niente di meglio: le rune che avevi sono già le migliori ✓" });
      }
    } catch (e) { setMsg({ ok: false, text: `Errore nel calcolo: ${e?.message || e}` }); }
    setBusy(null);
  }

  async function onKeep() { const { draft } = found; if (await save({ ...team, result: draft })) { setFound((f) => ({ ...f, draft: null })); setMsg({ ok: true, text: "Salvato il nuovo ✓" }); } }
  function onDrop() { setTeam(JSON.parse(saved)); setFound(null); setMsg({ ok: true, text: "Resta il vecchio ✓" }); }

  async function act(action, okText) {
    setMsg(null);
    const t = dirty || isNew ? await save() : team;
    if (!t) return null;
    const r = await callApi(`/api/my-teams/${t.id}/action`, "POST", { action });
    if (!r.ok) { setMsg({ ok: false, text: r.error || r.data?.error || "Non riuscito, riprova." }); return null; }
    setTeam(r.data.team); setSaved(JSON.stringify(r.data.team));
    if (okText) setMsg({ ok: true, text: okText });
    return r.data.team;
  }
  async function onShare() { const t = team.shared && !dirty ? team : await act("share"); if (t) setShare(true); }
  const direct = user.role === "admin" || (team.kind === "atk" && user.isDeckBuilder);
  const where = team.kind === "def" ? "le difese consigliate" : "i deck pubblici";
  const st = team.proposal?.status;
  const onPropose = () => setAsk({
    label: direct ? "Pubblica" : "Proponi",
    text: direct ? `Finisce subito tra ${where}, col tuo nome. Si vedono mostri, set e statistiche, non le singole rune.` : `Lo mandi in revisione: se un Admin lo approva finisce tra ${where}, col tuo nome. Si vedono mostri, set e statistiche, non le singole rune.`,
    go: () => act("propose", direct ? `Pubblicato tra ${where} ✓` : "Mandato in revisione ✓"),
  });
  async function onDelete() {
    if (team.id) { const r = await callApi(`/api/my-teams/${team.id}`, "DELETE"); if (!r.ok) return setMsg({ ok: false, text: r.error || "Non eliminato." }); }
    setSaved(JSON.stringify(team));
    router.push("/miei-team");
  }

  const acctDate = acct ? new Date(meta?.at || acct.at).toLocaleDateString("it-IT", { day: "numeric", month: "long" }) : "";
  const updateBox = update && <Panel title="Aggiorna le tue rune"><AccountPanel acct={acct} meta={meta} onSaved={(c, m) => { setAcct(c); if (m) setMeta(m); setFound(null); setUpdate(false); setMsg({ ok: true, text: "Rune aggiornate ✓" }); }} /></Panel>;
  const foot = phone ? { padding: "8px 11px", fontSize: 12.5 } : undefined;
  const missing = owned ? team.units.filter((u, i) => u.name && !owned[i]).map((u) => u.name) : [];
  // JSON caricato prima che il sito leggesse gli artefatti, o mostro uscito dopo l'ultima sincronizzazione.
  const noArts = !!acct && !acct.arts, noStyle = acct?.arts && owned ? team.units.filter((u, i) => owned[i] && !profiles[i]?.style).map((u) => u.name) : [];
  const ready = full && acct && owned && !missing.length && !askIds;
  const actions = (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      <button className="btn btn-gold" onClick={optimize} disabled={!ready || !!busy} style={{ flex: "1 1 170px", fontSize: 14, padding: phone ? "11px 8px" : "12px 14px" }}>{busy ? `Cerco… ${busy.pct}%` : view ? "⚡ Ricalcola" : phone ? "⚡ Ottimizza" : "⚡ Ottimizza con le mie rune"}</button>
      {!before && <button className="btn btn-primary" onClick={onSave} disabled={!!busy || (!dirty && !isNew) || !team.units.some((u) => u.name)} style={{ flex: "1 1 110px" }}>{dirty || isNew ? "Salva" : "Salvato ✓"}</button>}
    </div>
  );

  return (
    <div ref={top} style={{ display: "flex", flexDirection: "column", gap: phone ? 8 : 12, scrollMarginTop: 10 }}>
      <div style={{ display: "flex", gap: 6 }}>
        <a href="/miei-team" aria-label="Torna a I miei team" title="I miei team" style={{ display: "flex", alignItems: "center", padding: "0 12px", borderRadius: 9, border: "1px solid var(--border)", color: "var(--violet)", textDecoration: "none", fontWeight: 800, fontSize: 13, whiteSpace: "nowrap" }}>{phone ? "←" : "← I miei team"}</a>
        {[["atk", "⚔ Attacco"], ["def", "🛡 Difesa"]].map(([k, l]) => <button key={k} style={{ ...tabStyle(team.kind === k), padding: phone ? "6px" : "8px", fontSize: phone ? 12.5 : 13.5 }} onClick={() => patch({ kind: k })} aria-pressed={team.kind === k}>{l}</button>)}
      </div>
      {st && (
        <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap", fontSize: 12.5, color: "var(--text-muted)" }}>
          <StatusBadge team={team} />
          {st === "pending" && <>Aspetta l'ok di un Admin. <button onClick={() => act("withdraw")} style={{ background: "none", border: "none", color: "var(--violet)", fontSize: 12.5, padding: 0 }}>Ritira</button></>}
          {st === "approved" && <>È tra {where}. Se lo cambi, riproponilo per aggiornarlo.</>}
          {st === "rejected" && <span>{team.proposal.reason ? <>Motivo: <b style={{ color: "var(--text)" }}>{team.proposal.reason}</b></> : "Resta privato, puoi cambiarlo e riproporlo."}</span>}
        </div>
      )}
      <div style={{ display: "flex", gap: 6 }}>
        <button style={tabStyle(tab === "wish")} onClick={() => setTab("wish")}>1 · Cosa voglio</button>
        <button style={tabStyle(tab === "runes")} onClick={() => setTab("runes")}>2 · Le mie rune</button>
      </div>
      {msg && <div style={{ fontSize: 13, color: msg.ok ? C.green : C.red }}>{msg.text}</div>}

      {tab === "wish" ? (
        <>
          {isNew && !team.units.some((u) => u.name) && (
            <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", fontSize: 13, color: "var(--text-muted)" }}>
              Scegli i 3 mostri, oppure <button className="btn btn-ghost" style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setFrom(true)}>parti da {team.kind === "def" ? "una difesa consigliata" : "un deck pubblico"}</button>
            </div>
          )}
          {phone && <UnitStrip units={team.units} sel={sel} onSel={setSel} idx={idx} turns={team.turns} onTurn={onTurn} />}
          <div style={{ fontSize: phone ? 11.5 : 12.5, color: "var(--text-muted)", lineHeight: 1.4 }}>
            Scrivi il <b style={{ color: C.green }}>numero verde</b> minimo: la porta più in alto che può. <b>Vuota</b> = ignorata{team.turns ? " (SPD vuota = gioca attaccato a quello prima)" : ""}. <b style={{ color: C.gold }}>CAP</b> = oltre non serve. <b style={{ color: "var(--violet)" }}>↑</b> = dopo quelle col numero, alza anche questa. <b style={{ color: "var(--violet)" }}>1 2 3</b> = turni, ritocca per spegnerli.
          </div>
          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 300px), 1fr))", gap: 12 }}>
            {team.units.map((u, i) => (phone && i !== sel ? null : <UnitWish key={i} u={u} i={i} team={team} idx={idx} phone={phone} profiles={profiles} order={order} onChange={(x) => pickUnit(i, x)} onLead={() => setLead(i)} onTurn={onTurn} />))}
          </div>
          <Panel style={{ padding: 10 }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 6 }}><b style={{ color: C.gold }}>Set su chiunque</b> (basta che uno ce l'abbia)</div>
            <TeamSets value={team.teamSets} onChange={(v) => patch({ teamSets: v })} />
          </Panel>
          <Panel style={{ padding: 10 }}>
            <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 7 }}><b style={{ color: C.gold }}>Rune</b> ({team.grind ? "calcolo coi grind al massimo, sulle stats che servono" : "calcolo con le rune come sono"})</div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[[false, "No grind"], [true, "Grind"]].map(([k, l]) => {
                const on = !!team.grind === k;
                return <button key={l} onClick={() => patch({ grind: k })} aria-pressed={on} title={k ? "Calcola come se ogni runa avesse i grind al massimo" : "Calcola con le rune come sono adesso"} style={{ borderRadius: 999, padding: "7px 12px", fontSize: 12.5, fontWeight: 700, border: `1px solid ${on ? C.gold : "var(--border)"}`, background: on ? "rgba(211,169,79,.16)" : "transparent", color: on ? C.gold : "var(--text-muted)" }}>{l}</button>;
              })}
            </div>
          </Panel>
          {sources.length > 0 && (
            <Panel style={{ padding: 10 }}>
              <div style={{ fontSize: 12, color: "var(--text-muted)", marginBottom: 7 }}><b style={{ color: C.gold }}>Rune e artefatti da non toccare</b> (accesi = bloccati)</div>
              <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {sources.map((s) => (
                  <button key={s.k} onClick={() => (s.old ? setUpdate(true) : patch({ ex: { ...team.ex, [s.k]: !s.on } }))} aria-pressed={s.on}
                    style={{ borderRadius: 999, padding: "7px 12px", fontSize: 12.5, fontWeight: 700, maxWidth: "100%", overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap", border: `1px solid ${s.on ? C.gold : "var(--border)"}`, background: s.on ? "rgba(211,169,79,.16)" : "transparent", color: s.on ? C.gold : "var(--text-muted)" }}>
                    {s.on ? "🔒 " : ""}{s.k.startsWith("t_") && (s.def ? "🛡 " : "⚔ ")}{s.label} · {s.old ? "aggiorna il JSON" : s.ids.length}
                  </button>
                ))}
              </div>
            </Panel>
          )}
          <textarea value={team.notes} onChange={(e) => patch({ notes: e.target.value })} placeholder="Note: strategia… (facoltative)" rows={phone && !team.notes ? 1 : 3} maxLength={800} style={{ fontSize: 14, resize: "none" }} />
          {loaded && !acct && <NoAccount onSaved={(c, m) => { setAcct(c); setMeta(m); }} />}
          {full && missing.length > 0 && !update && (
            <Panel style={{ padding: 10 }}>
              <div style={{ fontSize: 13, color: C.red, marginBottom: 8 }}><b>{missing.join(", ")}</b> non {missing.length > 1 ? "sono" : "è"} nel JSON che hai caricato il {acctDate}. Se {missing.length > 1 ? "li hai presi" : "l'hai preso"} dopo, aggiornalo.</div>
              <button className="btn btn-gold" style={{ padding: "8px 12px" }} onClick={() => setUpdate(true)}>Aggiorna il JSON</button>
            </Panel>
          )}
          {noArts && full && !update && !missing.length && (
            <Panel style={{ padding: 10 }}>
              <div style={{ fontSize: 13, color: C.yellow, marginBottom: 8 }}>Il JSON che hai caricato il {acctDate} è senza artefatti: ricaricalo una volta e li scelgo fra tutti i tuoi. Per ora tengo quelli che i mostri hanno addosso.</div>
              <button className="btn btn-gold" style={{ padding: "8px 12px" }} onClick={() => setUpdate(true)}>Aggiorna il JSON</button>
            </Panel>
          )}
          {noStyle.length > 0 && <div style={{ fontSize: 12.5, color: C.yellow }}>{noStyle.join(", ")}: mostro nuovo, il sito non lo conosce ancora. Per gli artefatti giusti un Admin deve premere "Sincronizza bestiario".</div>}
          {updateBox}
          {!full && <div style={{ fontSize: 12.5, color: "var(--text-faint)" }}>Scegli tutti e 3 i mostri per ottimizzare.</div>}
          {actions}
        </>
      ) : (
        <>
          {busy && (
            <Panel>
              <div style={{ fontSize: 13.5, marginBottom: 8 }}>Cerco fra le tue {acct ? `${Object.keys(acct.runes).length.toLocaleString("it-IT")} rune${acct.arts ? ` e ${Object.keys(acct.arts).length.toLocaleString("it-IT")} artefatti` : ""}` : "rune"}…</div>
              <div style={{ height: 8, borderRadius: 4, background: "rgba(255,255,255,.08)", overflow: "hidden" }}><div style={{ width: `${busy.pct}%`, height: "100%", background: C.gold, transition: "width .2s" }} /></div>
            </Panel>
          )}
          {!busy && found?.status === "nospace" && (
            <Panel><b style={{ color: C.red }}>Nessun mostro ha posto per {found.sets.join(" + ")}.</b>
              <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>I set scritti occupano già tutte le rune: togline uno o accendi "o altro".</div></Panel>
          )}
          {!busy && found?.status === "norunes" && (
            <Panel><b style={{ color: C.red }}>{found.tooMany ? `I set di ${found.name} chiedono più di 6 rune.` : found.name ? `Non hai abbastanza rune${found.sets.length ? ` ${found.sets.join(" + ")}` : ""} libere per ${found.name}.` : "Con le rune libere non esce un team completo."}</b>
              <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginTop: 4 }}>Cambia set o main stat, o sblocca qualche runa da "Rune da non toccare".</div></Panel>
          )}
          {!busy && before && <TeamCompare before={before} after={{ team, units: view, turns: turnsOf({ units: team.units, owned, view, order, shapes, profiles }) }} profiles={profiles} order={order} idx={idx} look={look} onLook={setLook} onKeep={onKeep} onDrop={onDrop} />}
          {!busy && before?.full && look === "old" && <TeamResultView team={before.team} units={before.units} profiles={profiles} idx={idx} turns={before.turns} order={orderOf(before.team)} phone={phone} sel={sel} onSel={setSel} />}
          {!busy && before && !before.full && look === "old" && <Panel><div style={{ fontSize: 13, color: "var(--text-muted)" }}>Le rune del vecchio non si possono più rileggere: qualcuna non c'è più, o hai cambiato mostro.</div></Panel>}
          {!busy && view && !(before && look === "old") && <TeamResultView team={team} units={view} profiles={profiles} idx={idx} turns={turnsOf({ units: team.units, owned, view, order, shapes, profiles })} order={order} phone={phone} sel={sel} onSel={setSel} />}
          {!busy && !view && !["norunes", "nospace"].includes(found?.status) && (
            loaded && !acct ? <NoAccount onSaved={(c, m) => { setAcct(c); setMeta(m); }} />
              : <Panel><div style={{ fontSize: 13, color: "var(--text-muted)" }}>{team.result ? "Le rune o i requisiti sono cambiati dall'ultima volta: ricalcola." : !full ? "Scegli prima i 3 mostri in \"Cosa voglio\"." : missing.length ? `${missing.join(", ")} non è nel JSON che hai caricato il ${acctDate}: aggiornalo qui sotto.` : "Premi Ottimizza: sceglie rune e artefatti migliori per ogni mostro fra tutti i tuoi."}</div></Panel>
          )}
          {!busy && actions}
          {acct && <div style={{ fontSize: 11.5, color: "var(--text-faint)" }}>Le tue rune{acct.wizard ? ` (${acct.wizard})` : ""} sono del {acctDate}. <button onClick={() => setUpdate((v) => !v)} style={{ background: "none", border: "none", padding: 0, fontSize: 11.5, color: "var(--violet)" }}>Aggiorna</button>.{noArts ? " Gli artefatti sono quelli che il mostro ha addosso: aggiorna il JSON per sceglierli fra tutti i tuoi." : ""}</div>}
          {updateBox}
        </>
      )}

      {full && !busy && !before && (
        <div style={{ display: "flex", gap: 6, flexWrap: "wrap", borderTop: "1px solid var(--border-soft)", paddingTop: phone ? 8 : 12 }}>
          <button className="btn btn-ghost" style={foot} onClick={onShare}>🔗 Condividi</button>
          {st !== "pending" && <button className="btn btn-ghost" style={foot} onClick={onPropose}>{direct ? (st === "approved" ? "📣 Aggiorna" : "📣 Pubblica") : st === "approved" ? "📣 Riproponi" : phone ? "📣 Proponi" : "📣 Proponi come pubblico"}</button>}
          {!isNew && <button className="btn btn-danger" style={foot} onClick={() => setAsk({ danger: true, label: "Elimina", text: `Eliminare ${teamTitle(team)}?${st === "approved" ? " La versione pubblica resta." : ""}`, go: onDelete })}>🗑 Elimina</button>}
        </div>
      )}
      {share && team.shared && (
        <Panel title="Link del team">
          <div style={{ fontSize: 12.5, color: "var(--text-muted)", marginBottom: 8 }}>Lo apre solo chi ha l'account sul sito. Vede mostri, set e statistiche, non le tue rune, e può copiarselo.</div>
          <input readOnly value={teamLink(team.id)} onFocus={(e) => e.target.select()} style={{ fontSize: 13, marginBottom: 8 }} aria-label="Link del team" />
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
            <button className="btn btn-primary" onClick={async () => { if (await copyText(teamLink(team.id))) setMsg({ ok: true, text: "Link copiato ✓" }); }}>Copia link</button>
            <button className="btn btn-green" onClick={async () => { if (await copyText(chatText(team))) setMsg({ ok: true, text: "Copiato per WhatsApp ✓" }); }}>Copia per WhatsApp</button>
            <button className="btn btn-ghost" onClick={async () => { await act("unshare", "Link spento: non lo apre più nessuno."); setShare(false); }}>Spegni il link</button>
          </div>
          {msg?.ok && <div style={{ fontSize: 12.5, color: C.green, marginTop: 8 }}>{msg.text}</div>}
        </Panel>
      )}
      {from && <StartFrom kind={team.kind} idx={idx} onClose={() => setFrom(false)} onPick={(t) => { setTeam(t); setSel(0); setFrom(false); }} />}
      {ask && <ConfirmModal message={ask.text} confirmLabel={ask.label} safe={!ask.danger} onCancel={() => setAsk(null)} onConfirm={() => { const { go } = ask; setAsk(null); go(); }} />}
    </div>
  );
}

function NoAccount({ onSaved }) {
  return (
    <Panel title="Mi servono le tue rune">
      <AccountPanel acct={null} meta={null} onSaved={onSaved} />
    </Panel>
  );
}

// Prima i set che danno qualcosa a tutta la squadra, poi gli altri.
const FOR_ALL = ["Shield", "Fight", "Determination", "Enhance", "Accuracy", "Tolerance"];
function TeamSets({ value = [], onChange }) {
  const set = (i, v) => onChange((v ? Object.assign([...value], { [i]: v }) : value.filter((_, j) => j !== i)).filter(Boolean));
  return (
    <div style={{ display: "flex", gap: 6, flexWrap: "wrap", alignItems: "center" }}>
      {[0, 1, 2].map((i) => i <= value.length && (
        <span key={i} style={{ display: "inline-flex", alignItems: "center", gap: 4 }}>
          {value[i] && <SetIcon name={value[i]} size={18} />}
          <select value={value[i] || ""} onChange={(e) => set(i, e.target.value)} style={{ fontSize: 12.5, width: 118, padding: "4px 5px" }} aria-label={`Set su chiunque ${i + 1}`}>
            <option value="">{i ? "+ altro" : "Nessuno"}</option>
            <optgroup label="Per tutta la squadra">{FOR_ALL.map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>
            <optgroup label="Altri">{SET_NAMES.filter((x) => !FOR_ALL.includes(x) && x !== "Intangible").map((x) => <option key={x} value={x}>{x}</option>)}</optgroup>
          </select>
        </span>
      ))}
    </div>
  );
}
