"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Header from "../../components/Header";
import Modal from "../../components/Modal";
import ConfirmModal from "../../components/ConfirmModal";
import CounterForm from "../../components/CounterForm";
import AgainstDefPicker from "../../components/AgainstDefPicker";
import CounterToDeckPicker from "../../components/CounterToDeckPicker";
import { formatNickname, normalizeMonsterName, formatTeamForChat } from "../../lib/textUtils";
import Sticker from "../../components/Sticker";
import LoadingScreen from "../../components/LoadingScreen";
import DeckSheet from "../../components/deck/DeckSheet";
import { getMonsterList } from "../../components/MonsterCrest";
import { GameMonster, SetChip, Legend, useMonsterIndex } from "../../components/deck/GameBits";
import { fallbackLook } from "../../components/deck/DeckGuide";
import { STATUS_COLOR } from "../../components/deck/BuildChecker";
import { evaluateTeam, STATUS_LABEL } from "../../lib/presetReq";
import { AccountPanel, useAccount } from "../../components/deck/JsonOptimizer";

// Riquadro della galleria (brief Preset Siege, 29/12/2026): i 3 mostri
// affiancati come una squadra pronta, leader come in gioco, set sotto
// ognuno. Si apre la scheda del deck con un tocco.
function DeckTile({
  deck, idx, canManage, onOpen, selected, onToggleSelect,
  reorderMode, isDragging, isDragOver, onDragStart, onDragOverRow, onDrop, onDragEnd,
  isFavorite, onToggleFavorite,
}) {
  const targetCount = deck.against?.length || 0;
  const units = deck.units.slice(0, 3);
  const mine = useMyCheck(deck);
  return (
    <div
      draggable={reorderMode}
      onDragStart={onDragStart}
      onDragOver={(e) => { if (reorderMode) { e.preventDefault(); onDragOverRow(); } }}
      onDrop={(e) => { if (reorderMode) { e.preventDefault(); onDrop(); } }}
      onDragEnd={onDragEnd}
      onClick={() => { if (!reorderMode) onOpen(); }}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === "Enter" && !reorderMode) onOpen(); }}
      className="deck-tile"
      style={{
        position: "relative", cursor: reorderMode ? "grab" : "pointer", opacity: isDragging ? 0.4 : 1,
        borderColor: isDragOver ? "var(--violet)" : isFavorite ? "var(--gold)" : undefined,
      }}
    >
      <div style={{ position: "absolute", top: 6, left: 8, right: 8, display: "flex", alignItems: "center", gap: 6, zIndex: 2 }}>
        {canManage && !reorderMode && (
          <input type="checkbox" checked={selected} onClick={(e) => e.stopPropagation()} onChange={onToggleSelect} style={{ width: 15, height: 15 }} title="Seleziona" />
        )}
        {reorderMode && <span style={{ fontSize: 16, color: "var(--text-faint)" }}>⠿</span>}
        <div style={{ flex: 1 }} />
        <button onClick={(e) => { e.stopPropagation(); onToggleFavorite(); }} title={isFavorite ? "Togli dai preferiti" : "Aggiungi ai preferiti"}
          style={{ background: "none", border: "none", fontSize: 17, color: isFavorite ? "var(--gold)" : "var(--text-faint)", cursor: "pointer", padding: 0 }}>{isFavorite ? "★" : "☆"}</button>
      </div>
      <div style={{ display: "flex", justifyContent: "center", gap: 10, padding: "22px 6px 6px" }}>
        {units.map((u, i) => {
          const ru = deck.req?.units?.[i] || fallbackLook(u);
          return (
            <div key={i} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 5, width: 78 }}>
              <GameMonster name={u.name} lead={u.lead} idx={idx} size={56} showName />
              <SetChip sets={ru.setsOpt} size={14} label={false} />
            </div>
          );
        })}
      </div>
      <div style={{ display: "flex", alignItems: "center", gap: 6, padding: "6px 10px 9px", flexWrap: "wrap", borderTop: "1px solid rgba(211,169,79,.18)", marginTop: 4 }}>
        <span className="badge" style={{ background: "var(--violet-soft)", color: "var(--violet)" }}>{deck.buildLabel}</span>
        {targetCount > 0 && <span className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>🛡 {targetCount}</span>}
        <div style={{ flex: 1 }} />
        {mine
          ? <span style={{ fontSize: 10.5, fontWeight: 800, color: STATUS_COLOR[mine.status] }} title="Il tuo controllo build per questo deck">La tua: {STATUS_LABEL[mine.status]}{mine.score != null ? ` ${mine.score}` : ""}</span>
          : !deck.req && <span style={{ fontSize: 10.5, color: "var(--text-faint)" }}>requisiti da inserire</span>}
      </div>
    </div>
  );
}

