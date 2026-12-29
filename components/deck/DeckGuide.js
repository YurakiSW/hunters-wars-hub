"use client";
// Parte 1 del brief: guida visiva. Per ogni mostro, runaggio ottimale e
// accettabile affiancati (uno sotto l'altro sul telefono), statistiche a
// sinistra e 6 rune a destra, come nel pannello del gioco.
import { useEffect, useState } from "react";

// Sul telefono statistiche e rune restano affiancate, più piccole.
function useNarrow() {
  const [n, setN] = useState(false);
  useEffect(() => {
    const mq = window.matchMedia("(max-width: 560px)");
    const f = () => setN(mq.matches);
    f(); mq.addEventListener?.("change", f);
    return () => mq.removeEventListener?.("change", f);
  }, []);
  return n;
}
import { GameMonster, GamePanel, RuneHex, SetChip, StatPanel, runesForSets, monsterOf, C } from "./GameBits";
import { parseSets, parseMains, setsPieces } from "../../lib/presetReq";

export function unitReq(deck, i) {
  const r = deck.req?.units?.[i];
  if (r) return r;
  return null;
}
// Set/main da mostrare quando i requisiti non ci sono ancora: quelli scritti nel deck.
export function fallbackLook(u) {
  return { setsOpt: parseSets(u?.runes), main: parseMains(u?.stats) };
}

function sheetOf(cs) {
  if (!cs) return null;
  const o = {
    hp: cs.hp ?? cs.hpCombat, atk: cs.atk ?? cs.atkCombat, def: cs.def ?? cs.defCombat, spd: cs.spd ?? cs.spdCombat,
    critRate: cs.critRate ?? cs.critRateCombat, critDmg: cs.critDmg ?? cs.critDmgCombat, resistance: cs.resistance ?? cs.resistanceCombat, accuracy: cs.accuracy ?? cs.accuracyCombat,
  };
  return o.hp != null || o.spd != null ? o : null;
}

// Su cosa si basa l'accettabile, detto in chiaro sotto il titolo.
function accNote(deck, reqUnit) {
  if (deck.req?.source === "manual") return "deciso dalla gilda";
  if (reqUnit?.accBasis === "estimate") return "stima: 10% sotto l'ottimale (in Siege c'è una sola build vinta)";
  if (reqUnit?.wins > 1) return `la build più bassa che ha vinto in Siege (${reqUnit.wins} build vinte)`;
  return "la build più bassa che ha vinto in Siege";
}

function VersionPanel({ title, color, reqUnit, version, base, u, note }) {
  const narrow = useNarrow();
  const sets = version === "acc" ? reqUnit?.setsAcc || reqUnit?.setsOpt : reqUnit?.setsOpt;
  const look = reqUnit || fallbackLook(u);
  const s = reqUnit ? sets : look.setsOpt;
  const pieces = setsPieces(s);
  return (
    <GamePanel title={title} titleColor={color} style={{ flex: "1 1 300px", minWidth: 0 }}>
      {note && <div style={{ textAlign: "center", fontSize: 10.5, color: "var(--text-faint)", marginTop: -5, marginBottom: 6 }}>{note}</div>}
      <div style={{ display: "flex", gap: narrow ? 4 : 10, alignItems: "center", justifyContent: "space-between", flexWrap: "nowrap" }}>
        <StatPanel reqUnit={reqUnit} version={version} base={base} compact={narrow} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: narrow ? "0 0 auto" : "1 1 140px" }}>
          <RuneHex runes={runesForSets(s, look.main)} size={narrow ? 118 : 150} />
        </div>
      </div>
      <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
        <span style={{ color: "var(--text-faint)", fontWeight: 700 }}>Set:</span>
        <SetChip sets={s} size={18} />
        {s?.length > 0 && pieces < 6 && <span style={{ color: "var(--text-faint)", fontSize: 11 }}>(+{6 - pieces} rune libere)</span>}
      </div>
    </GamePanel>
  );
}

