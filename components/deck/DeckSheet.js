"use client";
// Scheda del deck (brief Preset Siege): i 3 mostri restano protagonisti,
// sotto il runaggio di ognuno, il controllo della propria build, il
// runaggio dal JSON e i dettagli di sempre (artefatti, turni, strategia).
import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { GameMonster, SetChip, Legend, C } from "./GameBits";
import { MonsterGuide, unitReq, fallbackLook } from "./DeckGuide";
import BuildChecker from "./BuildChecker";
import JsonOptimizer from "./JsonOptimizer";
import ReqEditor from "./ReqEditor";
import UnitBuildDetails from "./UnitBuildDetails";
import MonsterCrest from "../MonsterCrest";
import VideoPreview from "../VideoPreview";
import WhatsAppIcon from "../WhatsAppIcon";

const TABS = [
  { id: "guide", label: "Runaggio" },
  { id: "check", label: "La mia build va bene?" },
  { id: "json", label: "Dal mio account" },
  { id: "info", label: "Dettagli" },
];

export default function DeckSheet({
  deck, idx, canManage, onClose, onEdit, onDuplicate, onDelete, onAddAgainst, onRemoveAgainst, onRefreshAgainst, refreshing,
  onDeckUpdated, isFavorite, onToggleFavorite, onCopy, author,
}) {
  const [mounted, setMounted] = useState(false);
  const [tab, setTab] = useState("guide");
  const [editingReq, setEditingReq] = useState(false);
  useEffect(() => {
    setMounted(true);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (e) => { if (e.key === "Escape") onClose(); };
    window.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = prev; window.removeEventListener("keydown", onKey); };
  }, [onClose]);
  if (!mounted) return null;
  const units = deck.units.slice(0, 3);

  return createPortal(
    <div style={{ position: "fixed", inset: 0, zIndex: 80, background: "rgba(6,4,14,.82)", backdropFilter: "blur(3px)", overflowY: "auto", WebkitOverflowScrolling: "touch" }} onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}>
      <div style={{ maxWidth: 1080, margin: "0 auto", padding: "14px 12px 60px" }}>
        <div style={{ background: "var(--surface)", border: `1.5px solid ${C.gold}`, borderRadius: 16, overflow: "hidden", boxShadow: "0 20px 60px rgba(0,0,0,.6)" }}>
          {/* Testata: la squadra pronta a combattere */}
          <div style={{ position: "relative", padding: "40px 14px 12px", background: "radial-gradient(ellipse at 50% 0%, rgba(211,169,79,.22), transparent 70%), linear-gradient(180deg,#2a2038,#1b1630)" }}>
            <button onClick={onClose} aria-label="Chiudi" style={{ position: "absolute", top: 8, right: 10, background: "rgba(0,0,0,.35)", border: "1px solid var(--border)", color: "var(--text)", width: 34, height: 34, borderRadius: 17, fontSize: 16, cursor: "pointer" }}>✕</button>
            <div style={{ display: "flex", justifyContent: "center", gap: "clamp(10px, 4vw, 34px)", flexWrap: "wrap", paddingTop: 6 }}>
              {units.map((u, i) => {
                const ru = unitReq(deck, i) || fallbackLook(u);
                return (
                  <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 6, width: "clamp(84px, 26vw, 140px)" }}>
                    <GameMonster name={u.name} lead={u.lead} idx={idx} size={72} showName />
                    <SetChip sets={ru.setsOpt} size={15} label={false} />
                  </div>
                );
              })}
            </div>
            <div style={{ display: "flex", justifyContent: "center", alignItems: "center", gap: 6, marginTop: 10, flexWrap: "wrap" }}>
              <span className="badge" style={{ background: "var(--violet-soft)", color: "var(--violet)" }}>{deck.buildLabel}</span>
              {author && <span className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>Deck by <span style={{ color: "var(--gold)" }}>{author}</span></span>}
              {deck.req?.source === "auto" && <span className="badge" style={{ background: "rgba(79,220,143,.12)", color: C.green }} title="Requisiti calcolati dalle build che hanno vinto in Siege">da Siege · {deck.req.builds || 1} build</span>}
              {deck.req?.source === "manual" && <span className="badge" style={{ background: "rgba(211,169,79,.14)", color: C.gold }}>requisiti della gilda</span>}
              <button className="btn btn-ghost" style={{ padding: "3px 9px", color: isFavorite ? "var(--gold)" : undefined }} onClick={onToggleFavorite} title={isFavorite ? "Togli dai preferiti" : "Aggiungi ai preferiti"}>{isFavorite ? "★" : "☆"}</button>
              <button className="btn btn-ghost" style={{ padding: "3px 9px" }} onClick={onCopy} title="Copia su chat esterna"><WhatsAppIcon /></button>
              {canManage && (
                <>
                  <button className="btn btn-gold" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => setEditingReq(true)}>Requisiti</button>
                  <button className="btn btn-ghost" style={{ padding: "3px 9px" }} onClick={onEdit} title="Modifica deck">✎</button>
                  <button className="btn btn-ghost" style={{ padding: "3px 9px" }} onClick={onDuplicate} title="Duplica">⧉</button>
                  <button className="btn btn-danger" style={{ padding: "3px 9px" }} onClick={onDelete} title="Elimina">🗑</button>
                </>
              )}
            </div>
          </div>

          {/* Schede */}
          <div style={{ display: "flex", gap: 4, padding: "8px 10px 0", borderBottom: "1px solid var(--border)", overflowX: "auto", background: "var(--bg-soft)" }}>
            {TABS.map((t) => (
              <button key={t.id} onClick={() => setTab(t.id)} style={{
                padding: "8px 12px", fontSize: 13, fontWeight: 700, whiteSpace: "nowrap", cursor: "pointer",
                background: tab === t.id ? "var(--surface)" : "transparent", color: tab === t.id ? C.gold : "var(--text-muted)",
                border: tab === t.id ? `1px solid var(--border)` : "1px solid transparent", borderBottom: tab === t.id ? "1px solid var(--surface)" : "none",
                borderRadius: "8px 8px 0 0", marginBottom: -1,
              }}>{t.label}</button>
            ))}
          </div>

          <div style={{ padding: "14px 12px 18px" }}>
            {editingReq ? (
              <ReqEditor deck={deck} idx={idx} onCancel={() => setEditingReq(false)} onSaved={(d) => { setEditingReq(false); onDeckUpdated(d); }} />
            ) : tab === "guide" ? (
              <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
                <Legend />
                {!deck.req && canManage && (
                  <div style={{ fontSize: 12.5, color: C.yellow }}>Questo deck non ha requisiti: premi <b>Requisiti</b> per inserirli o ricalcolarli dalla Siege.</div>
                )}
                {units.map((_, i) => <MonsterGuide key={i} deck={deck} i={i} idx={idx} />)}
                {deck.units[3] && (
                  <div style={{ fontSize: 12.5, color: "var(--text-muted)", display: "flex", alignItems: "center", gap: 8 }}>
                    <MonsterCrest name={deck.units[3].name} size={30} square /> In alternativa: <b>{deck.units[3].name}</b> (vedi Dettagli)
                  </div>
                )}
              </div>
            ) : tab === "check" ? (
              <BuildChecker deck={deck} idx={idx} />
            ) : tab === "json" ? (
              <JsonOptimizer deck={deck} idx={idx} />
            ) : (
              <DeckDetails deck={deck} canManage={canManage} onAddAgainst={onAddAgainst} onRemoveAgainst={onRemoveAgainst} onRefreshAgainst={onRefreshAgainst} refreshing={refreshing} />
            )}
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}