// Esito del controllo build salvato nel browser (se il giocatore l'ha già fatto).
function useMyCheck(deck) {
  const [res, setRes] = useState(null);
  useEffect(() => {
    if (!deck.req) return setRes(null);
    try {
      const raw = localStorage.getItem(`hwh_deck_check_tot_${deck.id}`);
      if (!raw) return setRes(null);
      const players = JSON.parse(raw);
      if (!Array.isArray(players) || !players.some((p) => Object.keys(p?.stats || {}).length)) return setRes(null);
      setRes(evaluateTeam(deck.req, players, deck.units.slice(0, 3).map((u) => u.name)));
    } catch { setRes(null); }
  }, [deck]);
  return res;
}

export default function DeckBuildPage() {
  const [user, setUser] = useState(null);
  const [favoriteDeckIds, setFavoriteDeckIds] = useState(new Set());
  const [decks, setDecks] = useState([]);
  const [decksLoaded, setDecksLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [sortMode, setSortMode] = useState("none"); // none | against_desc | stars_4 | stars_5
  const [starsByName, setStarsByName] = useState(new Map());
  const [openId, setOpenId] = useState(null);
  const [reqAutoBusy, setReqAutoBusy] = useState(false);
  const idx = useMonsterIndex();
  const account = useAccount({ metaOnly: true });
  const [showAccount, setShowAccount] = useState(false);
  const [selectedIds, setSelectedIds] = useState(new Set());
  const [reorderMode, setReorderMode] = useState(false);
  const [draggedId, setDraggedId] = useState(null);
  const [dragOverId, setDragOverId] = useState(null);
  const [showNewForm, setShowNewForm] = useState(false);
  const [showCounterPicker, setShowCounterPicker] = useState(false);
  const [editingDeck, setEditingDeck] = useState(null);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [addingAgainstTo, setAddingAgainstTo] = useState(null);
  const [refreshingId, setRefreshingId] = useState(null);
  const [copyToast, setCopyToast] = useState(null);
  const [refreshingAll, setRefreshingAll] = useState(false);
  const [celebration, setCelebration] = useState(null); // "felice" | "trombetta" | null
  const router = useRouter();

  async function load() {
    const res = await fetch("/api/decks");
    const data = await res.json();
    setDecks(data.decks || []);
    setDecksLoaded(true);
  }

  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => {
      if (!d.user) return router.push("/login");
      if (d.user.status !== "approved") return router.push("/pending");
      setUser(d.user);
      setFavoriteDeckIds(new Set(d.user.favoriteDeckIds || []));
    });
    load();
    // Stelle NATURALI per mostro, per l'ordinamento "4★/5★ prima" — stesso
    // elenco che MonsterCrest usa già per le icone, nessuna richiesta in più.
    getMonsterList().then((list) => {
      const map = new Map();
      for (const m of list) {
        if (m.naturalStars != null) map.set(normalizeMonsterName(m.name), m.naturalStars);
      }
      setStarsByName(map);
    });
  }, []);

  if (!user) return <LoadingScreen />;
  const canManage = user.role === "admin" || user.isDeckBuilder === true;

  const qTokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const searched = qTokens.length
    ? decks.filter((d) => qTokens.every((t) => d.units.slice(0, 3).some((u) => u.name.toLowerCase().includes(t))))
    : decks;

  // Stelle che "comandano" per un deck: la regola è che basta UN 5★
  // naturale su tre a far contare tutto il deck come 5★ (in game si può
  // usare quel deck solo contro torri 5★) — quindi si prende sempre la
  // stella più alta tra le tre unità principali, mai una media.
  function deckMaxStars(d) {
    const stars = d.units.slice(0, 3).map((u) => starsByName.get(normalizeMonsterName(u.name)));
    const known = stars.filter((s) => s != null);
    return known.length ? Math.max(...known) : null;
  }

  let filtered = [...searched];
  if (sortMode === "against_desc") {
    filtered.sort((a, b) => (b.against?.length || 0) - (a.against?.length || 0));
  } else if (sortMode === "stars_4" || sortMode === "stars_5") {
    // "4★"/"5★" ora FILTRANO, non ordinano soltanto (16/08/2026, Flora): un
    // deck con anche un solo 5★ naturale non è utilizzabile su una torre
    // 4★ (in game basta UN 5★ su tre a far contare tutto il team come 5★),
    // quindi mescolarli in una lista ordinata confondeva — un deck 5★
    // comunque compariva scorrendo "4★ prima", solo più in basso. Ora chi
    // clicca "4★" vede SOLO i deck che si possono davvero usare lì.
    // NON un `return` anticipato: sotto c'è ancora l'ordinamento dei
    // preferiti, che deve valere anche qui.
    const target = sortMode === "stars_4" ? 4 : 5;
    filtered = filtered
      .filter((d) => deckMaxStars(d) === target)
      // A parità di stelle (sono tutte uguali qui), il più versatile
      // (più difese nemiche coperte) viene prima.
      .sort((a, b) => (b.against?.length || 0) - (a.against?.length || 0));
  }
  // I preferiti vengono sempre prima, qualunque sia il criterio scelto
  // sopra (o nessuno) — personali per account, non spostano l'ordine per
  // nessun altro. Mai durante il riordino manuale, altrimenti confonde il
  // trascinamento (l'ordine visivo non corrisponderebbe a dove stai
  // trascinando davvero).
  if (!reorderMode) {
    filtered.sort((a, b) => (favoriteDeckIds.has(b.id) ? 1 : 0) - (favoriteDeckIds.has(a.id) ? 1 : 0));
  }

  async function reqAutoAll() {
    if (!confirm("Calcolare i requisiti dalla Siege per tutti i deck? Quelli scritti a mano non si toccano.")) return;
    setReqAutoBusy(true);
    const res = await fetch("/api/decks/req-auto?all=1", { method: "POST" });
    const d = await res.json();
    setReqAutoBusy(false);
    if (res.ok) { load(); alert(`Requisiti calcolati per ${d.done} deck.${d.left ? ` Ne mancano ${d.left}: premi di nuovo per finire.` : ""}${d.noBuild ? ` ${d.noBuild} deck non hanno nessuna build vinta (né nei counter né nei log): i requisiti vanno messi a mano.` : ""}`); } else alert(d.error || "Errore");
  }
  const openDeck = openId ? decks.find((d) => d.id === openId) : null;
  function toggleSelect(id) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function submitNewDeck(payload) {
    const res = await fetch("/api/decks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json();
    if (data.deck) {
      setShowNewForm(false);
      load();
      // Traguardo silenzioso: al deck "tondo" (50°, 100°...) festeggia con
      // la trombetta invece del solito felice — mai annunciato, si scopre
      // da sola. decks.length è ancora il conteggio PRIMA di questo nuovo.
      const newCount = decks.length + 1;
      setCelebration(newCount % 5 === 0 ? "trombetta" : "felice");
      setTimeout(() => setCelebration(null), 3800);
    }
    return data;
  }
  async function createFromCounter(counterId) {
    const res = await fetch("/api/decks/from-counter", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ counterId }) });
    const data = await res.json();
    if (data.deck) {
      setShowCounterPicker(false);
      load();
      const newCount = decks.length + 1;
      setCelebration(newCount % 5 === 0 ? "trombetta" : "felice");
      setTimeout(() => setCelebration(null), 3800);
    } else if (data.error) {
      alert(data.error);
    }
  }
  async function submitEditDeck(payload) {
    const res = await fetch(`/api/decks/${editingDeck.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload) });
    const data = await res.json();
    if (data.deck) { setEditingDeck(null); load(); }
    return data;
  }
  async function deleteDeck(id) {
    await fetch(`/api/decks/${id}`, { method: "DELETE" });
    setConfirmDelete(null);
    load();
  }
  async function bulkDelete() {
    await fetch("/api/decks/bulk-delete", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ ids: [...selectedIds] }) });
    setSelectedIds(new Set());
    setConfirmBulkDelete(false);
    load();
  }
  async function duplicateDeck(id) {
    await fetch(`/api/decks/${id}/duplicate`, { method: "POST" });
    load();
  }
  async function addAgainst(deckId, monsters) {
    await fetch(`/api/decks/${deckId}/against`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ monsters }) });
    setAddingAgainstTo(null);
    load();
  }
  async function removeAgainst(deckId, entryId) {
    await fetch(`/api/decks/${deckId}/against/${entryId}`, { method: "DELETE" });
    load();
  }
  async function refreshAgainst(deckId) {
    setRefreshingId(deckId);
    const res = await fetch(`/api/decks/${deckId}/refresh-against`, { method: "POST" });
    const data = await res.json();
    setRefreshingId(null);
    if (res.ok) {
      load();
      if (data.added === 0 && !data.removed) {
        alert("Nessuna Difesa nuova trovata per questa squadra.");
      } else {
        const parts = [];
        if (data.added) parts.push(`${data.added} nuova/e aggiunta/e`);
        if (data.removed) parts.push(`${data.removed} ritirata/e (counter di origine non più valido)`);
        alert(parts.join(", ") + ".");
      }
    } else if (data.error) {
      alert(data.error);
    }
  }
  async function toggleFavoriteDeck(deckId) {
    const res = await fetch("/api/me/favorites", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ type: "deck", id: deckId }),
    });
    const data = await res.json();
    if (res.ok) setFavoriteDeckIds(new Set(data.favoriteDeckIds));
  }

  function formatDeckForDiscord(deck) {
    return formatTeamForChat(deck);
  }

  async function copyDeckToDiscord(deck) {
    const text = formatDeckForDiscord(deck);
    try {
      await navigator.clipboard.writeText(text);
      setCopyToast("Deck copiato per WhatsApp");
      setTimeout(() => setCopyToast(null), 2200);
    } catch {
      alert(`Impossibile copiare in automatico, eccolo:\n\n${text}`);
    }
  }

  async function refreshAllAgainst() {
    setRefreshingAll(true);
    const res = await fetch("/api/decks/refresh-all-against", { method: "POST" });
    const data = await res.json();
    setRefreshingAll(false);
    if (res.ok) {
      load();
      alert(`${data.decksChecked} deck controllati, ${data.decksChanged} aggiornati — ${data.added} aggiunta/e, ${data.removed} ritirata/e in totale.`);
    } else if (data.error) {
      alert(data.error);
    }
  }
  async function handleDrop(targetId) {
    const fromId = draggedId;
    setDraggedId(null);
    setDragOverId(null);
    if (!fromId || fromId === targetId) return;
    const fromIdx = decks.findIndex((d) => d.id === fromId);
    const toIdx = decks.findIndex((d) => d.id === targetId);
    if (fromIdx === -1 || toIdx === -1) return;
    const next = [...decks];
    const [moved] = next.splice(fromIdx, 1);
    next.splice(toIdx, 0, moved);
    setDecks(next);
    await fetch("/api/decks/reorder", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ orderedIds: next.map((d) => d.id) }) });
  }

  return (
    <div>
      <Header user={user} />
      {refreshingAll && (
        <div style={{ position: "fixed", top: 0, left: 0, right: 0, zIndex: 60, background: "var(--gold)", color: "#1a1408", textAlign: "center", padding: "8px 12px", fontSize: 13, fontWeight: 600 }}>
          Aggiornamento "Da usare contro" su tutti i deck in corso... non ricaricare la pagina, attendi che finisca.
        </div>
      )}
      {copyToast && (
        <div style={{ position: "fixed", bottom: 90, right: 20, zIndex: 60, background: "var(--bg-soft, #1b1630)", border: "1px solid var(--green)", borderRadius: 12, padding: "10px 16px", fontSize: 13, color: "var(--text)", boxShadow: "0 8px 24px rgba(0,0,0,.4)" }}>
          ✅ {copyToast}
        </div>
      )}
      {celebration && (
        <div style={{ position: "fixed", bottom: 20, right: 20, zIndex: 50, background: "var(--bg-soft, #1b1630)", border: "1px solid var(--gold)", borderRadius: 12, padding: "10px 18px 10px 10px", display: "flex", alignItems: "center", gap: 10, boxShadow: "0 8px 24px rgba(0,0,0,.4)" }}>
          <Sticker name={celebration} revealOnClick={celebration === "felice" ? "nonoPokerface" : undefined} revealCount={6} size={84} />
          <span style={{ fontSize: 14, color: "var(--text)" }}>{celebration === "trombetta" ? "Bel traguardo! 🎉" : "Deck creato!"}</span>
        </div>
      )}
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 20px" }}>
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 16, flexWrap: "wrap", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
            <h1 className="f-display" style={{ fontSize: 22, margin: 0 }}>ATK Deck</h1>
            <button className="btn btn-ghost" style={{ padding: "4px 10px", fontSize: 12.5 }} onClick={() => setShowAccount(true)}
              title="Carica il tuo account una volta: ogni deck ti mostra il runaggio fatto con le tue rune">
              🧾 Le mie rune{account.meta || account.acct ? ` · ${new Date(account.meta?.at || account.acct?.at).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}` : ": da caricare"}
            </button>
            <a className="btn btn-gold" href="/miei-team" style={{ padding: "4px 10px", fontSize: 12.5 }} title="Costruisci i tuoi team e trova le rune migliori fra le tue">⚔ I miei team</a>
          </div>
          {canManage && (
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              <button className="btn btn-ghost" onClick={() => setReorderMode((r) => !r)}>{reorderMode ? "Fine riordino" : "Riordina"}</button>
              <button className="btn btn-primary" onClick={() => setShowNewForm(true)}>+ Nuovo deck</button>
              <button className="btn btn-ghost" onClick={() => setShowCounterPicker(true)}>+ Deck da counter</button>
              <button className="btn btn-ghost" onClick={refreshAllAgainst} disabled={refreshingAll}>
                {refreshingAll ? "..." : "🔄 Aggiorna tutti"}
              </button>
              <button className="btn btn-ghost" onClick={reqAutoAll} disabled={reqAutoBusy} title="Requisiti dalle build che hanno vinto in Siege, per i deck che non li hanno">
                {reqAutoBusy ? "..." : "📊 Requisiti da Siege"}
              </button>
            </div>
          )}
        </div>

        <div style={{ display: "flex", gap: 14, flexWrap: "wrap", alignItems: "flex-end", marginBottom: 14 }}>
          <div>
            <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", textTransform: "uppercase", marginBottom: 4 }}>
              Cerca
            </div>
            <input placeholder="Cerca per mostro..." value={query} onChange={(e) => setQuery(e.target.value)} style={{ maxWidth: 320 }} />
          </div>
          <div>
            <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", textTransform: "uppercase", marginBottom: 4 }}>
              Ordina per
            </div>
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
              {[
                { value: "against_desc", label: "🛡 Più difese nemiche" },
                { value: "stars_4", label: "Solo 4★" },
                { value: "stars_5", label: "Solo 5★" },
              ].map((opt) => (
                <button
                  key={opt.value}
                  className={`btn ${sortMode === opt.value ? "btn-primary" : "btn-ghost"}`}
                  style={{ padding: "6px 12px", fontSize: 12.5 }}
                  disabled={reorderMode}
                  title={reorderMode ? "Non disponibile durante il riordino manuale" : ""}
                  onClick={() => setSortMode((prev) => (prev === opt.value ? "none" : opt.value))}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {canManage && selectedIds.size > 0 && !reorderMode && (
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--violet-soft)", border: "1px solid var(--violet)", borderRadius: 10, padding: "8px 12px", marginBottom: 12 }}>
            <span style={{ fontSize: 12.5, color: "var(--violet)" }}>{selectedIds.size} deck selezionat{selectedIds.size === 1 ? "o" : "i"}</span>
            <button className="btn btn-danger" onClick={() => setConfirmBulkDelete(true)}>Elimina selezionati</button>
          </div>
        )}

        {decksLoaded && filtered.length > 0 && (
          <div style={{ marginBottom: 12, padding: "8px 12px", borderRadius: 10, background: "var(--bg-soft)", border: "1px solid var(--border-soft)" }}>
            <Legend compact />
          </div>
        )}
        <div className="deck-gallery">
          {filtered.map((deck) => (
            <DeckTile
              key={deck.id}
              deck={deck}
              idx={idx}
              canManage={canManage}
              onOpen={() => setOpenId(deck.id)}
              selected={selectedIds.has(deck.id)}
              onToggleSelect={() => toggleSelect(deck.id)}
              isFavorite={favoriteDeckIds.has(deck.id)}
              onToggleFavorite={() => toggleFavoriteDeck(deck.id)}
              reorderMode={reorderMode}
              isDragging={draggedId === deck.id}
              isDragOver={dragOverId === deck.id && draggedId !== deck.id}
              onDragStart={() => setDraggedId(deck.id)}
              onDragOverRow={() => setDragOverId(deck.id)}
              onDrop={() => handleDrop(deck.id)}
              onDragEnd={() => { setDraggedId(null); setDragOverId(null); }}
            />
          ))}
        </div>
        {openDeck && (
          <DeckSheet
            deck={openDeck}
            idx={idx}
            canManage={canManage}
            onClose={() => setOpenId(null)}
            onEdit={() => setEditingDeck(openDeck)}
            onDelete={() => setConfirmDelete(openDeck)}
            onDuplicate={() => duplicateDeck(openDeck.id)}
            onAddAgainst={() => setAddingAgainstTo(openDeck.id)}
            onRemoveAgainst={(entryId) => removeAgainst(openDeck.id, entryId)}
            onRefreshAgainst={() => refreshAgainst(openDeck.id)}
            refreshing={refreshingId === openDeck.id}
            onDeckUpdated={(d) => setDecks((prev) => prev.map((x) => (x.id === d.id ? { ...x, ...d } : x)))}
            isFavorite={favoriteDeckIds.has(openDeck.id)}
            onToggleFavorite={() => toggleFavoriteDeck(openDeck.id)}
            onCopy={() => copyDeckToDiscord(openDeck)}
            author={openDeck.logOwnerNickname || formatNickname(openDeck.authorNickname)}
          />
        )}
        {!decksLoaded ? (
          <div style={{ textAlign: "center", marginTop: 30 }}>
            <Sticker name="totem" size={170} />
            <p style={{ color: "var(--text-faint)", marginTop: 8 }}>Caricamento...</p>
          </div>
        ) : !filtered.length && (
          <div style={{ textAlign: "center", marginTop: 30, color: "var(--text-faint)" }}>
            <Sticker name="depresso" revealOnClick="emozionato" size={190} style={{ margin: "0 auto 8px" }} />
            <p>Nessun deck trovato.</p>
          </div>
        )}
      </div>

      {showAccount && (
        <Modal title="Le mie rune" onClose={() => setShowAccount(false)}>
          <AccountPanel acct={account.acct} meta={account.meta} onSaved={(c, m) => { account.setAcct(c); account.setMeta(m); setShowAccount(false); }} />
        </Modal>
      )}
      {showNewForm && (
        <Modal title="Nuovo deck" onClose={() => setShowNewForm(false)} wide>
          <CounterForm noApprovalFlow submitLabel="Crea deck" onSubmit={submitNewDeck} onCancel={() => setShowNewForm(false)} />
        </Modal>
      )}
      {showCounterPicker && (
        <Modal title="Crea deck da counter (Siege Log approvati)" onClose={() => setShowCounterPicker(false)}>
          <CounterToDeckPicker onSelect={createFromCounter} onCancel={() => setShowCounterPicker(false)} />
        </Modal>
      )}
      {editingDeck && (
        <Modal title="Modifica deck" onClose={() => setEditingDeck(null)} wide>
          <CounterForm
            isEdit
            noApprovalFlow
            submitLabel="Salva modifiche"
            initial={editingDeck}
            onSubmit={submitEditDeck}
            onCancel={() => setEditingDeck(null)}
          />
        </Modal>
      )}
      {confirmDelete && (
        <ConfirmModal
          message={`Eliminare il deck ${confirmDelete.units.slice(0, 3).map((u) => u.name).join(" / ")}? Non si può annullare.`}
          onConfirm={() => deleteDeck(confirmDelete.id)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
      {confirmBulkDelete && (
        <ConfirmModal
          message={`Eliminare ${selectedIds.size} deck selezionati? Non si può annullare.`}
          onConfirm={bulkDelete}
          onCancel={() => setConfirmBulkDelete(false)}
        />
      )}
      {addingAgainstTo && (
        <Modal title="Aggiungi difesa a Da usare contro" onClose={() => setAddingAgainstTo(null)}>
          <AgainstDefPicker onSelect={(monsters) => addAgainst(addingAgainstTo, monsters)} onCancel={() => setAddingAgainstTo(null)} />
        </Modal>
      )}
    </div>
  );
}