export function MonsterGuide({ deck, i, idx }) {
  const u = deck.units[i];
  const reqUnit = unitReq(deck, i);
  const base = monsterOf(idx, u.name)?.maxStats || null;
  const siege = sheetOf(u.combatStats);
  const [showAcc, setShowAcc] = useState(false);
  const [showSiege, setShowSiege] = useState(false);
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <GameMonster name={u.name} lead={u.lead} idx={idx} size={46} />
        <div style={{ minWidth: 0 }}>
          <div className="f-display" style={{ fontSize: 16 }}>{u.name}</div>
          {!reqUnit && <div style={{ fontSize: 11.5, color: "var(--text-faint)" }}>Requisiti non ancora inseriti{siege ? ": qui sotto la build vinta in Siege." : ": si vedono solo set e main stat del deck."}</div>}
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        {reqUnit && <VersionPanel title="Runaggio ottimale" color={C.green} reqUnit={reqUnit} version="opt" base={base} u={u} note={deck.req?.source === "manual" ? "deciso dalla gilda" : "la build migliore che ha vinto in Siege"} />}
        {reqUnit && showAcc && <VersionPanel title="Runaggio accettabile" color={C.yellow} reqUnit={reqUnit} version="acc" base={base} u={u} note={accNote(deck, reqUnit)} />}
        {siege && (showSiege || !reqUnit) && <SiegeBuildPanel u={u} reqUnit={reqUnit} base={base} stats={siege} owner={deck.logOwnerNickname} />}
        {!reqUnit && !siege && <VersionPanel title="Runaggio" color={C.gold} reqUnit={null} version="opt" base={base} u={u} />}
      </div>
      <ArtifactsStrip u={u} />
      {/* Accettabile e build della Siege a scomparsa: la scheda resta corta (Flora, 29/12/2026). */}
      {reqUnit && (
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button onClick={() => setShowAcc((v) => !v)} style={toggleBtn(showAcc, C.yellow)}>{showAcc ? "▾" : "▸"} Runaggio accettabile</button>
          {siege && <button onClick={() => setShowSiege((v) => !v)} style={toggleBtn(showSiege, C.gold)}>{showSiege ? "▾" : "▸"} Build vinta in Siege</button>}
        </div>
      )}
    </div>
  );
}

// La build vera giocata in Siege (rune del replay), come nel deck di prima.
function SiegeBuildPanel({ u, reqUnit, base, stats, owner }) {
  const narrow = useNarrow();
  const look = fallbackLook(u);
  return (
    <GamePanel title="Build vinta in Siege" titleColor={C.gold} style={{ flex: "1 1 300px", minWidth: 0 }}>
      <div style={{ textAlign: "center", fontSize: 10.5, color: "var(--text-faint)", marginTop: -5, marginBottom: 6 }}>{owner ? `quella di ${owner}, dal replay` : "dal replay"}</div>
      <div style={{ display: "flex", gap: narrow ? 4 : 10, alignItems: "center", justifyContent: "space-between", flexWrap: "nowrap" }}>
        <StatPanel reqUnit={reqUnit} base={base} values={stats} compact={narrow} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: narrow ? "0 0 auto" : "1 1 140px" }}>
          <RuneHex runes={runesForSets(look.setsOpt, look.main)} size={narrow ? 118 : 150} />
        </div>
      </div>
      <div style={{ marginTop: 8, display: "flex", alignItems: "center", justifyContent: "center", gap: 6, flexWrap: "wrap", fontSize: 12 }}>
        <span style={{ color: "var(--text-faint)", fontWeight: 700 }}>Set:</span>
        <SetChip sets={look.setsOpt} size={18} />
      </div>
    </GamePanel>
  );
}

function toggleBtn(on, color) {
  return { background: on ? "rgba(255,255,255,.06)" : "transparent", border: `1px solid ${color}`, color, borderRadius: 999, padding: "4px 12px", fontSize: 12, fontWeight: 700, cursor: "pointer" };
}

// Artefatti e relic del deck, sempre sotto al runaggio (Flora, 29/12/2026).
function ArtifactsStrip({ u }) {
  const left = u.artifactLeft || [], right = u.artifactRight || [];
  if (!left.length && !right.length && !u.relicMainStat) return null;
  const box = (title, main, list) => (
    <div style={{ flex: "1 1 200px", minWidth: 0, background: "rgba(0,0,0,.22)", border: "1px solid rgba(211,169,79,.35)", borderRadius: 10, padding: "6px 10px" }}>
      <div style={{ fontSize: 11.5, fontWeight: 800, color: C.gold, marginBottom: 2 }}>{title}{main ? <span style={{ color: "var(--text)", fontWeight: 700 }}> · {main}</span> : null}</div>
      <ol style={{ margin: 0, paddingLeft: 16, fontSize: 11.5, color: "var(--text-muted)" }}>
        {list.map((a, i) => <li key={i}>{a}</li>)}
      </ol>
    </div>
  );
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap", alignItems: "stretch" }}>
      {left.length > 0 && box("Artefatto Attributo", u.artifactLeftMainStat, left)}
      {right.length > 0 && box("Artefatto Tipo", u.artifactRightMainStat, right)}
      {u.relicMainStat && (
        <div style={{ flex: "0 1 auto", background: "rgba(0,0,0,.22)", border: "1px solid rgba(211,169,79,.35)", borderRadius: 10, padding: "6px 10px", fontSize: 11.5 }}>
          <span style={{ fontWeight: 800, color: C.gold }}>Relic</span> · {u.relicMainStat}
        </div>
      )}
    </div>
  );
}