// I dettagli di sempre (prima stavano nella riga aperta del deck).
function DeckDetails({ deck, canManage, onAddAgainst, onRemoveAgainst, onRefreshAgainst, refreshing }) {
  return (
    <div>
      <div className="section-label">Squadra</div>
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))", gap: 10, marginBottom: 14 }}>
        {deck.units.slice(0, 3).map((u, i) => (
          <div key={i} style={{ background: "var(--bg-soft)", border: "1px solid var(--border-soft)", borderRadius: 10, padding: 12 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <MonsterCrest name={u.name} size={40} square lead={u.lead} />
              <span className="f-display" style={{ fontSize: 14 }}>{u.name}</span>
            </div>
            <UnitBuildDetails u={u} />
          </div>
        ))}
        {deck.units[3] && (
          <div style={{ background: "var(--bg-soft)", border: "1px dashed var(--gold)", borderRadius: 10, padding: 12 }}>
            <div className="f-mono" style={{ fontSize: 10, color: "var(--gold)", textTransform: "uppercase", marginBottom: 8 }}>In alternativa: {deck.units[3].name}</div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
              <MonsterCrest name={deck.units[3].name} size={40} square />
              <span className="f-display" style={{ fontSize: 14 }}>{deck.units[3].name}</span>
            </div>
            <UnitBuildDetails u={deck.units[3]} />
          </div>
        )}
      </div>

      {deck.turnOrder?.length > 0 && (
        <>
          <div className="section-label">Speed Tuning</div>
          <div style={{ display: "flex", alignItems: "center", gap: 4, marginBottom: 14, overflowX: "auto" }}>
            {deck.turnOrder.map((name, i) => (
              <div key={i} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <div style={{ display: "flex", flexDirection: "column", alignItems: "center", minWidth: 52 }}>
                  <span className="f-mono" style={{ fontSize: 10, color: "var(--violet)", fontWeight: 700, marginBottom: 2 }}>Turno {i + 1}</span>
                  <MonsterCrest name={name} size={44} square lead={deck.units.find((u) => u.name === name)?.lead} />
                  <span style={{ fontSize: 11, marginTop: 4 }}>{name}</span>
                </div>
                {i < deck.turnOrder.length - 1 && <div style={{ width: 18, height: 0, borderTop: "2px dashed var(--border)", marginBottom: 22, alignSelf: "center" }} />}
              </div>
            ))}
          </div>
        </>
      )}

      {deck.strategy && (
        <div style={{ marginBottom: 12 }}>
          <div className="section-label">Strategia</div>
          <p style={{ fontSize: 13, lineHeight: 1.5 }}>{deck.strategy}</p>
        </div>
      )}
      {deck.warning && (
        <div style={{ background: "var(--red-soft)", border: "1px solid var(--red)", borderRadius: 8, padding: "8px 12px", color: "var(--red)", fontSize: 12.5, marginBottom: 12 }}>⚠ {deck.warning}</div>
      )}
      {deck.video && <div style={{ marginBottom: 12 }}><div className="section-label">Video</div><VideoPreview url={deck.video} /></div>}

      <div className="section-label" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
        Da usare contro
        {canManage && (
          <div style={{ display: "flex", gap: 6 }}>
            <button className="btn btn-ghost" style={{ padding: "3px 10px", fontSize: 11.5 }} onClick={onRefreshAgainst} disabled={refreshing}>{refreshing ? "..." : "🔄 Aggiorna da Counter"}</button>
            <button className="btn btn-gold" style={{ padding: "3px 10px", fontSize: 11.5 }} onClick={onAddAgainst}>+ Aggiungi difesa</button>
          </div>
        )}
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 8 }}>
        {(deck.against || []).map((a) => (
          <div key={a.id} style={{ display: "flex", alignItems: "center", gap: 8, background: "var(--bg-soft)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: "6px 10px" }}>
            <div style={{ display: "flex", gap: 3 }}>{a.monsters.map((m, i) => <MonsterCrest key={i} name={m} size={24} square lead={i === 0} />)}</div>
            <span style={{ flex: 1, fontSize: 12.5 }}>{a.monsters.join(" / ")}</span>
            {canManage && <button onClick={() => onRemoveAgainst(a.id)} style={{ background: "none", border: "none", color: "var(--red)", fontSize: 15, cursor: "pointer" }}>✕</button>}
          </div>
        ))}
        {!(deck.against || []).length && <p style={{ color: "var(--text-faint)", fontSize: 12.5 }}>Nessuna difesa collegata.</p>}
      </div>
    </div>
  );
}
