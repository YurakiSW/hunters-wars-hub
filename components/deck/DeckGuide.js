"use client";
// Parte 1 del brief: guida visiva. Per ogni mostro, runaggio ottimale e
// accettabile affiancati (uno sotto l'altro sul telefono), statistiche a
// sinistra e 6 rune a destra, come nel pannello del gioco.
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

function VersionPanel({ title, color, reqUnit, version, base, u }) {
  const sets = version === "acc" ? reqUnit?.setsAcc || reqUnit?.setsOpt : reqUnit?.setsOpt;
  const look = reqUnit || fallbackLook(u);
  const s = reqUnit ? sets : look.setsOpt;
  const pieces = setsPieces(s);
  return (
    <GamePanel title={title} titleColor={color} style={{ flex: "1 1 300px", minWidth: 0 }}>
      <div style={{ display: "flex", gap: 10, alignItems: "center", justifyContent: "space-between", flexWrap: "wrap" }}>
        <StatPanel reqUnit={reqUnit} version={version} base={base} />
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, flex: "1 1 140px" }}>
          <RuneHex runes={runesForSets(s, look.main)} size={150} />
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
  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
      <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
        <GameMonster name={u.name} lead={u.lead} idx={idx} size={46} />
        <div style={{ minWidth: 0 }}>
          <div className="f-display" style={{ fontSize: 16 }}>{u.name}</div>
          {!reqUnit && <div style={{ fontSize: 11.5, color: "var(--text-faint)" }}>Requisiti non ancora inseriti: si vedono solo set e main stat del deck.</div>}
        </div>
      </div>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
        <VersionPanel title="Runaggio ottimale" color={C.green} reqUnit={reqUnit} version="opt" base={base} u={u} />
        {reqUnit && <VersionPanel title="Runaggio accettabile" color={C.yellow} reqUnit={reqUnit} version="acc" base={base} u={u} />}
      </div>
    </div>
  );
}
