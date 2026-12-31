"use client";
import { Suspense, useCallback, useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Header from "../../components/Header";
import LoadingScreen from "../../components/LoadingScreen";
import ConfirmModal from "../../components/ConfirmModal";
import Modal from "../../components/Modal";
import DefForm from "../../components/DefForm";
import CounterForm from "../../components/CounterForm";
import { CounterTagPicker, CounterTagSwitch } from "../../components/CounterTag";
import CounterTemplatePicker from "../../components/CounterTemplatePicker";
import MonsterCrest, { invalidateTwinCache, invalidateMonsterCache } from "../../components/MonsterCrest";
import MonsterPicker from "../../components/MonsterPicker";
import { gradeLabel, formatNickname, displayAuthorName, counterAuthorLabel, normalizeMonsterName } from "../../lib/textUtils";
import Sticker from "../../components/Sticker";

// Evento interno alla pagina: lo lancia il pulsante "Sincronizza bestiario"
// (tab Diagnostica) e lo ascolta la tabella delle coppie collab (tab Mostri),
// che così si ripopola da sola con i mostri appena scaricati.
const MONSTERS_SYNCED_EVENT = "hwhub:monsters-synced";

// Separa "Water Gandalf" in { element: "Water", base: "Gandalf" }. L'ordine
// è quello usato in game (Fuoco, Acqua, Vento, Luce, Buio), così le varianti
// di uno stesso mostro si leggono nella sequenza a cui si è abituati.
const ELEMENT_ORDER = ["Fire", "Water", "Wind", "Light", "Dark"];
function splitElement(fullName) {
  const idx = ELEMENT_ORDER.findIndex((e) => (fullName || "").startsWith(`${e} `));
  if (idx === -1) return { element: null, base: fullName || "", order: 99 };
  return { element: ELEMENT_ORDER[idx], base: fullName.slice(ELEMENT_ORDER[idx].length + 1), order: idx };
}

// Date formattate in modo IDENTICO sul server e nel browser.
// `toLocaleDateString`/`toLocaleString` usano lingua e fuso di CHI le esegue:
// il server ne ha uno, il browser un altro, e il testo usciva diverso ->
// React lo segnala (errori 418/423/425) e, nel caso del 423, butta via
// l'intera pagina renderizzata dal server per rifarla da capo nel browser,
// rallentando l'admin. Qui si formatta a mano in UTC: stesso risultato
// ovunque, sempre (14/08/2026, Flora).
const due = (n) => String(n).padStart(2, "0");
function dataIt(value) {
  if (!value) return "?";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "?";
  return `${due(d.getUTCDate())}/${due(d.getUTCMonth() + 1)}/${d.getUTCFullYear()}`;
}
function dataOraIt(value) {
  if (!value) return "?";
  const d = new Date(value);
  if (Number.isNaN(d.getTime())) return "?";
  return `${dataIt(value)}, ${due(d.getUTCHours())}:${due(d.getUTCMinutes())}`;
}

function Spinner() {
  return <span className="spinner" aria-hidden="true" />;
}

// useSearchParams() (usato più sotto, dentro PendingApprovalsSection) vuole
// un confine <Suspense> attorno, altrimenti la build fallisce in fase di
// generazione statica — per questo il contenuto vero è in un componente
// separato, avvolto qui sotto.
export default function AdminPage() {
  return (
    <Suspense fallback={null}>
      <AdminPageContent />
    </Suspense>
  );
}

function AdminPageContent() {
  const [user, setUser] = useState(null);
  const [tab, setTab] = useState("content");
  const router = useRouter();

  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => {
      if (!d.user) return router.push("/login");
      const allowed = ["admin", "reviewer"].includes(d.user.role) || d.user.canUploadRoster;
      if (!allowed) return router.push("/defs");
      setUser(d.user);
      setTab(d.user.role === "admin" ? "roster" : d.user.canUploadRoster ? "roster" : "content");
    });
  }, []);

  if (!user) return <LoadingScreen />;
  const isAdmin = user.role === "admin";
  // Chi ha il permesso "canUploadRoster" (di solito grado Vice in game) vede
  // il tab Roster anche senza essere Admin/Revisore — esattamente come
  // testato nella bozza: aggiorna il roster chiunque abbia il permesso.
  const canSeeRoster = isAdmin || user.canUploadRoster;
  const canManageContent = isAdmin || user.role === "reviewer";

  return (
    <div>
      <Header user={user} />
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 20px 60px" }}>
        <h1 className="f-display" style={{ fontSize: 24 }}>{isAdmin ? "Pannello Admin" : "Pannello Gestione"}</h1>
        <div style={{ display: "flex", gap: 8, margin: "18px 0", flexWrap: "wrap" }}>
          {canSeeRoster && (
            <button className={`btn ${tab === "roster" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("roster")}>Roster gilda</button>
          )}
          {isAdmin && (
            <button className={`btn ${tab === "users" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("users")}>Utenti & ruoli</button>
          )}
          <button className={`btn ${tab === "monsters" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("monsters")}>Mostri</button>
          {isAdmin && <button className={`btn ${tab === "import" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("import")}>Import Log ATK Siege</button>}
          {canManageContent && (
            <button className={`btn ${tab === "content" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("content")}>Gestione def/counter</button>
          )}
          {canManageContent && <button className={`btn ${tab === "siegeStats" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("siegeStats")}>Approvazioni Siege Log</button>}
          {isAdmin && <button className={`btn ${tab === "backup" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("backup")}>Backup</button>}
          {isAdmin && <button className={`btn ${tab === "diagnostica" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("diagnostica")}>Diagnostica</button>}
          {/* Solo Admin, come Backup e Diagnostica (27/09/2026, Flora): chi
              guarda davvero i Counter/Difese prima di giocare e chi no —
              nasce dal sospetto che alcuni si inventino i counter invece di
              controllare il sito. */}
          {isAdmin && <button className={`btn ${tab === "utilizzo" ? "btn-primary" : "btn-ghost"}`} onClick={() => setTab("utilizzo")}>Utilizzo</button>}
        </div>

        {tab === "roster" && canSeeRoster && <RosterTab isAdmin={isAdmin} />}
        {tab === "users" && isAdmin && <UsersTab />}
        {tab === "monsters" && <MonstersTab />}
        {tab === "content" && canManageContent && <ContentTab />}
        {/* L'import di Difese/Counter da file JSON (componente ImportTab)
            è stato rimosso il 14/08/2026 (Flora): serviva a popolare il sito
            dalla bozza iniziale, ormai fatto. I rari counter che arrivano da
            fuori si inseriscono a mano. Resta l'import dei log di Siege, che
            è il vero flusso di lavoro. */}
        {tab === "import" && isAdmin && <SiegeLogImportSection />}
        {tab === "siegeStats" && canManageContent && <SiegeStatsProposalsTab isAdmin={isAdmin} />}
        {tab === "backup" && isAdmin && <BackupTab />}
        {tab === "diagnostica" && isAdmin && <DiagnosticaTab />}
        {tab === "utilizzo" && isAdmin && <UsageTab />}
      </div>
    </div>
  );
}

function RosterTab({ isAdmin }) {
  const [roster, setRoster] = useState([]);
  const [notFound, setNotFound] = useState([]);
  const [unassigned, setUnassigned] = useState([]);
  const [selected, setSelected] = useState(new Set());
  const [renameChoice, setRenameChoice] = useState({}); // id -> nickname scelto nel menu
  const [renaming, setRenaming] = useState(null);
  const [confirmRemoval, setConfirmRemoval] = useState(false);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [loading, setLoading] = useState(false);

  function reload() {
    fetch("/api/admin/roster").then((r) => r.json()).then((d) => {
      setRoster(d.roster || []);
      setNotFound(d.notFound || []);
      setUnassigned(d.unassigned || []);
      setSelected(new Set());
    });
  }
  useEffect(reload, []);

  async function rename(candidateId) {
    const newNickname = renameChoice[candidateId];
    if (!newNickname) return;
    setRenaming(candidateId);
    const res = await fetch("/api/admin/roster/rename-member", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userId: candidateId, newNickname }),
    });
    const data = await res.json();
    setRenaming(null);
    if (!res.ok) return setError(data.error);
    setMsg(`Account associato al nuovo nickname "${data.nickname}".`);
    reload();
  }

  function handleFile(file) {
    setLoading(true);
    setError(""); setMsg("");
    const reader = new FileReader();
    reader.onload = async () => {
      let entries;
      try {
        const data = JSON.parse(reader.result);
        const members = data?.guild?.guild_members;
        if (!members) throw new Error("Non trovo guild.guild_members in questo file.");
        entries = Object.values(members).map((m) => ({ nickname: m.wizard_name, grade: m.grade, wizardId: m.wizard_id ?? null }));
      } catch (e) {
        setLoading(false);
        setError("File non valido: " + (e.message || e));
        return;
      }
      // Manda solo la lista estratta (nickname+grado), non il file intero:
      // molto più leggero e veloce di spedire 6+ MB di dati di gioco.
      const res = await fetch("/api/admin/roster", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ entries }),
      });
      const data = await res.json();
      setLoading(false);
      if (!res.ok) return setError(data.error);
      setMsg(
        `Roster aggiornato: ${data.count} membri.` +
        (data.notFound?.length ? ` ${data.notFound.length} account non combaciano più — nessuno eliminato in automatico, controlla la lista sotto.` : "")
      );
      reload();
    };
    reader.readAsText(file);
  }

  function toggle(id) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
  }

  async function confirmRemove() {
    setConfirmRemoval(false);
    const res = await fetch("/api/admin/roster/remove-members", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ userIds: Array.from(selected) }),
    });
    const data = await res.json();
    if (!res.ok) return setError(data.error);
    setMsg(`${data.removed} account eliminati.`);
    reload();
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="section-label">Carica JSON export (SWEX/SWProxy)</div>
        <label
          style={{
            display: "block", border: "1.5px dashed var(--border)", borderRadius: 8, padding: "18px 12px",
            textAlign: "center", cursor: "pointer", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-soft)",
          }}
        >
          {loading ? <><Spinner />Caricamento...</> : "📎 Clicca per selezionare il file .json"}
          <input type="file" accept="application/json" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
        </label>
        {error && <p style={{ color: "var(--red)", fontSize: 13, marginTop: 8 }}>{error}</p>}
        {msg && <p style={{ color: "var(--green)", fontSize: 13, marginTop: 8 }}>{msg}</p>}
        <p style={{ color: "var(--text-faint)", fontSize: 11, marginTop: 8 }}>Vengono estratti solo nickname e grado — nessun altro dato dell'export viene salvato.</p>
      </div>

      {notFound.length > 0 && (
        <div className="card" style={{ marginBottom: 18, borderColor: "var(--gold)" }}>
          <div className="section-label">⚠️ Account non trovati nell'ultimo roster ({notFound.length})</div>
          <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 10 }}>
            Questi nickname del sito non combaciano col roster appena caricato. Potrebbero aver lasciato la gilda,
            oppure aver solo cambiato nickname in gioco — se è così, associalo al nuovo nickname invece di eliminarlo
            (mantiene ruolo, permessi, ed è ancora l'autore di Difese/Counter già creati). Nessuno viene rimosso
            automaticamente.
          </p>
          {notFound.map((c) => (
            <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 10, fontSize: 13, padding: "6px 0", flexWrap: "wrap" }}>
              <label style={{ display: "flex", alignItems: "center", gap: 8, cursor: "pointer" }}>
                <input type="checkbox" checked={selected.has(c.id)} onChange={() => toggle(c.id)} />
                {c.nickname} — {gradeLabel(c.grade)} {c.email ? `(${c.email})` : ""}
              </label>
              {isAdmin && unassigned.length > 0 && (
                <>
                  <select
                    value={renameChoice[c.id] || ""}
                    onChange={(e) => setRenameChoice((prev) => ({ ...prev, [c.id]: e.target.value }))}
                    style={{ fontSize: 12.5 }}
                  >
                    <option value="">— associa a nuovo nickname —</option>
                    {unassigned.map((n) => <option key={n} value={n}>{n}</option>)}
                  </select>
                  <button className="btn btn-gold" disabled={!renameChoice[c.id] || renaming === c.id} onClick={() => rename(c.id)}>
                    {renaming === c.id && <Spinner />}Associa
                  </button>
                </>
              )}
            </div>
          ))}
          {isAdmin && (
            <button
              className="btn btn-danger"
              style={{ marginTop: 10 }}
              disabled={selected.size === 0}
              onClick={() => setConfirmRemoval(true)}
            >
              🗑 Elimina {selected.size || ""} selezionati
            </button>
          )}
        </div>
      )}

      <div className="section-label">Roster attuale ({roster.length})</div>
      {roster.map((r, i) => <div key={i} style={{ fontSize: 13, padding: "4px 0", borderBottom: "1px solid var(--border-soft)" }}>{r.nickname} — {gradeLabel(r.grade)}</div>)}

      {confirmRemoval && (
        <ConfirmModal
          message={`Eliminare ${selected.size} account selezionati? Le Difese/Counter che hanno creato restano intatte, ma l'accesso al sito viene revocato. Non si può annullare.`}
          confirmLabel="Elimina"
          onConfirm={confirmRemove}
          onCancel={() => setConfirmRemoval(false)}
        />
      )}
    </div>
  );
}

function UsersTab() {
  const [users, setUsers] = useState([]);
  const [confirmDelete, setConfirmDelete] = useState(null);
  const [emailMsg, setEmailMsg] = useState("");
  useEffect(() => { fetch("/api/admin/users").then((r) => r.json()).then((d) => setUsers(d.users || [])); }, []);

  async function updateUser(id, patch) {
    const res = await fetch(`/api/admin/users/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(patch) });
    const data = await res.json();
    if (res.ok) setUsers((prev) => prev.map((u) => (u.id === id ? data.user : u)));
    if (data.emailResult) {
      setEmailMsg(data.emailResult.ok ? "✅ Email di benvenuto inviata." : `❌ Email NON inviata: ${data.emailResult.error}`);
    }
  }

  async function deleteUser(id) {
    const res = await fetch(`/api/admin/users/${id}`, { method: "DELETE" });
    const data = await res.json();
    setUsers((prev) => prev.filter((u) => u.id !== id));
    setConfirmDelete(null);
    if (data.emailResult) {
      setEmailMsg(data.emailResult.ok ? "✅ Email di rifiuto inviata." : `❌ Email NON inviata: ${data.emailResult.error}`);
    }
  }

  return (
    <div>
      {emailMsg && <p style={{ fontSize: 12.5, marginBottom: 10 }}>{emailMsg}</p>}
      {(() => {
        const finders = users.filter((u) => u.konamiFoundAt).sort((a, b) => a.konamiFoundAt - b.konamiFoundAt);
        if (!finders.length) return null;
        return (
          <div className="card" style={{ marginBottom: 16, borderColor: "var(--gold)" }}>
            <div className="f-mono" style={{ fontSize: 10.5, color: "var(--gold)", textTransform: "uppercase", marginBottom: 6 }}>
              🕹️ Ha trovato il Konami code
            </div>
            {finders.map((u, i) => (
              <div key={u.id} style={{ fontSize: 12.5, color: "var(--text-muted)" }}>
                {i === 0 && "🥇 "}{u.nickname} — {dataIt(u.konamiFoundAt)}
              </div>
            ))}
          </div>
        );
      })()}
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead>
          <tr style={{ background: "var(--bg-soft)" }}>
            <th style={{ textAlign: "left", padding: 8 }}>Nickname</th>
            <th style={{ textAlign: "left", padding: 8 }}>Email</th>
            <th style={{ textAlign: "left", padding: 8 }}>Grado</th>
            <th style={{ textAlign: "left", padding: 8 }}>Stato</th>
            <th style={{ textAlign: "left", padding: 8 }}>Ruolo</th>
            <th style={{ textAlign: "left", padding: 8 }}>Roster</th>
            <th style={{ textAlign: "left", padding: 8 }}>Builder</th>
            <th style={{ textAlign: "left", padding: 8 }}></th>
          </tr>
        </thead>
        <tbody>
          {users.map((u) => (
            <tr key={u.id} style={{ borderTop: "1px solid var(--border-soft)" }}>
              <td style={{ padding: 8 }}>{formatNickname(u.nickname, u.role === "admin" || u.role === "reviewer")}</td>
              <td style={{ padding: 8, fontSize: 12.5, wordBreak: "break-all" }}>
                {u.email ? (
                  <>
                    {u.email}
                    {u.emailLookupOk === false && (
                      <span title="Questa email non è collegata all'account: login e recupero password con questa email NON funzionano." style={{ color: "var(--red)", marginLeft: 6, cursor: "help" }}>⚠</span>
                    )}
                  </>
                ) : (
                  <span style={{ color: "var(--red)" }}>nessuna email</span>
                )}
              </td>
              <td style={{ padding: 8 }}>{gradeLabel(u.grade)}</td>
              <td style={{ padding: 8 }}><span className={`badge ${u.status === "approved" ? "badge-approved" : "badge-pending"}`}>{u.status}</span></td>
              <td style={{ padding: 8 }}>
                <select value={u.role} onChange={(e) => updateUser(u.id, { role: e.target.value })}>
                  <option value="pending">In attesa</option>
                  <option value="member">Membro</option>
                  <option value="reviewer">Revisore Counters</option>
                  <option value="siege_leader">Siege Leader</option>
                  <option value="academy">Accademia</option>
                  <option value="admin">Admin</option>
                </select>
              </td>
              <td style={{ padding: 8 }}>
                <input type="checkbox" checked={u.canUploadRoster} onChange={(e) => updateUser(u.id, { canUploadRoster: e.target.checked })} />
              </td>
              <td style={{ padding: 8 }}>
                <input type="checkbox" checked={u.isDeckBuilder || false} onChange={(e) => updateUser(u.id, { isDeckBuilder: e.target.checked })} />
              </td>
              <td style={{ padding: 8 }}>
                {u.role !== "admin" && (
                  <button className="btn btn-danger" onClick={() => setConfirmDelete(u)}>
                    {u.status === "pending" ? "✕ Rifiuta" : "🗑 Rimuovi"}
                  </button>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      {confirmDelete && (
        <ConfirmModal
          message={
            confirmDelete.status === "pending"
              ? `Rifiutare la richiesta di "${confirmDelete.nickname}"? Riceverà una mail di rifiuto. Non si può annullare.`
              : `Rimuovere l'account di "${confirmDelete.nickname}"? Le sue Difese/Counter restano. Non si può annullare.`
          }
          confirmLabel={confirmDelete.status === "pending" ? "Rifiuta" : "Rimuovi"}
          onConfirm={() => deleteUser(confirmDelete.id)}
          onCancel={() => setConfirmDelete(null)}
        />
      )}
    </div>
  );
}

// Chi usa davvero il sito prima di giocare, e chi no (27/09/2026, Flora):
// nasce dal sospetto che alcuni si inventino i counter invece di
// controllarli. Traccia solo due cose — login e apertura di una scheda
// Difesa/Counter — a partire da OGGI: non esiste storico da prima, quindi
// chi non ha ancora fatto nulla mostra "mai" finché non torna sul sito.
// Ordinata con chi ha aperto un counter da MENO tempo in cima: è la lista
// di chi controllare per primo.
function UsageTab() {
  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => {
    fetch("/api/admin/users").then((r) => r.json()).then((d) => {
      setUsers(d.users || []);
      setLoading(false);
    });
  }, []);

  // Chi non ha MAI aperto un counter (counterViewCount assente) va sempre
  // in cima: è esattamente chi si vuole scovare per primo, prima ancora di
  // chi lo apre di rado.
  const sorted = [...users].sort((a, b) => (a.lastCounterViewAt || 0) - (b.lastCounterViewAt || 0));

  return (
    <div>
      <p style={{ fontSize: 12.5, color: "var(--text-faint)", marginBottom: 14 }}>
        Solo Admin. Traccia da oggi (27/09/2026): login e apertura di una scheda Difesa/Counter, ripetizioni comprese.
        Chi non ha ancora aperto nulla resta "mai" finché non torna sul sito.
      </p>
      {loading ? (
        <p style={{ color: "var(--text-faint)" }}>Caricamento...</p>
      ) : (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
          <thead>
            <tr style={{ background: "var(--bg-soft)" }}>
              <th style={{ textAlign: "left", padding: 8 }}>Nickname</th>
              <th style={{ textAlign: "left", padding: 8 }}>Ultimo accesso</th>
              <th style={{ textAlign: "left", padding: 8 }}>Login totali</th>
              <th style={{ textAlign: "left", padding: 8 }}>Ultima scheda Counter</th>
              <th style={{ textAlign: "left", padding: 8 }}>Counter aperti</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((u) => (
              <tr key={u.id} style={{ borderTop: "1px solid var(--border-soft)" }}>
                <td style={{ padding: 8 }}>{formatNickname(u.nickname, u.role === "admin" || u.role === "reviewer")}</td>
                <td style={{ padding: 8, color: u.lastLoginAt ? "var(--text)" : "var(--text-faint)" }}>
                  {u.lastLoginAt ? dataOraIt(u.lastLoginAt) : "mai"}
                </td>
                <td style={{ padding: 8 }}>{u.loginCount || 0}</td>
                <td style={{ padding: 8, color: u.lastCounterViewAt ? "var(--text)" : "var(--red)" }}>
                  {u.lastCounterViewAt ? dataOraIt(u.lastCounterViewAt) : "mai"}
                </td>
                <td style={{ padding: 8 }}>{u.counterViewCount || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <SpeedTunerUsage />
    </div>
  );
}

// Utilizzo dello Speed Tuner (Flora, 24/12/2026): ultimi 30 giorni, membri
// loggati con nome e numero, esterni solo numeri.
// Controllo skill dello Speed Tuner (Flora, 26/12/2026): frasi delle skill
// che parlano di barra/speed/stun e cosa ha capito il tool. Si aggiorna a
// ogni "Sincronizza bestiario".
const AUDIT_LABEL = { warn: "⚠ Non capite", nosim: "Capite ma non simulabili", cond: "In ADVANCED (a mano)" };
const AUDIT_COLOR = { warn: "var(--ember)", nosim: "#c9b6ff", cond: "var(--gold)" };
// Pulizia dei nomi "(ID x)" doppioni nei dati salvati (Flora, 29/12/2026).
function IdCleanup() {
  const [busy, setBusy] = useState(false);
  const [r, setR] = useState(null);
  const [err, setErr] = useState("");
  async function run(action) {
    setBusy(true); setErr("");
    let cursor = "0", undoId = null;
    const tot = { scanned: 0, changed: 0, renamed: 0, conflicts: [], examples: [] };
    try {
      for (let i = 0; i < 30; i++) {
        const res = await fetch("/api/admin/id-cleanup", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action, cursor, undoId }) });
        const d = await res.json();
        if (!res.ok || d.error) throw new Error(d.error || "Errore");
        if (action === "undo") { setR({ undo: d }); setBusy(false); return; }
        if (d.noPairs) { setR({ noPairs: true }); setBusy(false); return; }
        tot.scanned += d.scanned; tot.changed += d.changed; tot.renamed += d.renamed;
        tot.conflicts.push(...(d.conflicts || [])); if (tot.examples.length < 12) tot.examples.push(...d.examples.slice(0, 12 - tot.examples.length));
        undoId = d.undoId || undoId; cursor = d.cursor;
        if (d.done) break;
      }
      setR({ action, ...tot });
    } catch (e) { setErr(String(e.message || e)); }
    setBusy(false);
  }
  return (
    <div style={{ marginTop: 28 }}>
      <h3 style={{ marginBottom: 6 }}>Pulisci i nomi con "(ID …)"</h3>
      <p style={{ fontSize: 12.5, color: "var(--text-faint)", marginBottom: 10 }}>
        Nei dati salvati (difese, counter, deck, statistiche Siege) sostituisce i doppioni "Nome (ID x)" che sono lo stesso mostro col nome pulito.
        I mostri con skill diverse non si toccano. Prima premi "Controlla"; la pulizia si può annullare. Serve una "Sincronizza bestiario" fatta dopo il 29/12.
      </p>
      <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => run("check")}>{busy && <Spinner />}Controlla</button>
        <button type="button" className="btn btn-primary" disabled={busy || !r || r.action !== "check" || !r.changed} onClick={() => { if (confirm(`Pulisco ${r.changed} chiavi?`)) run("apply"); }}>Pulisci</button>
        <button type="button" className="btn btn-ghost" disabled={busy} onClick={() => { if (confirm("Rimetto tutto com'era prima dell'ultima pulizia?")) run("undo"); }}>Annulla ultima pulizia</button>
      </div>
      {err && <p style={{ color: "var(--red)", fontSize: 12.5, marginTop: 8 }}>{err}</p>}
      {r?.noPairs && <p style={{ fontSize: 12.5, marginTop: 8 }}>Nessun doppione trovato: lancia prima "Sincronizza bestiario".</p>}
      {r?.undo && <p style={{ fontSize: 12.5, marginTop: 8 }}>{r.undo.ok ? `Ripristinate ${r.undo.restored} chiavi.` : r.undo.error}</p>}
      {r && !r.noPairs && !r.undo && (
        <div style={{ fontSize: 12.5, marginTop: 8 }}>
          <p>{r.action === "apply" ? "Fatto: " : "Da pulire: "}<b>{r.changed}</b> chiavi su {r.scanned} ({r.renamed} da rinominare){r.conflicts.length ? ` · ${r.conflicts.length} non rinominate perché il nome pulito esiste già` : ""}.</p>
          {r.examples.length > 0 && <ul style={{ margin: "6px 0 0 16px", color: "var(--text-faint)" }}>{r.examples.map((x, i) => <li key={i} className="f-mono" style={{ fontSize: 11 }}>{x.key}{x.newKey ? ` → ${x.newKey}` : ""}</li>)}</ul>}
        </div>
      )}
    </div>
  );
}

function SkillAudit() {
  const [d, setD] = useState(null);
  const [tab, setTab] = useState("warn");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [openFix, setOpenFix] = useState(false);
  useEffect(() => { fetch("/api/admin/skill-audit").then((r) => r.json()).then(setD).catch(() => setD({ list: [] })); }, []);
  if (!d) return <p style={{ color: "var(--text-faint)" }}>Caricamento controllo skill...</p>;
  const c = d.counts;
  const list = (d.list || []).filter((m) => m.w === tab || (tab === "nosim" && m.s.some((x) => x.s === "nosim")) || (tab === "cond" && m.s.some((x) => x.s === "cond")) || (tab === "warn" && m.s.some((x) => x.s === "warn")))
    .filter((m) => !q || m.n.toLowerCase().includes(q.toLowerCase()) || m.s.some((x) => x.t.toLowerCase().includes(q.toLowerCase())));
  return (
    <div style={{ marginTop: 28 }}>
      <h3 style={{ marginBottom: 6 }}>Speed Tuner — controllo skill</h3>
      <p style={{ fontSize: 12.5, color: "var(--text-faint)", marginBottom: 10 }}>
        Per ogni mostro, le frasi delle skill che parlano di barra, speed o stun e cosa ha capito il tool. Si aggiorna a ogni "Sincronizza bestiario".
        {d.at ? ` Ultimo controllo: ${dataOraIt(new Date(d.at).toISOString())}.` : ""}
      </p>
      {!c ? <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Ancora nessun controllo: lancia "Sincronizza bestiario".</p> : (
        <>
          {d.check && (
            <div style={{ background: "var(--bg-soft)", border: `1px solid ${d.check.toFix.length ? "#e5534b" : "#3fae7d"}`, borderRadius: 8, padding: "10px 12px", marginBottom: 12, fontSize: 13 }}>
              <div style={{ fontWeight: 700, color: d.check.toFix.length ? "#e5534b" : "#3fae7d" }}>
                {d.check.toFix.length ? `Da sistemare: ${d.check.toFix.length} mostri su ${d.check.checked}` : `Tutti i ${d.check.checked} mostri a posto: la timeline fa quello che dice la skill`}
              </div>
              <div style={{ color: "var(--text-faint)", fontSize: 12, marginTop: 4 }}>Ogni mostro viene provato in una battaglia finta e confrontato col testo della skill: chi riceve barra, speed buff, pushback, slow, stun, immunità.</div>
              {d.check.toFix.length > 0 && <button type="button" className="btn btn-ghost" style={{ marginTop: 8 }} onClick={() => setOpenFix((v) => !v)}>{openFix ? "Chiudi" : "Vedi quali"}</button>}
              {openFix && d.check.toFix.map((m) => (
                <div key={m.n} style={{ marginTop: 10, fontSize: 12.5 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700 }}>{m.i && <img src={m.i} alt="" width={24} height={24} style={{ borderRadius: 4 }} />}{m.n}</div>
                  {m.x.map((x, i) => <div key={i} style={{ marginTop: 3 }}><b>{x.t}</b>: {x.c}{x.x ? ` (${x.x})` : ""}{x.text && <span style={{ color: "var(--text-faint)" }}> “{x.text}”</span>}</div>)}
                </div>
              ))}
            </div>
          )}
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <div style={{ background: "var(--bg-soft)", borderRadius: 8, padding: "6px 10px" }}><div style={{ fontSize: 11, color: "var(--text-faint)" }}>✓ Simulate dal tool</div><div style={{ fontSize: 18, fontWeight: 700 }}>{c.ok}</div></div>
            {["warn", "nosim", "cond"].map((k) => (
              <button key={k} type="button" onClick={() => setTab(k)} style={{ background: tab === k ? "var(--bg-card)" : "var(--bg-soft)", border: `1px solid ${tab === k ? AUDIT_COLOR[k] : "transparent"}`, borderRadius: 8, padding: "6px 10px", textAlign: "left", cursor: "pointer", color: "inherit" }}>
                <div style={{ fontSize: 11, color: AUDIT_COLOR[k] }}>{AUDIT_LABEL[k]}</div><div style={{ fontSize: 18, fontWeight: 700 }}>{c[k]}</div>
              </button>
            ))}
          </div>
          <div style={{ display: "flex", gap: 8, flexWrap: "wrap", marginBottom: 10 }}>
            <button type="button" className="btn btn-ghost" onClick={() => setOpen((v) => !v)}>{open ? "Chiudi lista" : "Apri lista"}</button>
            <button type="button" className="btn btn-ghost" onClick={() => { const b = new Blob([JSON.stringify(d, null, 1)], { type: "application/json" }); const a = document.createElement("a"); a.href = URL.createObjectURL(b); a.download = "controllo-skill.json"; a.click(); }}>⬇ Scarica (.json)</button>
            <a className="btn btn-ghost" href="/api/admin/skill-audit?full=1" download="skill-tutti-i-mostri.json">⬇ Skill di tutti i mostri (.json)</a>
          </div>
          {open && <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Cerca mostro o parola della skill…" style={{ width: "100%", maxWidth: 360, marginBottom: 10 }} />}
          {open && <div style={{ display: "grid", gap: 8 }}>
            {list.slice(0, 300).map((m) => (
              <div key={m.n} style={{ background: "var(--bg-soft)", borderRadius: 8, padding: "8px 10px", fontSize: 12.5 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, fontWeight: 700, marginBottom: 4 }}>
                  {m.i && <img src={m.i} alt="" width={24} height={24} style={{ borderRadius: 4 }} />}{m.n}
                </div>
                {m.s.filter((x) => x.s === tab || tab === "warn" && x.s === "warn").map((x, i) => (
                  <div key={i} style={{ marginTop: 3 }}>
                    <span style={{ color: "var(--text-faint)" }}>“{x.t}”</span>{" "}
                    <span style={{ color: AUDIT_COLOR[x.s], fontWeight: 600 }}>→ {x.k.length ? x.k.join(" · ") : "non capita"}</span>
                  </div>
                ))}
              </div>
            ))}
            {!list.length && <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Niente in questa lista.</p>}
            {list.length > 300 && <p style={{ color: "var(--text-faint)", fontSize: 12 }}>Mostrati i primi 300 di {list.length}: usa la ricerca.</p>}
          </div>}
        </>
      )}
    </div>
  );
}

function SpeedTunerUsage() {
  const [d, setD] = useState(null);
  useEffect(() => { fetch("/api/admin/speed-tuner-stats").then((r) => r.json()).then(setD).catch(() => setD({ rows: [], members: [] })); }, []);
  if (!d) return <p style={{ color: "var(--text-faint)" }}>Caricamento Speed Tuner...</p>;
  const rows = d.rows || [];
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
  const th = { textAlign: "left", padding: 6 };
  const td = { padding: 6 };
  return (
    <div style={{ marginTop: 28 }}>
      <h3 style={{ marginBottom: 6 }}>Speed Tuner — ultimi 30 giorni</h3>
      <p style={{ fontSize: 12.5, color: "var(--text-faint)", marginBottom: 10 }}>
        Traccia dal 24/12/2026. "Aperture" = volte che la pagina è stata aperta; "unici" = persone diverse nel giorno.
        Esterni = senza login (Accademia, chi ha il link): solo numeri, nessun dato personale.
      </p>
      <div style={{ display: "flex", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
        {[["Aperture membri", sum((r) => r.opensIn)], ["Aperture esterni", sum((r) => r.opensExt)], ["Siege", sum((r) => r.modes.siege)], ["Arena", sum((r) => r.modes.arena)], ["Dungeon", sum((r) => r.modes.dungeon)]].map(([l, v]) => (
          <div key={l} style={{ background: "var(--bg-soft)", borderRadius: 8, padding: "8px 12px", minWidth: 110 }}>
            <div style={{ fontSize: 11.5, color: "var(--text-faint)" }}>{l}</div>
            <div style={{ fontSize: 20, fontWeight: 700 }}>{v}</div>
          </div>
        ))}
      </div>
      <h4 style={{ margin: "6px 0" }}>Membri che lo usano</h4>
      {d.members?.length ? (
        <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13, marginBottom: 16 }}>
          <thead><tr style={{ background: "var(--bg-soft)" }}><th style={th}>Nickname</th><th style={th}>Aperture totali</th><th style={th}>Ultima volta</th></tr></thead>
          <tbody>{d.members.map((m) => (
            <tr key={m.nickname} style={{ borderTop: "1px solid var(--border-soft)" }}>
              <td style={td}>{m.nickname}</td><td style={td}>{m.total}</td><td style={td}>{m.lastAt ? dataOraIt(m.lastAt) : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Ancora nessun membro.</p>}
      <h4 style={{ margin: "6px 0" }}>Giorno per giorno</h4>
      <table style={{ width: "100%", borderCollapse: "collapse", fontSize: 13 }}>
        <thead><tr style={{ background: "var(--bg-soft)" }}>
          <th style={th}>Giorno</th><th style={th}>Membri (aperture / unici)</th><th style={th}>Esterni (aperture / unici)</th><th style={th}>Siege / Arena / Dungeon</th><th style={th}>Chi</th>
        </tr></thead>
        <tbody>{rows.filter((r) => r.opensIn || r.opensExt).map((r) => (
          <tr key={r.day} style={{ borderTop: "1px solid var(--border-soft)" }}>
            <td style={td}>{r.day.split("-").reverse().join("/")}</td>
            <td style={td}>{r.opensIn} / {r.uniqIn}</td>
            <td style={td}>{r.opensExt} / {r.uniqExt}</td>
            <td style={td}>{r.modes.siege} / {r.modes.arena} / {r.modes.dungeon}</td>
            <td style={{ ...td, color: "var(--text-muted)" }}>{Object.entries(r.who).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function MonstersTab() {
  const [manual, setManual] = useState([]);
  const [name, setName] = useState("");
  const [iconUrl, setIconUrl] = useState("");
  const [syncingMon, setSyncingMon] = useState(false);
  const [syncMonMsg, setSyncMonMsg] = useState("");
  const [syncNewMonsters, setSyncNewMonsters] = useState([]);
  const [lookupId, setLookupId] = useState("");
  const [lookingUp, setLookingUp] = useState(false);
  const [lookupResult, setLookupResult] = useState(null);

  useEffect(() => { fetch("/api/admin/monsters?manualOnly=1").then((r) => r.json()).then((d) => setManual(d.manual || [])); }, []);

  async function add() {
    const res = await fetch("/api/admin/monsters", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, iconUrl }) });
    const data = await res.json();
    if (res.ok) { setManual(data.manual); setName(""); setIconUrl(""); }
  }
  async function remove(n) {
    const res = await fetch("/api/admin/monsters", { method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name: n }) });
    const data = await res.json();
    if (res.ok) setManual(data.manual);
  }

  // Spostati qui dentro l'08/08/2026 (Flora): prima "Sincronizza bestiario"
  // stava in Diagnostica mentre "Controlla doppioni collab" stava qui —
  // due tab diverse per due cose strettamente collegate (serve un resync
  // subito dopo aver confermato un'esclusione). Ora tutto quello che
  // riguarda il bestiario vive in un solo posto.
  async function syncMonsters() {
    setSyncingMon(true);
    setSyncMonMsg("");
    // Se il server va in timeout risponde con una pagina d'errore (non JSON):
    // prima res.json() esplodeva e la rotellina girava per sempre (Flora,
    // 21/12/2026). Ora si ferma e lo dice.
    let res = null, data = {};
    try {
      res = await fetch("/api/admin/maintenance", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "sync_monsters" }),
      });
      data = await res.json().catch(() => ({ error: `Il server non ha finito in tempo (errore ${res.status}). Riprova: la parte già fatta resta salvata.` }));
    } catch {
      data = { error: "Connessione interrotta durante la sincronizzazione. Riprova." };
    }
    setSyncingMon(false);
    if (!res) { setSyncMonMsg(data.error); return; }
    setSyncMonMsg(res.ok ? `Bestiario aggiornato: ${data.count} mostri sincronizzati da swarfarm.${data.doppioniSistemati?.length ? ` Doppioni sistemati da soli: ${data.doppioniSistemati.length}.` : ""}${data.collabAuto?.added ? ` Collab nuovi abbinati: ${data.collabAuto.added}.` : ""}` : data.error);
    setSyncNewMonsters(res.ok ? (data.newSinceLastSync || []) : []);
    if (res.ok) {
      invalidateMonsterCache();
      invalidateTwinCache();
      window.dispatchEvent(new Event(MONSTERS_SYNCED_EVENT));
    }
  }

  async function doLookup() {
    setLookingUp(true);
    setLookupResult(null);
    const res = await fetch(`/api/admin/monsters/lookup?id=${lookupId}`);
    const data = await res.json();
    setLookingUp(false);
    setLookupResult(res.ok ? data : { error: data.error });
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 10 }}>
        <button className="btn btn-primary" disabled={syncingMon} onClick={syncMonsters}>
          {syncingMon && <Spinner />}🔃 Sincronizza bestiario da swarfarm
        </button>
        {syncingMon && <Sticker name="letto" size={90} alt="" style={{ marginLeft: 10, verticalAlign: "middle" }} />}
        <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 8 }}>
          Scarica l&apos;elenco aggiornato dei mostri (nomi, icone, accuracy base). Lancialo quando escono mostri
          nuovi o dopo un collab, altrimenti i nomi nuovi non vengono riconosciuti nei log.
        </p>
        {syncMonMsg && <p style={{ fontSize: 12.5, color: "var(--green)", marginTop: 8 }}>{syncMonMsg}</p>}
        {/* Controllo skill dello Speed Tuner qui, accanto alla sync (Flora, 29/12/2026). */}
        <SkillAudit key={syncMonMsg || "audit"} />
        <IdCleanup />
        {syncNewMonsters.length > 0 && (
          <div style={{ marginTop: 8, display: "flex", alignItems: "flex-start", gap: 8 }}>
            <Sticker name="saltella" size={52} style={{ flexShrink: 0 }} />
            <div>
            <div className="f-mono" style={{ fontSize: 10.5, color: "var(--gold)", marginBottom: 4 }}>
              NUOVI RISPETTO ALL&apos;ULTIMO SYNC ({syncNewMonsters.length}) — dagli un'occhiata, potrebbero essere un collab
            </div>
            <p style={{ fontSize: 12, color: "var(--text-muted)" }}>
              {syncNewMonsters.map((m) => m.name).join(", ")}
            </p>
            </div>
          </div>
        )}
      </div>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 8 }}>
          🔍 CERCA UN ID MOSTRO SU SWARFARM (in diretta, senza aspettare un sync)
        </div>
        <div style={{ display: "flex", gap: 8 }}>
          <input
            value={lookupId} onChange={(e) => setLookupId(e.target.value.replace(/\D/g, ""))}
            placeholder="es. 14034" style={{ width: 140 }}
            onKeyDown={(e) => e.key === "Enter" && doLookup()}
          />
          <button className="btn btn-ghost" disabled={lookingUp || !lookupId} onClick={doLookup}>
            {lookingUp && <Spinner />}Cerca
          </button>
        </div>
        <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 8 }}>
          Utile quando un ID resta &quot;Sconosciuto&quot; e vuoi sapere subito di che mostro si tratta, senza
          dover rifare un resync completo.
        </p>
        {lookupResult && (
          <div style={{ marginTop: 8, padding: "8px 10px", background: "var(--bg-soft)", borderRadius: 6, fontSize: 12.5 }}>
            {lookupResult.error ? (
              <span style={{ color: "var(--red)" }}>{lookupResult.error}</span>
            ) : !lookupResult.found ? (
              <span style={{ color: "var(--text-faint)" }}>Nessun mostro trovato con questo ID su swarfarm.</span>
            ) : (
              <span>
                ID {lookupResult.com2usId} = <strong>{lookupResult.name}</strong> ({lookupResult.element}, {lookupResult.archetype})
              </span>
            )}
          </div>
        )}
      </div>

      <div className="card" style={{ marginBottom: 18 }}>
        <div className="section-label">Aggiungi mostro a mano</div>
        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, marginBottom: 10 }}>
          <input placeholder="Nome mostro" value={name} onChange={(e) => setName(e.target.value)} />
          <input placeholder="URL icona (facoltativo)" value={iconUrl} onChange={(e) => setIconUrl(e.target.value)} />
        </div>
        <button className="btn btn-primary" onClick={add} disabled={!name.trim()}>+ Aggiungi</button>
        <p style={{ color: "var(--text-faint)", fontSize: 11, marginTop: 8 }}>
          Usalo per mostri appena usciti in game non ancora sincronizzati da swarfarm, o per alias di nomignoli di gilda.
        </p>
      </div>
      {manual.map((m) => (
        <div key={m.name} className="card" style={{ display: "flex", justifyContent: "space-between", marginBottom: 8 }}>
          <span>{m.name}</span>
          <button className="btn btn-danger" onClick={() => remove(m.name)}>Rimuovi</button>
        </div>
      ))}

      <AliasUploadCard />
      <DuplicateCollabCard />
      <TwinPairsCard />
    </div>
  );
}

// Coppie collab <-> versione normale: due mostri diversi in game (nome, id e
// aspetto) ma con kit e stat base identici. Registrandoli qui, il sito li
// tratta come UN solo mostro — così un counter giocato con la versione
// collab e uno con la versione normale finiscono nello stesso counter invece
// di duplicarsi, e le statistiche si sommano.
// Scanner "doppioni" (07/08/2026, Flora): quando due mostri diversi hanno
// lo STESSO nome+elemento su swarfarm senza essere una vera 2A, il sync li
// disambigua con "(ID xxxxx)" — MAI a caso su chi tiene il nome pulito
// (vedi sync/route.js). Questo tool controlla "obtainable" su entrambi i
// gemelli di ogni coppia già disambiguata e segnala solo quelle sospette
// (il nome pulito sembra quello sbagliato) — SOLO LETTURA finché non premi
// "Conferma ed escludi" su una riga specifica, una alla volta.
function DuplicateCollabCard() {
  const [candidates, setCandidates] = useState(null); // null = non ancora controllato
  const [checking, setChecking] = useState(false);
  const [excluding, setExcluding] = useState(null);
  const [excluded, setExcluded] = useState(new Set());
  const [bulkExcluding, setBulkExcluding] = useState(false);
  const [excludedIds, setExcludedIds] = useState(null);
  const [loadingExcludedIds, setLoadingExcludedIds] = useState(false);
  const [excludedIdsError, setExcludedIdsError] = useState("");
  const [removingId, setRemovingId] = useState(null);
  const [removeInput, setRemoveInput] = useState("");

  async function loadExcludedIds() {
    setLoadingExcludedIds(true);
    setExcludedIdsError("");
    try {
      const res = await fetch("/api/admin/monsters/excluded-ids");
      const data = await res.json();
      if (res.ok) setExcludedIds(data.ids);
      else setExcludedIdsError(data.error || `Errore ${res.status}`);
    } catch (err) {
      setExcludedIdsError(`Richiesta fallita: ${String(err.message || err)}`);
    } finally {
      setLoadingExcludedIds(false);
    }
  }

  async function removeExclusion(id) {
    setRemovingId(id);
    setExcludedIdsError("");
    try {
      const res = await fetch("/api/admin/monsters/exclude-id", {
        method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ com2usId: id }),
      });
      const data = await res.json();
      if (res.ok) loadExcludedIds();
      else setExcludedIdsError(data.error || `Errore ${res.status}`);
    } catch (err) {
      setExcludedIdsError(`Richiesta fallita: ${String(err.message || err)}`);
    } finally {
      setRemovingId(null);
    }
  }

  async function check() {
    setChecking(true);
    const res = await fetch("/api/admin/monsters/check-duplicates");
    const data = await res.json();
    setChecking(false);
    if (res.ok) setCandidates(data.candidates);
  }

  async function exclude(id) {
    setExcluding(id);
    const res = await fetch("/api/admin/monsters/exclude-id", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ com2usId: id }),
    });
    setExcluding(null);
    if (res.ok) setExcluded((prev) => new Set([...prev, id]));
  }

  // Conferma in blocco SOLO quelle "sembra invertito" (dati chiari,
  // stesso identico pattern già verificato a mano più volte oggi — Ifrit,
  // Tesarion, Übel). Quelle "non chiaro" restano fuori apposta, quelle
  // vanno guardate una per una, non è sicuro decidere da un bulk.
  async function bulkExcludeSuspicious() {
    const toExclude = (candidates || []).filter((c) => c.suspicious && !excluded.has(c.cleanId));
    if (!toExclude.length) return;
    setBulkExcluding(true);
    for (const c of toExclude) {
      const res = await fetch("/api/admin/monsters/exclude-id", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ com2usId: c.cleanId }),
      });
      if (res.ok) setExcluded((prev) => new Set([...prev, c.cleanId]));
    }
    setBulkExcluding(false);
  }

  return (
    <div className="card" style={{ marginBottom: 18 }}>
      <div className="section-label">Controlla doppioni collab</div>
      <p style={{ color: "var(--text-faint)", fontSize: 11.5, marginBottom: 10 }}>
        Cerca tra i mostri già disambiguati ("Nome (ID xxxxx)") quelli dove il nome pulito sembra tenuto dal
        mostro SBAGLIATO (non ottenibile) invece di quello vero. Sola lettura finché non confermi riga per riga —
        nessuna esclusione applicata da sola. Dopo aver confermato, serve un resync bestiario perché l'effetto
        compaia sul sito.
      </p>
      <button className="btn btn-gold" onClick={check} disabled={checking}>
        {checking && <Spinner />}🔍 Controlla ora
      </button>
      {candidates && candidates.some((c) => c.suspicious && !excluded.has(c.cleanId)) && (
        <button className="btn btn-danger" style={{ marginLeft: 8 }} onClick={bulkExcludeSuspicious} disabled={bulkExcluding}>
          {bulkExcluding && <Spinner />}
          ⚠️ Conferma tutti i "sembra invertito" ({candidates.filter((c) => c.suspicious && !excluded.has(c.cleanId)).length})
        </button>
      )}
      {candidates && candidates.length === 0 && (
        <p style={{ color: "var(--green)", fontSize: 12.5, marginTop: 10 }}>Nessun doppione disambiguato trovato al momento.</p>
      )}
      {candidates && candidates.length > 0 && (
        <div style={{ marginTop: 12, display: "flex", flexDirection: "column", gap: 8 }}>
          {candidates.map((c) => (
            <div key={c.dupId} className="card" style={{ borderColor: c.suspicious ? "var(--red)" : "var(--border-soft)" }}>
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 4 }}>{c.baseName}</div>
              <div className="f-mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 4 }}>
                Nome pulito (ID {c.cleanId}): obtainable = {c.cleanObtainable === null ? "?" : String(c.cleanObtainable)}
              </div>
              <div className="f-mono" style={{ fontSize: 11.5, color: "var(--text-muted)", marginBottom: 8 }}>
                Disambiguato (ID {c.dupId}): obtainable = {c.dupObtainable === null ? "?" : String(c.dupObtainable)}
              </div>
              {c.suspicious ? (
                <p style={{ fontSize: 12, color: "var(--red)", marginBottom: 8 }}>
                  ⚠️ Il nome pulito (ID {c.cleanId}) NON è ottenibile, mentre quello disambiguato SÌ — sembra invertito.
                </p>
              ) : (
                <p style={{ fontSize: 12, color: "var(--text-faint)", marginBottom: 8 }}>
                  Non chiaro chi dei due sia quello giusto solo da "obtainable" — controlla a mano prima di escludere.
                </p>
              )}
              {excluded.has(c.cleanId) ? (
                <p style={{ fontSize: 12, color: "var(--green)" }}>✅ ID {c.cleanId} escluso — lancia un resync per applicarlo.</p>
              ) : (
                <button className="btn btn-danger" disabled={excluding === c.cleanId} onClick={() => exclude(c.cleanId)}>
                  {excluding === c.cleanId ? "..." : `Conferma: escludi ID ${c.cleanId} dal nome pulito`}
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      <div style={{ marginTop: 20, paddingTop: 16, borderTop: "1px solid var(--border-soft)" }}>
        <div className="section-label">Esclusioni attive (correggi un errore)</div>
        <p style={{ color: "var(--text-faint)", fontSize: 11.5, marginBottom: 10 }}>
          Se un ID giusto è finito escluso per sbaglio (invertendo il nome pulito con quello sbagliato, come è
          successo con Theomars l'08/08/2026), toglilo qui. Serve un resync bestiario dopo per vedere l'effetto.
        </p>
        <button className="btn btn-ghost" onClick={loadExcludedIds} disabled={loadingExcludedIds}>
          {loadingExcludedIds && <Spinner />}👁 Mostra lista esclusioni
        </button>
        {excludedIdsError && <p style={{ color: "var(--red)", fontSize: 12.5, marginTop: 8 }}>⚠️ {excludedIdsError}</p>}
        {excludedIds && (
          <div style={{ marginTop: 10 }}>
            {excludedIds.length === 0 ? (
              <p style={{ color: "var(--text-faint)", fontSize: 12.5 }}>Nessuna esclusione dinamica attiva al momento.</p>
            ) : (
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {excludedIds.map((id) => (
                  <div key={id} className="f-mono" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--bg-soft)", borderRadius: 6, padding: "6px 10px", fontSize: 12.5 }}>
                    <span>ID {id}</span>
                    <button className="btn btn-ghost" style={{ padding: "2px 8px", fontSize: 11.5 }} disabled={removingId === id} onClick={() => removeExclusion(id)}>
                      {removingId === id ? "..." : "Rimuovi"}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}
        <div style={{ marginTop: 12, display: "flex", gap: 8, alignItems: "center" }}>
          <input
            placeholder="com2usId da rimuovere (es. 19211)"
            value={removeInput}
            onChange={(e) => setRemoveInput(e.target.value)}
            style={{ maxWidth: 220 }}
          />
          <button
            className="btn btn-danger"
            disabled={!removeInput.trim() || removingId != null}
            onClick={() => { const id = Number(removeInput.trim()); if (Number.isFinite(id)) { removeExclusion(id); setRemoveInput(""); } }}
          >
            Rimuovi ID
          </button>
        </div>
      </div>
    </div>
  );
}

function TwinPairsCard() {
  const [pairs, setPairs] = useState([]);
  const [rows, setRows] = useState([]);       // [{ name, canonical }]
  const [msg, setMsg] = useState("");
  const [saving, setSaving] = useState(false);
  const [iconKey, setIconKey] = useState(0);
  const [manualAlt, setManualAlt] = useState("");
  const [manualCanonical, setManualCanonical] = useState("");
  // Di base si vedono solo quelle ancora da confermare (Flora, 26/12/2026):
  // le coppie già salvate restano dietro la spunta.
  const [onlyTodo, setOnlyTodo] = useState(true);
  const [autoLast, setAutoLast] = useState(null);
  const [showAuto, setShowAuto] = useState(false);

  // Inserimento manuale: stesso salvataggio del resto della tabella, solo su
  // una riga sola. Dopo il salvataggio la coppia rientra nell'elenco normale
  // (loadRows tiene anche le corrispondenze fuori dalla regola automatica).
  async function addManual() {
    const res = await fetch("/api/admin/monsters/twins", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ altName: manualAlt, canonicalName: manualCanonical }),
    });
    const data = await res.json();
    if (!res.ok) return setMsg(data.error);
    setManualAlt(""); setManualCanonical(""); setMsg("");
    invalidateTwinCache();
    setIconKey((k) => k + 1);
    loadRows();
  }

  // Costruisce la tabella: una riga per ogni mostro da collaborazione del
  // bestiario. Si ricarica da sola quando il bestiario viene risincronizzato,
  // così i mostri di un collab appena uscito compaiono subito senza reload.
  const loadRows = useCallback(() => {
    Promise.all([
      fetch("/api/admin/monsters").then((r) => r.json()),
      fetch("/api/admin/monsters/twins").then((r) => r.json()),
    ]).then(([mon, tw]) => {
      const all = mon.monsters || [];
      const twins = {};
      for (const p of tw.pairs || []) for (const a of p.alts) twins[normalizeMonsterName(a)] = p.canonical;
      // TOLTO IL 05/08/2026 (Flora): "stesso nome su più elementi" non è un
      // segnale di collab, è normale per centinaia di mostri comuni — dava
      // in automatico quasi tutto il bestiario. Elenco ora costruito SOLO
      // da: coppie già registrate a mano (`extra`) + collab in corso
      // confermati a mano (`pending`, sotto) — nessun automatismo.
      // Elenco scritto a mano di collab CONFERMATI in corso — compaiono in
      // tabella già pronti anche PRIMA che esista un gemello normale da
      // abbinare, così quando esce basta scriverlo, non cercarlo da capo.
      // Cerca per NOME BASE (senza prefisso elemento) e prende TUTTI gli
      // elementi che esistono già sul nostro bestiario, quanti siano — non
      // un solo ID a testa (bug corretto il 05/08/2026: un personaggio
      // collab può avere fino a 5 varianti elementali, ognuna va mostrata).
      // Aggiornare qui man mano che si verificano altri collab in corso.
      const PENDING_COLLAB_BASE_NAMES = ["Frieren", "Fern", "Stark", "Übel", "Himmel"];
      const pending = all
        .filter((m) => PENDING_COLLAB_BASE_NAMES.some((base) => m.name === base || m.name.endsWith(` ${base}`)))
        .map((m) => m.name);
      const extra = Object.keys(twins)
        .map((k) => all.find((m) => normalizeMonsterName(m.name) === k)?.name)
        .filter(Boolean);
      // Anche il gemello "normale" riusa lo stesso nome su tutti gli elementi,
      // quindi la regola automatica pesca ENTRAMBE le facce della coppia. Una
      // volta che una è stata abbinata, l'altra sparisce dall'elenco:
      // altrimenti ti ritroveresti a compilare due volte la stessa coppia,
      // una per verso.
      const alreadyTargets = new Set(
        Object.values(twins).map((v) => normalizeMonsterName(v))
      );
      const found = [...new Set([...pending, ...extra])]
        .filter((name) => {
          const n = normalizeMonsterName(name);
          return !alreadyTargets.has(n) || twins[n]; // resta se è a sua volta abbinato
        })
        .map((name) => ({ name, canonical: twins[normalizeMonsterName(name)] || "", saved: !!twins[normalizeMonsterName(name)] }))
        .sort((a, b) => {
          // Ordina per NOME del mostro, non per elemento: altrimenti le
          // varianti della stessa famiglia finiscono sparse nell'elenco
          // ("Dark Ciri" tra le D, "Water Ciri" tra le W). Così invece
          // Ciri/Ciri/Ciri restano una sotto l'altra, nell'ordine elementale
          // classico del gioco.
          const pa = splitElement(a.name), pb = splitElement(b.name);
          return pa.base.localeCompare(pb.base) || pa.order - pb.order;
        });
      setRows(found);
      setPairs(tw.pairs || []);
      setAutoLast(tw.autoLast || null);
    });
  }, []);

  useEffect(() => {
    loadRows();
    window.addEventListener(MONSTERS_SYNCED_EVENT, loadRows);
    return () => window.removeEventListener(MONSTERS_SYNCED_EVENT, loadRows);
  }, [loadRows]);

  function setRow(i, canonical) {
    setRows((prev) => prev.map((r, j) => (j === i ? { ...r, canonical } : r)));
  }

  async function saveAll() {
    const entries = rows.filter((r) => r.canonical.trim()).map((r) => ({ altName: r.name, canonicalName: r.canonical }));
    if (!entries.length) return setMsg("Nessuna corrispondenza da salvare.");
    setSaving(true);
    const res = await fetch("/api/admin/monsters/twins", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "bulk", entries }),
    });
    const data = await res.json();
    setSaving(false);
    if (!res.ok) return setMsg(data.error);
    setPairs(data.pairs || []);
    setRows((prev) => prev.map((r) => (r.canonical.trim() ? { ...r, saved: true } : r)));
    setMsg(`${data.saved} corrispondenze salvate (totale registrate: ${data.total}).`);
    invalidateTwinCache();
    setIconKey((k) => k + 1);
  }

  async function removeOne(altName) {
    const res = await fetch("/api/admin/monsters/twins", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "remove", altName }),
    });
    const data = await res.json();
    if (!res.ok) return setMsg(data.error);
    setPairs(data.pairs || []);
    setRows((prev) => prev.map((r) => (r.name === altName ? { ...r, canonical: "", saved: false } : r)));
    invalidateTwinCache();
    setIconKey((k) => k + 1);
  }

  const compiled = rows.filter((r) => r.canonical.trim()).length;

  return (
    <div className="card" style={{ marginTop: 12 }}>
      <div className="section-label">Versioni collab ↔ versione normale</div>
      <p style={{ fontSize: 12, color: "var(--text-faint)", margin: "6px 0 10px" }}>
        I mostri da collaborazione hanno un &quot;gemello&quot; normale con kit identico. Indicando qui la
        corrispondenza, il sito li tratta come <strong>lo stesso mostro</strong>: i counter non si duplicano più e le
        statistiche si sommano. Dal 26/12/2026 i collab nuovi si riconoscono da soli a ogni &quot;Sincronizza
        bestiario&quot; (stesso elemento, stesse stat, stesse skill): qui sotto restano solo quelli da sistemare a mano.
      </p>

      {autoLast && (
        <div style={{ background: "var(--bg-soft)", borderRadius: 8, padding: "8px 10px", fontSize: 12.5, marginBottom: 10 }}>
          <strong>Collab riconosciuti da soli</strong> e già salvati: {autoLast.pairs?.length || 0}.{" "}
          {autoLast.pairs?.length > 0 && <button type="button" className="btn btn-ghost" style={{ fontSize: 11, padding: "1px 8px" }} onClick={() => setShowAuto((v) => !v)}>{showAuto ? "Nascondi" : "Controlla"}</button>}
          {showAuto && autoLast.pairs?.map((p) => (
            <div key={p.altName} style={{ marginTop: 3 }}>{p.altName} → {p.canonicalName}{" "}
              <button className="btn btn-ghost" style={{ fontSize: 11, padding: "1px 6px" }} onClick={() => removeOne(p.altName)}>✕ sbagliata</button>
            </div>
          ))}
        </div>
      )}
      {rows.length === 0 ? (
        <p style={{ fontSize: 12.5, color: "var(--text-faint)" }}>
          Nessuna coppia registrata — aggiungine una qui sotto.
        </p>
      ) : (
        <>
          <div style={{ display: "flex", alignItems: "center", gap: 10, marginBottom: 10, flexWrap: "wrap" }}>
            <button className="btn btn-gold" disabled={saving} onClick={saveAll}>
              {saving && <Spinner />}💾 Salva tutte le corrispondenze
            </button>
            <span className="f-mono" style={{ fontSize: 11.5, color: "var(--text-faint)" }}>
              {rows.filter((r) => !r.saved).length} da confermare
            </span>
            <label style={{ display: "flex", alignItems: "center", gap: 5, fontSize: 12, color: "var(--text-muted)", cursor: "pointer" }}>
              <input type="checkbox" checked={!onlyTodo} onChange={(e) => setOnlyTodo(!e.target.checked)} />
              Mostra anche le già confermate ({rows.filter((r) => r.saved).length})
            </label>
          </div>
          {msg && <p style={{ fontSize: 12.5, color: "var(--green)", marginBottom: 8 }}>{msg}</p>}

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            {onlyTodo && !rows.some((r) => !r.saved) && (
              <p style={{ fontSize: 12.5, color: "var(--green)" }}>✅ Nessuna coppia da confermare.</p>
            )}
            {rows.map((r, i) => ({ r, i })).filter(({ r }) => !onlyTodo || !r.saved).map(({ r, i }) => {
              return (
                <div key={r.name}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, minWidth: 230 }}>
                      <MonsterCrest key={`${r.name}-${iconKey}`} name={r.name} size={32} noSplit />
                      <span style={{ fontSize: 13 }}>{r.name}</span>
                    </div>
                    <span style={{ color: "var(--text-faint)" }}>→</span>
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 240 }}>
                      <MonsterCrest key={`c-${r.canonical}-${iconKey}`} name={r.canonical} size={32} noSplit />
                      <div style={{ flex: 1 }}>
                        <MonsterPicker value={r.canonical} onChange={(v) => setRow(i, v)} placeholder="Versione normale corrispondente" />
                      </div>
                    </div>
                    {r.saved && (
                      <button className="btn btn-ghost" style={{ fontSize: 11 }} onClick={() => removeOne(r.name)}>✕</button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
          <div style={{ borderTop: "1px solid var(--border-soft)", marginTop: 14, paddingTop: 12 }}>
            <div className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)", marginBottom: 6 }}>
              AGGIUNGI A MANO
            </div>
            <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginBottom: 8 }}>
              Nessun collab viene riconosciuto in automatico (il nome ripetuto su più elementi non è un segnale
              affidabile — vale anche per centinaia di mostri normali). Ogni coppia nuova, anche multi-elemento, va
              aggiunta qui. Una volta aggiunta, resta nell&apos;elenco qui sopra.
            </p>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 230 }}>
                <MonsterCrest key={`ma-${manualAlt}-${iconKey}`} name={manualAlt} size={32} noSplit />
                <div style={{ flex: 1 }}>
                  <MonsterPicker value={manualAlt} onChange={setManualAlt} placeholder="Mostro collab" />
                </div>
              </div>
              <span style={{ color: "var(--text-faint)" }}>→</span>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flex: 1, minWidth: 230 }}>
                <MonsterCrest key={`mc-${manualCanonical}-${iconKey}`} name={manualCanonical} size={32} noSplit />
                <div style={{ flex: 1 }}>
                  <MonsterPicker value={manualCanonical} onChange={setManualCanonical} placeholder="Versione normale" />
                </div>
              </div>
              <button
                className="btn btn-ghost"
                disabled={!manualAlt.trim() || !manualCanonical.trim()}
                onClick={addManual}
              >
                + Aggiungi
              </button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

function AliasUploadCard() {
  const [status, setStatus] = useState("idle");
  const [msg, setMsg] = useState("");
  const [aliases, setAliasesState] = useState({});

  useEffect(() => { fetch("/api/admin/aliases").then((r) => r.json()).then((d) => setAliasesState(d.aliases || {})); }, []);

  function handleFile(file) {
    setStatus("loading"); setMsg("");
    const reader = new FileReader();
    reader.onload = async () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch {
        setStatus("error"); setMsg("Il file non è un JSON valido.");
        return;
      }
      const res = await fetch("/api/admin/aliases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed) });
      const data = await res.json();
      setStatus(res.ok ? "done" : "error");
      setMsg(res.ok ? `Aggiunti ${data.count} alias (totale: ${data.total}).` : data.error);
      if (res.ok) fetch("/api/admin/aliases").then((r) => r.json()).then((d) => setAliasesState(d.aliases || {}));
    };
    reader.readAsText(file);
  }

  return (
    <div className="card" style={{ marginTop: 18 }}>
      <div className="section-label">Alias nomignoli → nome ufficiale (in blocco)</div>
      <p style={{ color: "var(--text-faint)", fontSize: 12, marginBottom: 10 }}>
        Carica un file .json tipo <code>{`{"Nomignolo": "Nome Ufficiale"}`}</code> per collegare in blocco i nomignoli di gilda ai
        mostri veri — prendono così l'icona corretta ovunque vengano usati.
      </p>
      <label style={{ display: "block", border: "1.5px dashed var(--border)", borderRadius: 8, padding: "14px 12px", textAlign: "center", cursor: "pointer", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-soft)" }}>
        {status === "loading" ? <><Spinner />Caricamento...</> : "📎 Clicca per selezionare il file .json"}
        <input type="file" accept="application/json" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
      </label>
      {msg && <p style={{ color: status === "error" ? "var(--red)" : "var(--green)", fontSize: 12.5, marginTop: 8 }}>{msg}</p>}
      {Object.keys(aliases).length > 0 && (
        <div style={{ marginTop: 12 }}>
          <div className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)", marginBottom: 4 }}>ALIAS ATTUALI ({Object.keys(aliases).length})</div>
          {Object.entries(aliases).map(([k, v]) => (
            <div key={k} style={{ fontSize: 12, padding: "3px 0" }}>{k} → {v}</div>
          ))}
        </div>
      )}
    </div>
  );
}

function BackupTab() {
  const [status, setStatus] = useState("idle");
  const [msg, setMsg] = useState("");
  const [confirmFile, setConfirmFile] = useState(null); // file in attesa di conferma prima del ripristino

  function download() {
    window.location.href = "/api/admin/backup";
  }

  function handleFile(file) {
    setConfirmFile(file);
  }

  async function doRestore() {
    const file = confirmFile;
    setConfirmFile(null);
    setStatus("loading");
    setMsg("");
    const reader = new FileReader();
    reader.onload = async () => {
      let parsed;
      try {
        parsed = JSON.parse(reader.result);
      } catch {
        setStatus("error");
        setMsg("Il file non è un JSON valido.");
        return;
      }
      const res = await fetch("/api/admin/backup", {
        method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(parsed),
      });
      const data = await res.json();
      setStatus(res.ok ? "done" : "error");
      setMsg(res.ok
        ? `Ripristinato: ${data.restoredDefs} Difese, ${data.restoredCounters} Counter.`
        : data.error);
    };
    reader.readAsText(file);
  }

  return (
    <div>
      <div className="card" style={{ marginBottom: 18 }}>
        <div className="section-label">Scarica backup</div>
        <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 12 }}>
          Scarica un file .json con tutte le Difese e i Counter così come sono ora (niente utenti/password/roster
          dentro). Tienilo da parte — se qualcosa va storto, lo ricarichi qui sotto e torna tutto come prima.
        </p>
        <button className="btn btn-gold" onClick={download}>⬇ Scarica backup</button>
      </div>

      <div className="card">
        <div className="section-label">Ripristina da backup</div>
        <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 12 }}>
          ⚠️ Sovrascrive completamente Difese e Counter con quello che c'è nel file (utenti e roster non vengono
          toccati). Usalo solo per tornare a uno stato precedente conosciuto.
        </p>
        <label
          style={{
            display: "block", border: "1.5px dashed var(--border)", borderRadius: 8, padding: "14px 12px",
            textAlign: "center", cursor: "pointer", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-soft)",
          }}
        >
          {status === "loading" ? <><Spinner />Ripristino in corso...</> : "📎 Clicca per selezionare il file di backup"}
          <input type="file" accept="application/json" style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
        </label>
        {status === "error" && <p style={{ color: "var(--red)", fontSize: 13, marginTop: 8 }}>{msg}</p>}
        {status === "done" && <p style={{ color: "var(--green)", fontSize: 13, marginTop: 8 }}>{msg}</p>}
      </div>

      {confirmFile && (
        <ConfirmModal
          message={`Ripristinare il sito dal file "${confirmFile.name}"? Tutte le Difese, Counter, roster e utenti attuali verranno sostituiti. Non si può annullare.`}
          confirmLabel="Ripristina"
          onConfirm={doRestore}
          onCancel={() => setConfirmFile(null)}
        />
      )}
    </div>
  );
}

function DiagnosticaTab() {
  const [checks, setChecks] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dataHealth, setDataHealth] = useState(null);
  const [loadingHealth, setLoadingHealth] = useState(true);
  const [fixingLeader, setFixingLeader] = useState(null);
  const [fixedLeaders, setFixedLeaders] = useState(new Set());
  const [dupInfo, setDupInfo] = useState(null);
  const [cleaning, setCleaning] = useState(false);

  const [merging, setMerging] = useState(false);
  const [recomputing, setRecomputing] = useState(false);
  const [recomputeMsg, setRecomputeMsg] = useState("");
  const [mergeMsg, setMergeMsg] = useState("");
  const [reviewGroups, setReviewGroups] = useState([]);
  const [maintMsg, setMaintMsg] = useState("");

  function load() {
    setLoading(true);
    fetch("/api/admin/healthcheck").then((r) => r.json()).then((d) => {
      setChecks(d.checks || null);
      setLoading(false);
    });
  }

  function loadDupInfo() {
    fetch("/api/admin/maintenance").then((r) => r.json()).then((d) => setDupInfo(d));
  }

  function loadDataHealth() {
    setLoadingHealth(true);
    fetch("/api/admin/data-health").then((r) => r.json()).then((d) => {
      setDataHealth(d.ok ? d : null);
      setLoadingHealth(false);
    });
  }

  async function fixLeader(counterId) {
    setFixingLeader(counterId);
    const res = await fetch("/api/admin/counters/fix-lead", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ counterId }),
    });
    setFixingLeader(null);
    if (res.ok) setFixedLeaders((prev) => new Set([...prev, counterId]));
  }

  useEffect(() => { load(); loadDupInfo(); loadDataHealth(); }, []);

  // Rigenera le Combat Stats dei counter pubblicati dal Siege Log con le
  // regole di calcolo attuali (14/08/2026, Flora).
  async function recomputeStats() {
    setRecomputing(true);
    setRecomputeMsg("");
    const res = await fetch("/api/admin/siege-stats/recompute-stats", { method: "POST" });
    const data = await res.json();
    setRecomputing(false);
    if (!res.ok) return setRecomputeMsg(data.error || "Errore durante il ricalcolo.");
    const pezzi = [`${data.aggiornati} counter aggiornati`];
    if (data.saltatiManuali) pezzi.push(`${data.saltatiManuali} saltati perché corretti a mano`);
    if (data.senzaDati) pezzi.push(`${data.senzaDati} senza dati grezzi da cui ricalcolare`);
    setRecomputeMsg(pezzi.join(", ") + ".");
  }

  async function mergeEquivalent() {
    setMerging(true);
    setMergeMsg("");
    const res = await fetch("/api/admin/maintenance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "merge_equivalent_defs" }),
    });
    const data = await res.json();
    setMerging(false);
    if (!res.ok) return setMergeMsg(data.error);
    setMergeMsg(
      data.groups === 0
        ? "Nessuna Difesa da unire: nessuna coppia collab registrata combacia con Difese esistenti."
        : `${data.mergedDefs} Difese unite in ${data.groups} gruppi, ${data.movedCounters} counter spostati. Ora lancia "Pulisci counter doppi".`
    );
    loadDupInfo();
  }

  async function cleanupDuplicates() {
    setCleaning(true);
    const res = await fetch("/api/admin/maintenance", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "cleanup_duplicates" }),
    });
    const data = await res.json();
    setCleaning(false);
    if (!res.ok) return setMaintMsg(data.error);
    const review = data.needsReview || [];
    setMaintMsg(
      `${data.removed} counter doppi eliminati (${data.groupsFound} gruppi trovati).` +
      (review.length ? ` ${review.length} gruppi NON toccati: contengono più counter scritti a mano.` : "")
    );
    setReviewGroups(review);
    loadDupInfo();
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 14 }}>
        <div className="section-label">Controllo configurazione</div>
        <button className="btn btn-ghost" onClick={load} disabled={loading}>{loading ? "Controllo..." : "↻ Ricontrolla"}</button>
      </div>
      <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 14 }}>
        Verifica veloce se le variabili d'ambiente e i collegamenti (Upstash, roster, mostri sincronizzati) sono a
        posto — utile per capire subito dove cercare se qualcosa non funziona.
      </p>
      {checks?.map((c, i) => (
        <div key={i} className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
          <span style={{ fontSize: 13.5 }}>{c.ok ? "✅" : "❌"} {c.name}</span>
          <span className="f-mono" style={{ fontSize: 11.5, color: c.ok ? "var(--green)" : "var(--red)" }}>{c.detail}</span>
        </div>
      ))}

      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 28, marginBottom: 14 }}>
        <div className="section-label">Salute dati</div>
        <button className="btn btn-ghost" onClick={loadDataHealth} disabled={loadingHealth}>{loadingHealth ? "Controllo..." : "↻ Ricontrolla"}</button>
      </div>
      <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 14 }}>
        Solo conteggio, non modifica nulla — utile per non inciampare per caso in una Difesa senza counter o in un
        counter senza leader/build, come è già successo.
      </p>
      {loadingHealth ? (
        <p style={{ color: "var(--text-faint)", fontSize: 12.5 }}>Controllo...</p>
      ) : dataHealth ? (
        <>
          <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 13.5 }}>{dataHealth.defsWithoutCounters.length === 0 ? "✅" : "⚠️"} Difese senza counter</span>
            <span className="f-mono" style={{ fontSize: 11.5, color: dataHealth.defsWithoutCounters.length === 0 ? "var(--green)" : "var(--gold)" }}>
              {dataHealth.defsWithoutCounters.length}
            </span>
          </div>
          <div className="card" style={{ marginBottom: 8 }}>
            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
              <span style={{ fontSize: 13.5 }}>{dataHealth.countersWithoutLead.length === 0 ? "✅" : "⚠️"} Counter approvati senza leader segnato</span>
              <span className="f-mono" style={{ fontSize: 11.5, color: dataHealth.countersWithoutLead.length === 0 ? "var(--green)" : "var(--gold)" }}>
                {dataHealth.countersWithoutLead.length}
              </span>
            </div>
            {dataHealth.countersWithoutLead.length > 0 && (
              <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
                {dataHealth.countersWithoutLead.map((c) => (
                  <div key={c.counterId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: "var(--bg-soft)", borderRadius: 6, padding: "6px 10px" }}>
                    <span style={{ fontSize: 12 }}>
                      {c.offense.join(" / ")} <span style={{ color: "var(--text-faint)" }}>contro {c.defense.join(" / ")}</span>
                    </span>
                    {fixedLeaders.has(c.counterId) ? (
                      <span style={{ fontSize: 11.5, color: "var(--green)" }}>✅ Fatto</span>
                    ) : (
                      <button className="btn btn-gold" style={{ padding: "3px 10px", fontSize: 11.5 }} disabled={fixingLeader === c.counterId} onClick={() => fixLeader(c.counterId)}>
                        {fixingLeader === c.counterId ? "..." : "Sistema"}
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>
          <div className="card" style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
            <span style={{ fontSize: 13.5 }}>{dataHealth.countersWithoutBuild.length === 0 ? "✅" : "⚠️"} Counter approvati senza build (rune/artefatti)</span>
            <span className="f-mono" style={{ fontSize: 11.5, color: dataHealth.countersWithoutBuild.length === 0 ? "var(--green)" : "var(--gold)" }}>
              {dataHealth.countersWithoutBuild.length}
            </span>
          </div>
        </>
      ) : null}

      <div className="section-label" style={{ marginTop: 24 }}>Manutenzione contenuti</div>
      <div className="card" style={{ marginBottom: 10 }}>
        <button className="btn btn-ghost" disabled={recomputing} onClick={recomputeStats}>
          {recomputing && <Spinner />}🔄 Ricalcola Combat Stats dei counter da Siege Log
        </button>
        <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 8 }}>
          I counter pubblicati hanno le Combat Stats <strong>congelate</strong> al momento dell&apos;approvazione:
          dopo una correzione alle regole di calcolo (bonus set, stat base per mostro, leader skill) restano
          quelle vecchie finché non arriva un import nuovo. Questo le rigenera tutte usando le regole attuali.
          <strong> Non tocca i counter corretti a mano.</strong> Serve un bestiario già sincronizzato.
        </p>
        {recomputeMsg && <p style={{ fontSize: 12.5, color: "var(--green)", marginTop: 8 }}>{recomputeMsg}</p>}
      </div>
      <div className="card" style={{ marginBottom: 10 }}>
        <button className="btn btn-danger" disabled={merging} onClick={mergeEquivalent}>
          {merging && <Spinner />}🔗 Unisci Difese uguali a meno della versione collab
          {dupInfo ? ` (${dupInfo.equivalentDefGroups} gruppi trovati)` : " (...)"}
        </button>
        <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 8 }}>
          Difese identiche tranne che per la versione collab/normale di un mostro (es. &quot;Dark Ciri / Son Zhang Lao /
          Driana&quot; e &quot;Fiona / Son Zhang Lao / Driana&quot;): erano state create prima che la coppia fosse
          registrata. Tiene quella con più counter e ci sposta dentro gli altri. <strong>Registra prima le coppie</strong>
          nella tab Mostri, poi lancia &quot;Pulisci counter doppi&quot; qui sotto per togliere i counter ripetuti.
        </p>
        {/* Anteprima di COSA verrebbe unito: da controllare prima di premere,
            perché l'unione non si annulla (14/08/2026, Flora). */}
        {dupInfo?.equivalentDefDetails?.length > 0 && (
          <div style={{ marginTop: 10 }}>
            <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 6 }}>
              COSA VERREBBE UNITO — controlla che siano davvero la stessa difesa
            </div>
            {dupInfo.equivalentDefDetails.map((gruppo, gi) => (
              <div key={gi} style={{ background: "var(--bg-soft)", borderRadius: 6, padding: "8px 10px", marginBottom: 6 }}>
                {gruppo.map((d, di) => (
                  <div key={di} style={{ fontSize: 12.5, color: d.tenuta ? "var(--gold)" : "var(--text-muted)" }}>
                    {d.tenuta ? "✓ resta: " : "→ confluisce: "}
                    {d.monsters.join(" / ")}
                    <span style={{ color: "var(--text-faint)" }}> ({d.counters} counter)</span>
                  </div>
                ))}
              </div>
            ))}
          </div>
        )}
        {mergeMsg && <p style={{ fontSize: 12.5, color: "var(--green)", marginTop: 8 }}>{mergeMsg}</p>}
      </div>
      <div className="card">
        <button className="btn btn-danger" disabled={cleaning} onClick={cleanupDuplicates}>
          {cleaning && <Spinner />}🧹 Pulisci counter doppi ({dupInfo ? `${dupInfo.duplicateGroups} gruppi trovati` : "..."})
        </button>
        <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginTop: 8 }}>
          Stesso leader e stessi 2 mostri (ordine ignorato) sulla stessa Difesa. <strong>I counter scritti a mano non
          vengono mai cancellati</strong>: si eliminano solo i doppioni generati dal Log Siege, che si rigenerano al
          prossimo import. Se in un gruppo ci sono più counter scritti a mano, non si tocca nulla e te li elenca qui
          sotto perché decida tu.
        </p>
        {maintMsg.includes("doppi") && <p style={{ fontSize: 12.5, color: "var(--green)", marginTop: 8 }}>{maintMsg}</p>}
        {reviewGroups.length > 0 && (
          <div style={{ marginTop: 8 }}>
            <div className="f-mono" style={{ fontSize: 10.5, color: "var(--ember)", marginBottom: 4 }}>DA DECIDERE A MANO</div>
            {reviewGroups.map((g, i) => (
              <div key={i} style={{ fontSize: 12, color: "var(--text-muted)", padding: "2px 0" }}>
                {g.defMonsters?.join(" / ")} → <strong>{g.offense?.join(" / ")}</strong>{" "}
                <span className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>({g.authors?.join(", ")})</span>
              </div>
            ))}
          </div>
        )}
      </div>
      <div className="section-label" style={{ marginTop: 28 }}>🛡️ Difese Gilda</div>
      <SiegeDefenseImportCard />
    </div>
  );
}

// Sezione a sé (bordo blu), per l'import dei log che alimentano la pagina
// pubblica Difese Gilda. Usa GetGuildSiegeBattleLog (log_type:2): ruoli
// espliciti nel dato stesso (guild_id = chi si difende, opp_guild_id = chi
// attacca), niente ambiguità come nel primo tentativo di stanotte.
function SiegeDefenseImportCard() {
  const [guildName, setGuildNameState] = useState("");
  const [guildNameInput, setGuildNameInput] = useState("");
  const [savingName, setSavingName] = useState(false);
  // Selettore DEDICATO all'archiviazione: caselle proprie, separate da
  // quelle della pagina pubblica — scegli qui, apposta per QUESTA
  // archiviazione, invece di dover fidarti di quello che era rimasto
  // spuntato altrove per altri motivi. Parte allineato allo stato globale
  // come base di partenza comoda, poi è libero di cambiare.
  const [sieges, setSieges] = useState([]);
  const [siegesLoading, setSiegesLoading] = useState(true);
  const [archiveSelection, setArchiveSelection] = useState(new Set());
  const [confirmArchive, setConfirmArchive] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archiveMsg, setArchiveMsg] = useState("");
  const [confirmWipe, setConfirmWipe] = useState(false);
  const [wiping, setWiping] = useState(false);

  async function doWipe() {
    setWiping(true);
    const res = await fetch("/api/admin/siege-defenses/archive", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ wipeOnly: true }),
    });
    const data = await res.json();
    setWiping(false);
    setConfirmWipe(false);
    if (!res.ok) return setArchiveMsg(data.error);
    setArchiveMsg("Tutto svuotato — pronto per reimportare da capo.");
    loadSieges();
  }

  function loadSieges() {
    setSiegesLoading(true);
    fetch("/api/admin/siege-defenses").then((r) => r.json()).then((d) => {
      if (d.ok) {
        setSieges(d.sieges || []);
        setArchiveSelection(new Set((d.sieges || []).filter((s) => s.included).map((s) => s.siegeKey)));
        setGuildNameState(d.guildName);
        setGuildNameInput(d.guildName);
      }
      setSiegesLoading(false);
    }).catch(() => setSiegesLoading(false));
  }
  useEffect(loadSieges, []);

  function toggleArchiveSelection(siegeKey) {
    setArchiveSelection((prev) => {
      const next = new Set(prev);
      next.has(siegeKey) ? next.delete(siegeKey) : next.add(siegeKey);
      return next;
    });
  }

  async function doArchive() {
    setArchiving(true);
    setArchiveMsg("");
    const res = await fetch("/api/admin/siege-defenses/archive", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ siegeKeys: [...archiveSelection] }),
    });
    const data = await res.json();
    setArchiving(false);
    setConfirmArchive(false);
    if (!res.ok) return setArchiveMsg(data.error);
    setArchiveMsg(`Stagione "${data.label}" archiviata: ${data.defenseCount} difese congelate. Live svuotato, pronto per la prossima stagione.`);
    loadSieges();
  }

  async function saveGuildName() {
    setSavingName(true);
    const res = await fetch("/api/admin/siege-defenses", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "set_guild_name", name: guildNameInput }),
    });
    const data = await res.json();
    setSavingName(false);
    if (res.ok) setGuildNameState(data.guildName);
  }

  return (
    <div className="card" style={{ marginTop: 10, border: "1px solid #4d7ec2", background: "rgba(77,126,194,0.06)" }}>
      <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
        <span className="f-mono" style={{ fontSize: 11, color: "#7fa8de" }}>NOME GILDA</span>
        <input value={guildNameInput} onChange={(e) => setGuildNameInput(e.target.value)} style={{ width: 180 }} />
        <button className="btn btn-ghost" disabled={savingName || guildNameInput.trim() === guildName} onClick={saveGuildName}>
          {savingName ? "..." : "Salva"}
        </button>
      </div>
      <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginBottom: 10 }}>
        Solo le righe dove questa gilda è il DIFENSORE vengono importate — chi attacca è sempre l&apos;altro lato,
        letto direttamente dal dato del gioco, non dedotto.
      </p>

      <p style={{ fontSize: 12.5, color: "var(--green)", marginBottom: 6 }}>
        ✅ Le difese arrivano da sole dal plugin SWEX: non serve più caricare nessun log a mano. Le siege nuove entrano da sole nel conteggio della pagina
        pubblica <strong>🛡 Difese Gilda</strong> e nel rate individuale; qui sotto puoi escluderne una se serve.
      </p>

      <DuplicateCleanupBlock onDone={loadSieges} />

      <div style={{ marginTop: 18, borderTop: "1px solid var(--border-soft)", paddingTop: 12 }}>
        <div className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 8 }}>
          SIEGE DA ARCHIVIARE — scegli qui, apposta per questa archiviazione (non tocca le spunte della pagina pubblica)
        </div>
        {siegesLoading ? (
          <p style={{ color: "var(--text-faint)", fontSize: 12.5 }}>Caricamento...</p>
        ) : sieges.length === 0 ? (
          <p style={{ color: "var(--text-faint)", fontSize: 12.5 }}>Nessuna siege importata finora.</p>
        ) : (
          sieges.map((s) => (
            <div key={s.siegeKey} style={{ display: "flex", alignItems: "center", gap: 8, padding: "5px 0" }}>
              <input
                type="checkbox" checked={archiveSelection.has(s.siegeKey)}
                onChange={() => toggleArchiveSelection(s.siegeKey)}
              />
              <span style={{ fontSize: 12.5, flex: 1 }}>
                {s.enemyGuilds?.join(" e ") || "—"}{" "}
                <span style={{ color: "var(--text-faint)" }}>
                  — {s.dateFrom ? dataIt(s.dateFrom * 1000) : "?"} · {s.battleCount} battaglie
                </span>
              </span>
            </div>
          ))
        )}
        {archiveSelection.size > 0 && (
          <button className="btn btn-danger" style={{ marginTop: 10 }} disabled={archiving} onClick={() => setConfirmArchive(true)}>
            {archiving && <Spinner />}📦 Archivia DEF stagione ({archiveSelection.size} selezionate)
          </button>
        )}
        {archiveMsg && <p style={{ fontSize: 12.5, color: "var(--green)", marginTop: 8 }}>{archiveMsg}</p>}
        <p style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 6 }}>
          Congela il risultato con le siege spuntate qui sopra (etichetta automatica dalla prima all&apos;ultima data),
          poi svuota tutto per ricominciare. Consultabile dopo in sola lettura nella pagina Archivio.
        </p>

        <div style={{ marginTop: 14, paddingTop: 12, borderTop: "1px solid var(--border-soft)" }}>
          <button className="btn btn-ghost" style={{ color: "var(--red)", borderColor: "var(--red)" }} disabled={wiping} onClick={() => setConfirmWipe(true)}>
            {wiping && <Spinner />}🗑 Svuota tutto SENZA archiviare
          </button>
          <p style={{ fontSize: 11, color: "var(--text-faint)", marginTop: 6 }}>
            Butta via tutto il live — nessun fermo immagine, nessun archivio. Da usare solo se i dati sono da
            buttare per davvero (es. dopo una modifica al formato di salvataggio): i log di siege si riscaricano
            facilmente dal gioco, non serve tenerne una copia rotta.
          </p>
        </div>
      </div>

      {confirmArchive && (
        <ConfirmModal
          message={`Archiviare la stagione con le ${archiveSelection.size} siege selezionate qui sopra? Il risultato si congela così com'è ORA (sola lettura da qui in poi) e TUTTO il live si svuota — anche le siege NON selezionate spariscono senza lasciare traccia. Non si può annullare.`}
          confirmLabel={archiving ? "..." : "Archivia e svuota"}
          onConfirm={doArchive}
          onCancel={() => setConfirmArchive(false)}
        />
      )}
      {confirmWipe && (
        <ConfirmModal
          message="Svuotare TUTTO il live senza archiviare nulla? Ogni siege, ogni battaglia, ogni difesa spariscono per sempre — nessun fermo immagine da consultare dopo. Dovrai reimportare i log da capo. Non si può annullare."
          confirmLabel={wiping ? "..." : "Svuota tutto"}
          onConfirm={doWipe}
          onCancel={() => setConfirmWipe(false)}
        />
      )}
    </div>
  );
}


// Controllo e ripulitura dei doppioni già salvati (28/09/2026, Flora). Le siege
// importate col vecchio sistema possono avere ogni battaglia salvata più volte:
// una siege con 500-760 battaglie invece delle ~250 vere è il segnale tipico.
// Prima si guarda l'ANTEPRIMA (non cambia niente), poi si conferma. Solo Admin,
// come "elimina siege": lo impone anche il server.
function DuplicateCleanupBlock({ onDone }) {
  const [preview, setPreview] = useState(null);
  const [checking, setChecking] = useState(false);
  const [applying, setApplying] = useState(false);
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState("");

  async function call(action) {
    const res = await fetch("/api/admin/siege-defenses", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action }),
    });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error || "Errore sconosciuto");
    return data;
  }

  async function check() {
    setChecking(true);
    setMsg("");
    setPreview(null);
    try { setPreview(await call("dedupe_preview")); } catch (e) { setMsg(String(e.message || e)); }
    setChecking(false);
  }

  async function apply() {
    setApplying(true);
    try {
      const d = await call("dedupe_apply");
      setPreview(null);
      setMsg(`Fatto: ${d.totalRemoved} doppioni eliminati. Ora le battaglie salvate sono ${d.totalAfter}.`);
      if (onDone) onDone();
    } catch (e) {
      setMsg(String(e.message || e));
    }
    setConfirming(false);
    setApplying(false);
  }

  return (
    <div style={{ marginTop: 18, borderTop: "1px solid var(--border-soft)", paddingTop: 12 }}>
      <div className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 6 }}>
        DOPPIONI GIÀ SALVATI
      </div>
      <p style={{ fontSize: 11.5, color: "var(--text-faint)", marginBottom: 8 }}>
        Le siege importate col vecchio sistema possono avere ogni battaglia contata più volte: una siege con 500-760
        battaglie invece di ~250 è il segnale tipico. Qui trovi i doppioni e ne tieni una sola copia per battaglia.
        Prima vedi un&apos;anteprima: non si cancella niente finché non confermi.
      </p>
      <button className="btn btn-ghost" disabled={checking || applying} onClick={check}>
        {checking && <Spinner />}🔍 Controlla doppioni
      </button>

      {preview && (
        preview.totalRemoved === 0 ? (
          <p style={{ fontSize: 12.5, color: "var(--green)", marginTop: 10 }}>
            Nessun doppione: ogni battaglia salvata compare una volta sola ({preview.totalBefore} battaglie in {preview.checkedSieges} siege).
          </p>
        ) : (
          <div style={{ marginTop: 10 }}>
            <p style={{ fontSize: 12.5, marginBottom: 6 }}>
              Trovati <strong style={{ color: "var(--gold)" }}>{preview.totalRemoved} doppioni</strong> su {preview.totalBefore} battaglie salvate.
              Dopo la ripulitura ne resterebbero {preview.totalAfter}.
            </p>
            {preview.sieges.map((sg) => (
              <div key={sg.siegeKey} style={{ display: "flex", justifyContent: "space-between", gap: 10, flexWrap: "wrap", background: "var(--bg-soft)", borderRadius: 6, padding: "6px 10px", marginBottom: 4, fontSize: 12.5 }}>
                <span>
                  {sg.enemyGuilds?.join(" e ") || "—"}{" "}
                  <span style={{ color: "var(--text-faint)" }}>— {sg.dateFrom ? dataIt(sg.dateFrom * 1000) : "?"}</span>
                </span>
                <span className="f-mono">{sg.before} → {sg.after} <span style={{ color: "var(--red)" }}>(−{sg.removed})</span></span>
              </div>
            ))}
            <p style={{ fontSize: 11, color: "var(--text-faint)", margin: "6px 0 8px" }}>
              Le altre siege sono a posto. Nessuna battaglia vera va persa: si elimina solo dove ne esiste già una identica
              (stessa siege, giocatore, orario, squadra, esito e nemico). Le spunte incluse/escluse non cambiano.
            </p>
            <button className="btn btn-danger" disabled={applying} onClick={() => setConfirming(true)}>
              {applying && <Spinner />}🧹 Elimina {preview.totalRemoved} doppioni
            </button>
          </div>
        )
      )}
      {msg && <p style={{ fontSize: 12.5, color: msg.startsWith("Fatto") ? "var(--green)" : "var(--red)", marginTop: 8 }}>{msg}</p>}

      {confirming && preview && (
        <ConfirmModal
          message={`Eliminare ${preview.totalRemoved} battaglie duplicate in ${preview.sieges.length} siege? Per ogni battaglia ne resta una sola copia, nessuna battaglia vera va persa. Non si può annullare.`}
          confirmLabel={applying ? "..." : "Elimina i doppioni"}
          onConfirm={apply}
          onCancel={() => setConfirming(false)}
        />
      )}
    </div>
  );
}


// Limite FISSO di Vercel per le funzioni serverless: 4.5MB per richiesta,
// non aggirabile via configurazione. Un log SWEX/SWProxy di una siege
// intera può facilmente superarlo (visto anche 8+ MB). Soluzione: lo
// spezziamo qui nel browser in pezzi via via più piccoli, SENZA MAI
// tagliare a metà uno scambio "API Command: ... Response: ...", e li
// mandiamo uno alla volta allo stesso endpoint.
const MAX_CHUNK_BYTES = 3 * 1024 * 1024; // 3MB di margine sotto il limite reale

function splitLogIntoChunks(logText) {
  const blocks = logText.split(/(?=API Command:)/g).filter(Boolean);
  if (blocks.length <= 1) return [logText];
  const chunks = [];
  let current = "";
  for (const block of blocks) {
    const candidate = current + block;
    if (current && new Blob([candidate]).size > MAX_CHUNK_BYTES) {
      chunks.push(current);
      current = block;
    } else {
      current = candidate;
    }
  }
  if (current) chunks.push(current);
  return chunks;
}

function SiegeLogImportSection() {
  const [logText, setLogText] = useState("");
  const [status, setStatus] = useState("idle"); // idle | reading | loading | done | error
  const [progress, setProgress] = useState(null); // { part, total }
  const [result, setResult] = useState(null);
  const [error, setError] = useState("");
  // Cronologia dei log già caricati, per non doverla ricordare a memoria
  // (14/08/2026, Flora). Ricaricata dopo ogni import riuscito.
  const [history, setHistory] = useState(null); // null = non ancora caricata
  const [showHistory, setShowHistory] = useState(false);

  function loadHistory() {
    fetch("/api/admin/import-siege-log/history").then((r) => r.json()).then((d) => setHistory(d.history || []));
  }
  useEffect(loadHistory, []);

  // STESSA identica formula di fingerprintLogText in lib/siegeStats.js:
  // deve dare lo stesso numero per lo stesso contenuto, altrimenti l'avviso
  // "già caricato" non funzionerebbe mai (14/08/2026, Flora).
  function fingerprint(text) {
    let h = 0;
    for (let i = 0; i < text.length; i++) h = (Math.imul(31, h) + text.charCodeAt(i)) | 0;
    return `${text.length}:${h}`;
  }
  const giaCaricato = logText && history
    ? history.find((v) => v.fingerprint === fingerprint(logText))
    : null;

  function handleFile(file) {
    setStatus("reading");
    setError(""); setResult(null);
    const reader = new FileReader();
    reader.onload = () => { setLogText(reader.result); setStatus("idle"); };
    reader.onerror = () => { setStatus("error"); setError("Non sono riuscito a leggere il file."); };
    reader.readAsText(file);
  }

  async function sendChunk(chunk) {
    const res = await fetch("/api/admin/import-siege-log", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ logText: chunk }),
    });
    const raw = await res.text();
    let data;
    try {
      data = JSON.parse(raw);
    } catch {
      // La risposta non è JSON: quasi sempre un errore non gestito o (più
      // raro ora che spezziamo il log) un timeout. Messaggio chiaro invece
      // del generico errore del browser quando prova a interpretare come
      // JSON qualcosa che non lo è.
      throw new Error("Il server non ha risposto in tempo utile o è andato in errore imprevisto. Riprova tra poco.");
    }
    if (!res.ok) throw new Error(data.error || "Errore sconosciuto");
    return data;
  }

  async function submit() {
    if (!logText.trim()) return;
    setStatus("loading");
    setError("");
    setResult(null);
    setProgress(null);
    try {
      const chunks = splitLogIntoChunks(logText);
      const totals = { entriesFound: 0, matchupsFound: 0, winningMatchups: 0, crossPlayerNewBattles: 0, crossPlayerTouchedPairs: 0 };
      for (let i = 0; i < chunks.length; i++) {
        if (chunks.length > 1) setProgress({ part: i + 1, total: chunks.length });
        const data = await sendChunk(chunks[i]);
        totals.entriesFound += data.entriesFound || 0;
        totals.matchupsFound += data.matchupsFound || 0;
        totals.winningMatchups += data.winningMatchups || 0;
        totals.crossPlayerNewBattles += data.crossPlayerNewBattles || 0;
        totals.crossPlayerTouchedPairs += data.crossPlayerTouchedPairs || 0;
      }
      setResult(totals);
      setStatus("done");
      // Registrato SOLO dopo che tutti i pezzi sono andati a buon fine: un
      // import fallito a metà non deve comparire come "già caricato"
      // (14/08/2026, Flora). Se questa chiamata fallisce non blocca nulla:
      // l'import vero è già andato a segno, la cronologia è solo un diario.
      fetch("/api/admin/import-siege-log/record-history", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ logText, stats: totals }),
      }).then(() => loadHistory()).catch(() => {});
    } catch (e) {
      setStatus("error");
      setError(String(e.message || e));
    } finally {
      setProgress(null);
    }
  }

  return (
    <div className="card">
      <div className="section-label">Importa da log SWEX (Siege)</div>
      <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 12 }}>
        In gioco, apri il "Battle Log" di ogni player della gilda (un click a testa — non serve aprire ogni singolo
        replay). Poi carica qui il log grezzo di SWEX/SWProxy (es. "full_log.txt"). Ogni battaglia (vinta o persa)
        alimenta il database cross-player condiviso — nel tempo, se più persone caricano qui i propri log, emergono i
        counter migliori a prescindere da chi li ha usati (soglia 90% di vittorie), visibili e approvabili nel tab
        "Approvazioni Siege Log" (anche in blocco, con "Approva selezionati").
      </p>
      <label
        style={{
          display: "block", border: "1.5px dashed var(--border)", borderRadius: 8, padding: "14px 12px",
          textAlign: "center", cursor: status === "loading" || status === "reading" ? "default" : "pointer", color: "var(--text-muted)", fontSize: 12.5, background: "var(--bg-soft)",
          marginBottom: 10, opacity: status === "loading" || status === "reading" ? 0.6 : 1,
        }}
      >
        {status === "reading" ? <><Spinner />Lettura del file in corso...</> : "📎 Clicca per selezionare il file di log (.txt)"}
        <input type="file" accept=".txt,text/plain" disabled={status === "loading" || status === "reading"} style={{ display: "none" }} onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])} />
      </label>
      <textarea
        value={logText}
        onChange={(e) => setLogText(e.target.value)}
        placeholder="...oppure incolla qui il testo del log"
        rows={4}
        disabled={status === "loading" || status === "reading"}
        style={{ width: "100%", fontFamily: "monospace", fontSize: 11, marginBottom: 10 }}
      />
      {/* Avviso se il contenuto è IDENTICO a un log già registrato -- non
          blocca nulla (reimportare è sempre sicuro, le battaglie già viste
          vengono saltate), è solo per evitare di farlo per sbaglio pensando
          fosse un file nuovo (14/08/2026, Flora). */}
      {giaCaricato && (
        <p style={{ color: "var(--gold)", fontSize: 12.5, marginBottom: 10 }}>
          ⚠️ Questo identico file risulta già caricato
          {giaCaricato.ultimoCaricatoDa && ` da ${giaCaricato.ultimoCaricatoDa}`}
          {" "}il {dataIt(giaCaricato.caricatoIl)}
          {giaCaricato.volteRicaricato > 1 && ` (ricaricato ${giaCaricato.volteRicaricato} volte)`}.
          Va bene comunque: le battaglie già viste vengono saltate, nessun doppio conteggio.
        </p>
      )}
      <button className="btn btn-gold" onClick={submit} disabled={status === "loading" || !logText.trim()}>
        {status === "loading" && <Spinner />}
        {status === "loading" ? (progress ? `Parte ${progress.part} di ${progress.total}...` : "Analisi in corso...") : "Importa dal log"}
      </button>
      {status === "loading" && (
        <p style={{ color: "var(--text-faint)", fontSize: 12, marginTop: 8 }}>
          {progress
            ? `Log grande, diviso in ${progress.total} parti per rispettare il limite di Vercel — non chiudere la pagina.`
            : "Con log grandi (centinaia di battaglie) può richiedere anche 30-40 secondi — non chiudere la pagina."}
        </p>
      )}

      {status === "error" && <p style={{ color: "var(--red)", fontSize: 13, marginTop: 10 }}>{error}</p>}
      {status === "done" && result && (
        <div style={{ marginTop: 10, fontSize: 13 }}>
          <p style={{ color: "var(--green)" }}>
            Trovati {result.entriesFound} attacchi, {result.matchupsFound} accoppiate diverse, {result.winningMatchups} con oltre il 90% di vittorie.
          </p>
          <p style={{ color: "var(--text-muted)" }}>
            Database cross-player: {result.crossPlayerNewBattles} battaglie nuove ({result.crossPlayerTouchedPairs} coppie difesa/counter aggiornate) — vai su "Approvazioni Siege Log" per approvarle.
          </p>
        </div>
      )}

      {/* Elenco di TUTTO quello che è già stato caricato, per consultarlo
          senza doverlo ricordare a memoria (14/08/2026, Flora). */}
      <div style={{ marginTop: 16, borderTop: "1px solid var(--border-soft)", paddingTop: 12 }}>
        <button className="btn btn-ghost" style={{ fontSize: 12.5 }} onClick={() => setShowHistory((v) => !v)}>
          {showHistory ? "▲" : "▼"} Log già caricati {history ? `(${history.length})` : ""}
        </button>
        {showHistory && (
          <div style={{ marginTop: 10, display: "flex", flexDirection: "column", gap: 6 }}>
            {history?.length === 0 && <p style={{ color: "var(--text-faint)", fontSize: 12.5 }}>Nessun log caricato ancora.</p>}
            {history?.map((v) => (
              <div key={v.fingerprint} style={{ background: "var(--bg-soft)", borderRadius: 6, padding: "8px 10px", fontSize: 12 }}>
                <div style={{ color: "var(--text)" }}>
                  {dataOraIt(v.caricatoIl)}
                  {v.caricatoDa && <span style={{ color: "var(--text-muted)" }}> — caricato da {v.caricatoDa}</span>}
                </div>
                <div style={{ color: "var(--text-faint)", marginTop: 2 }}>
                  {v.battaglieTotali != null && `${v.battaglieTotali} attacchi`}
                  {v.matchupVincenti != null && ` · ${v.matchupVincenti} coppie sopra soglia`}
                  {v.volteRicaricato > 1 && ` · ricaricato ${v.volteRicaricato} volte (ultima da ${v.ultimoCaricatoDa || "?"} il ${dataIt(v.ultimoCaricamento)})`}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function SiegeStatsProposalsTab({ isAdmin }) {
  const [subTab, setSubTab] = useState("pending"); // pending | update_available | approved | rejected
  const [proposals, setProposals] = useState([]);
  const [loading, setLoading] = useState(true);
  const [busyKey, setBusyKey] = useState(null);
  const [tagByKey, setTagByKey] = useState({}); // scelta MAIN COUNTER / ALTERNATIVA per proposta, prima di approvarla
  const [seasonId, setSeasonId] = useState("");
  const [confirmSeasonEnd, setConfirmSeasonEnd] = useState(false);
  const [seasonMsg, setSeasonMsg] = useState("");
  const [purging, setPurging] = useState(false);
  const [purgeMsg, setPurgeMsg] = useState("");
  const [archives, setArchives] = useState([]);
  const [deletingArchive, setDeletingArchive] = useState(null);
  const [editingProposal, setEditingProposal] = useState(null);
  const [selectedProposals, setSelectedProposals] = useState(new Set());
  const [bulkApproving, setBulkApproving] = useState(false);
  // Azione distruttiva in blocco in attesa di conferma ("reject" | "unpublish"
  // | "delete_proposal"): niente parte senza che l'utente veda quanti e quali
  // counter sta per toccare.
  const [confirmBulk, setConfirmBulk] = useState(null);

  async function purgeBelowThreshold() {
    setPurging(true);
    setPurgeMsg("");
    const res = await fetch("/api/admin/siege-stats/proposals", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ action: "purge_below_threshold" }),
    });
    const data = await res.json();
    setPurging(false);
    if (!res.ok) return setPurgeMsg(data.error);
    setPurgeMsg(`${data.purged} proposal sotto il 90% spostate in "Rifiutate".`);
    if (subTab === "pending") load();
    loadCounts();
  }

  // Contatore di richiesta: se cambi tab mentre una richiesta è ancora in
  // volo, la risposta vecchia deve essere SCARTATA. Senza questo, la
  // risposta più lenta (di solito "Approvate", che ha molti più elementi)
  // arrivava dopo e sovrascriveva la lista di un'altra tab — si finiva a
  // vedere i counter approvati sotto l'etichetta "Da rivedere", col rischio
  // concreto di premere "Rifiuta e rimuovi selezionati" su counter sani.
  const loadReqId = useRef(0);

  async function load() {
    const reqId = ++loadReqId.current;
    setLoading(true);
    const res = await fetch(`/api/admin/siege-stats/proposals?status=${subTab}`);
    const data = await res.json();
    if (reqId !== loadReqId.current) return; // risposta superata, ignorala
    setProposals(data.proposals || []);
    setLoading(false);
  }

  // Numeretti sui tab: leggeri (solo conteggio, niente build decodificate)
  // — richiesta a parte dalla lista piena, così sapere "c'è roba da
  // controllare" non aspetta il caricamento pesante di "Approvate".
  const [counts, setCounts] = useState(null);
  async function loadCounts() {
    const res = await fetch("/api/admin/siege-stats/proposals?counts=1");
    const data = await res.json();
    if (data.ok) setCounts(data.counts);
  }
  useEffect(() => { loadCounts(); }, []);

  useEffect(() => { load(); setSelectedProposals(new Set()); }, [subTab]);

  function toggleProposal(key) {
    setSelectedProposals((prev) => {
      const next = new Set(prev);
      next.has(key) ? next.delete(key) : next.add(key);
      return next;
    });
  }

  function toggleSelectAllProposals() {
    setSelectedProposals((prev) => {
      const allKeys = proposals.map((p) => `${p.defK}::${p.counterK}`);
      return prev.size === allKeys.length ? new Set() : new Set(allKeys);
    });
  }

  // Generico: funziona per qualunque azione sulle proposal selezionate
  // (approve/dismiss/unpublish/reject/delete_proposal) — un solo posto per
  // tutti i pulsanti "in blocco" del tab.
  // Etichette leggibili dei counter selezionati, per la conferma: senza
  // queste si conferma "12 counter" alla cieca.
  const selectedProposalLabels = proposals
    .filter((p) => selectedProposals.has(`${p.defK}::${p.counterK}`))
    .map((p) => `• ${p.offenseNames?.join(" / ")} contro ${p.defenseNames?.join(" / ")}`);

  async function bulkAct(action) {
    setBulkApproving(true);
    await Promise.all([...selectedProposals].map((key) => {
      const [defK, counterK] = key.split("::");
      return fetch("/api/admin/siege-stats/proposals", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ defK, counterK, action, ...(action === "approve" && tagByKey[key] ? { tag: tagByKey[key] } : {}) }),
      });
    }));
    setBulkApproving(false);
    setSelectedProposals(new Set());
    load();
    loadCounts();
  }

  async function act(p, action) {
    setBusyKey(`${p.defK}::${p.counterK}`);
    await fetch("/api/admin/siege-stats/proposals", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        defK: p.defK, counterK: p.counterK, action,
        ...(action === "approve" ? { tag: tagByKey[`${p.defK}::${p.counterK}`] ?? p.counterTag ?? "main" } : {}),
      }),
    });
    setBusyKey(null);
    load();
    loadCounts();
  }

  async function approveWithOverride(payload) {
    const res = await fetch("/api/admin/siege-stats/proposals", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defK: editingProposal.defK, counterK: editingProposal.counterK, action: "approve", override: payload }),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    setEditingProposal(null);
    load();
    loadCounts();
    return {};
  }

  function downloadBackup() {
    window.location.href = "/api/admin/siege-stats/season";
  }

  async function doSeasonEnd() {
    setConfirmSeasonEnd(false);
    if (!seasonId.trim()) return;
    const res = await fetch("/api/admin/siege-stats/season", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ seasonId }),
    });
    const data = await res.json();
    setSeasonMsg(res.ok ? `Archiviate ${data.archivedProposals} proposal sotto "${seasonId}". Tabelle svuotate.` : data.error);
    setSeasonId("");
    loadArchives();
    load();
    loadCounts();
  }

  async function loadArchives() {
    const res = await fetch("/api/admin/siege-stats/season?archives=1");
    const data = await res.json();
    setArchives(data.archives || []);
  }

  async function deleteArchive(id) {
    setDeletingArchive(id);
    await fetch(`/api/admin/siege-stats/season?seasonId=${encodeURIComponent(id)}`, { method: "DELETE" });
    setDeletingArchive(null);
    loadArchives();
  }

  useEffect(() => { if (isAdmin) loadArchives(); }, [isAdmin]);

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 14, flexWrap: "wrap" }}>
        <button className={`btn ${subTab === "pending" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("pending")}>
          In attesa{counts && counts.pending > 0 ? ` (${counts.pending})` : ""}
        </button>
        <button className={`btn ${subTab === "update_available" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("update_available")}>
          Aggiornamento disponibile{counts && counts.update_available > 0 ? ` (${counts.update_available})` : ""}
        </button>
        <button
          className={`btn ${subTab === "underperforming" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("underperforming")}
          style={counts && counts.underperforming > 0 && subTab !== "underperforming" ? { borderColor: "var(--red)", color: "var(--red)" } : undefined}
        >
          ⚠️ Da rivedere{counts && counts.underperforming > 0 ? ` (${counts.underperforming})` : ""}
        </button>
        <button className={`btn ${subTab === "approved" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("approved")}>
          Approvate{counts && counts.approved > 0 ? ` (${counts.approved})` : ""}
        </button>
        <button className={`btn ${subTab === "rejected" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("rejected")}>
          Rifiutate{counts && counts.rejected > 0 ? ` (${counts.rejected})` : ""}
        </button>
      </div>

      {(subTab === "pending" || subTab === "update_available" || subTab === "underperforming" || subTab === "rejected") && (
        <div style={{ marginBottom: 14, display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
          {subTab === "pending" && (
            <button className="btn btn-ghost" disabled={purging} onClick={purgeBelowThreshold}>
              {purging && <Spinner />}
              🧹 Pulisci proposal sotto il 90% (create con la soglia vecchia)
            </button>
          )}
          <button className="btn btn-ghost" disabled={proposals.length === 0} onClick={toggleSelectAllProposals}>
            {selectedProposals.size === proposals.length && proposals.length > 0 ? "Deseleziona tutto" : "Seleziona tutto"}
          </button>
          {(subTab === "pending" || subTab === "update_available" || subTab === "rejected") && (
            <button className="btn btn-green" disabled={selectedProposals.size === 0 || bulkApproving} onClick={() => bulkAct("approve")}>
              {bulkApproving && <Spinner />}✓ Approva selezionati ({selectedProposals.size})
            </button>
          )}
          {(subTab === "pending" || subTab === "update_available") && (
            <button
              className="btn btn-danger"
              disabled={selectedProposals.size === 0 || bulkApproving}
              onClick={() => setConfirmBulk("reject")}
            >
              ✕ Rifiuta selezionati ({selectedProposals.size})
            </button>
          )}
          {subTab === "underperforming" && (
            <>
              <button className="btn btn-ghost" disabled={selectedProposals.size === 0 || bulkApproving} onClick={() => bulkAct("dismiss")}>
                {bulkApproving && <Spinner />}Ignora selezionati ({selectedProposals.size})
              </button>
              <button className="btn btn-danger" disabled={selectedProposals.size === 0 || bulkApproving} onClick={() => setConfirmBulk("unpublish")}>
                🗑 Rifiuta e rimuovi selezionati ({selectedProposals.size})
              </button>
            </>
          )}
          {/* Nella scheda "Rifiutate" i Revisori possono riapprovare, ma NON
              eliminare: cancellare fa perdere la memoria del rifiuto e la
              coppia tornerebbe a essere riproposta. Il server rifiuta
              comunque la richiesta di chi non è Admin (14/08/2026, Flora). */}
          {subTab === "rejected" && isAdmin && (
            <button className="btn btn-danger" disabled={selectedProposals.size === 0 || bulkApproving} onClick={() => setConfirmBulk("delete_proposal")}>
              🗑 Elimina definitivamente selezionati ({selectedProposals.size})
            </button>
          )}
        </div>
      )}
      {confirmBulk && (
        <ConfirmModal
          message={
            (confirmBulk === "reject"
              ? `Rifiutare ${selectedProposals.size} counter selezionati?`
              : confirmBulk === "unpublish"
              ? `Rifiutare e RIMUOVERE DAL SITO ${selectedProposals.size} counter selezionati?`
              : `Eliminare definitivamente ${selectedProposals.size} proposal selezionate?`) +
            "\n\n" + selectedProposalLabels.slice(0, 8).join("\n") +
            (selectedProposalLabels.length > 8 ? `\n…e altri ${selectedProposalLabels.length - 8}` : "")
          }
          onConfirm={() => { const a = confirmBulk; setConfirmBulk(null); bulkAct(a); }}
          onCancel={() => setConfirmBulk(null)}
        />
      )}
      {purgeMsg && subTab === "pending" && <p style={{ fontSize: 12.5, color: "var(--text-muted)", marginBottom: 10 }}>{purgeMsg}</p>}

      {loading ? (
        <p style={{ color: "var(--text-faint)" }}>Caricamento...</p>
      ) : proposals.length === 0 ? (
        <p style={{ color: "var(--text-faint)" }}>Nessuna proposal in questa categoria.</p>
      ) : (
        <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          {proposals.map((p) => (
            <div key={`${p.defK}::${p.counterK}`} className="card">
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", flexWrap: "wrap", gap: 8 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  {(subTab === "pending" || subTab === "update_available" || subTab === "underperforming" || subTab === "rejected") && (
                    <input
                      type="checkbox"
                      checked={selectedProposals.has(`${p.defK}::${p.counterK}`)}
                      onChange={() => toggleProposal(`${p.defK}::${p.counterK}`)}
                      style={{ marginRight: 4 }}
                    />
                  )}
                  {p.offenseNames?.map((m, i) => <MonsterCrest key={`o${i}`} name={m} size={30} lead={i === 0} />)}
                  <strong>{p.offenseNames?.join(" / ")}</strong>
                  <span style={{ color: "var(--text-faint)" }}>contro</span>
                  {p.defenseNames?.map((m, i) => <MonsterCrest key={`d${i}`} name={m} size={30} />)}
                  <strong>{p.defenseNames?.join(" / ")}</strong>
                </div>
                <div style={{ fontSize: 13, color: "var(--text-muted)" }}>
                  {Math.round((p.currentWinRate || 0) * 100)}% vittorie attuali
                  {/* Conteggio esplicito: "67%" non dice se sono 2 su 3 o 40
                      su 60 (14/08/2026, Flora). */}
                  {p.total > 0 && (
                    <span style={{ color: "var(--text-faint)" }}>
                      {" "}— {p.wins} {p.wins === 1 ? "vittoria" : "vittorie"}
                      {p.total - p.wins > 0 && `, ${p.total - p.wins} ${p.total - p.wins === 1 ? "sconfitta" : "sconfitte"}`}
                    </span>
                  )}
                  {p.status === "update_available" && (
                    <span style={{ color: "var(--gold)" }}> (approvato a {Math.round((p.approvedWinRate || 0) * 100)}%)</span>
                  )}
                  {p.status === "underperforming" && (
                    <span style={{ color: "var(--red)" }}> (era stato approvato a {Math.round((p.approvedWinRate || 0) * 100)}%, ora sotto il 90%)</span>
                  )}
                  {/* Chi ha perso: le sconfitte non lasciano un replay da cui
                      ricavare la build (si cattura solo il vincitore), quindi
                      senza il nome non si saprebbe nemmeno chi ci ha provato.
                      Serve a capire se il counter è debole o se qualcuno l'ha
                      giocato con la build sbagliata (14/08/2026, Flora). */}
                  {p.losers && Object.keys(p.losers).length > 0 && (
                    <div style={{ fontSize: 12, color: "var(--text-faint)", marginTop: 3 }}>
                      ha perso: {Object.entries(p.losers)
                        .sort((a, b) => b[1] - a[1])
                        .map(([nome, quante]) => (quante > 1 ? `${nome} ×${quante}` : nome))
                        .join(", ")}
                    </div>
                  )}
                </div>
              </div>
              {p.bestVariant && (
                <div style={{ marginTop: 8 }}>
                  <p style={{ fontSize: 11.5, color: "var(--text-faint)" }}>
                    Variante migliore: {p.bestVariant.wins}/{p.bestVariant.total} vittorie con questa build.
                    {p.bestVariant.ownerNick && (
                      <>
                        {" · giocata da "}
                        <span className="f-mono" style={{ color: "var(--text-muted)" }}>{p.bestVariant.ownerNick}</span>
                      </>
                    )}
                  </p>
                  {p.variantSummary?.length > 1 && (
                    <div style={{ marginTop: 6, marginBottom: 4 }}>
                      <div className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)", marginBottom: 4 }}>
                        CONFRONTO BUILD ({p.variantSummary.length} viste dai replay aperti)
                      </div>
                      <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                        {p.variantSummary.map((v) => (
                          <span
                            key={v.buildHash}
                            title={v.isBest ? "Build scelta come migliore" : "Altra build vista per questo matchup"}
                            style={{
                              fontSize: 11.5, padding: "3px 8px", borderRadius: 6,
                              background: v.isBest ? "var(--gold)" : "var(--bg-soft)",
                              color: v.isBest ? "#1a1408" : "var(--text-muted)",
                              fontWeight: v.isBest ? 600 : 400,
                            }}
                          >
                            {v.isBest && "★ "}
                            {v.ownerNick || "sconosciuto"}: {v.wins}/{v.total}
                            {v.teamEff != null && (
                              <span style={{ opacity: 0.75 }}> · eff {v.teamEff}%</span>
                            )}
                          </span>
                        ))}
                      </div>
                    </div>
                  )}
                  {p.bestVariant.units?.some((u) => u.runes || u.artifactLeft?.length || u.artifactRight?.length) ? (
                    <div style={{ display: "flex", flexDirection: "column", gap: 4, marginTop: 6 }}>
                      {p.bestVariant.units.map((u, i) => (
                        <div key={i} style={{ fontSize: 12, background: "var(--bg-soft)", borderRadius: 6, padding: "6px 8px" }}>
                          <strong>{u.name}</strong>
                          {/* SPD reale in battaglia (torre gilda +15% già
                              inclusa): serve a scartare al volo i counter
                              troppo lenti che hanno vinto per fortuna. */}
                          {u.combatStats?.spdCombat != null && (
                            <span className="f-mono" style={{ color: "var(--gold)", fontSize: 11.5 }}> ⚡{u.combatStats.spdCombat}</span>
                          )}
                          <span style={{ color: "var(--text-faint)" }}> — Rune: </span>{u.runes || "—"}
                          {u.artifactLeft?.length > 0 && <span style={{ color: "var(--text-faint)" }}> · Attributo: {u.artifactLeft.join(", ")}</span>}
                          {u.artifactRight?.length > 0 && <span style={{ color: "var(--text-faint)" }}> · Tipo: {u.artifactRight.join(", ")}</span>}
                        </div>
                      ))}
                    </div>
                  ) : (
                    <p style={{ fontSize: 11.5, color: "var(--text-faint)", fontStyle: "italic" }}>
                      Nessuna build trovata (nessuno ha ancora aperto il replay completo di questa battaglia) — rune/artefatti da completare a mano dopo l'approvazione.
                    </p>
                  )}
                </div>
              )}
              {(subTab === "pending" || subTab === "update_available" || subTab === "rejected") && (
                <div style={{ marginTop: 10, display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  <span style={{ fontSize: 11.5, color: "var(--text-faint)" }}>Tag:</span>
                  <CounterTagPicker
                    value={tagByKey[`${p.defK}::${p.counterK}`] ?? p.counterTag ?? "main"}
                    onChange={(t) => setTagByKey((m) => ({ ...m, [`${p.defK}::${p.counterK}`]: t }))}
                  />
                </div>
              )}
              {(subTab === "pending" || subTab === "update_available") && (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button className="btn btn-gold" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => act(p, "approve")}>
                    {subTab === "update_available" ? "Aggiorna approvazione" : "Approva"}
                  </button>
                  <button className="btn btn-ghost" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => setEditingProposal(p)}>✎ Modifica e approva</button>
                  <button className="btn btn-danger" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => act(p, "reject")}>Rifiuta</button>
                </div>
              )}
              {subTab === "underperforming" && (
                <div style={{ display: "flex", gap: 8, marginTop: 10, alignItems: "center", flexWrap: "wrap" }}>
                  {p.defId && (
                    <a className="btn btn-ghost" href={`/defs/${p.defId}`} target="_blank" rel="noopener noreferrer">Vai alla Difesa</a>
                  )}
                  <button className="btn btn-gold" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => setEditingProposal(p)}>✎ Modifica e approva</button>
                  <button className="btn btn-ghost" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => act(p, "dismiss")}>Ignora (tienilo com'è)</button>
                  <button className="btn btn-danger" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => act(p, "unpublish")}>🗑 Rifiuta e rimuovi dal sito</button>
                </div>
              )}
              {subTab === "rejected" && (
                <div style={{ display: "flex", gap: 8, marginTop: 10 }}>
                  <button className="btn btn-gold" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => act(p, "approve")}>Approva</button>
                  <button className="btn btn-ghost" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => setEditingProposal(p)}>✎ Modifica e approva</button>
                  {isAdmin && <button className="btn btn-danger" disabled={busyKey === `${p.defK}::${p.counterK}`} onClick={() => act(p, "delete_proposal")}>🗑 Elimina definitivamente</button>}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {isAdmin && (
        <div className="card" style={{ marginTop: 24 }}>
          <div className="section-label">Fine Season</div>
          <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 12 }}>
            Archivia tutte le statistiche cross-player (non le Difese/Counter già pubblicati, quelli restano) sotto
            un nome stagione, poi svuota i contatori per ripartire puliti. Scarica prima un backup se vuoi una copia
            extra oltre all'archivio automatico.
          </p>
          <button className="btn btn-ghost" style={{ marginBottom: 10 }} onClick={downloadBackup}>⬇ Scarica backup statistiche</button>
          <div style={{ display: "flex", gap: 8, alignItems: "center", flexWrap: "wrap" }}>
            <input
              value={seasonId}
              onChange={(e) => setSeasonId(e.target.value)}
              placeholder='es. "2026S15"'
              style={{ maxWidth: 200 }}
            />
            <button className="btn btn-gold" disabled={!seasonId.trim()} onClick={() => setConfirmSeasonEnd(true)}>Archivia e svuota</button>
          </div>
          {seasonMsg && <p style={{ fontSize: 13, color: "var(--green)", marginTop: 8 }}>{seasonMsg}</p>}

          {archives.length > 0 && (
            <div style={{ marginTop: 16 }}>
              <div style={{ fontSize: 12, color: "var(--text-faint)", marginBottom: 6 }}>Archiviazioni esistenti (es. quelle di prova possono essere eliminate):</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                {archives.map((a) => (
                  <div key={a.seasonId} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 13, background: "var(--bg-soft)", borderRadius: 6, padding: "6px 10px" }}>
                    <span>{a.seasonId} — {a.proposals?.length ?? 0} proposal, {dataOraIt(a.archivedAt)}</span>
                    <button className="btn btn-ghost" disabled={deletingArchive === a.seasonId} onClick={() => deleteArchive(a.seasonId)}>🗑 Elimina</button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {confirmSeasonEnd && (
        <ConfirmModal
          message={`Archiviare tutte le statistiche cross-player sotto "${seasonId}" e svuotare i contatori? Le Difese/Counter già pubblicati non vengono toccati. Non si può annullare.`}
          confirmLabel="Archivia e svuota"
          onConfirm={doSeasonEnd}
          onCancel={() => setConfirmSeasonEnd(false)}
        />
      )}
      {editingProposal && (() => {
        // Corretto il 14/08/2026 (Flora): il form partiva con dati grezzi
        // invece che con quelli del log — leader MAI spuntato (il nome
        // stava in un campo a parte, mai scritto dentro units[].lead, che
        // è dove il form guarda) e ordine turni = ordine posizione squadra
        // invece dell'ordine vero per SPD di combattimento. Chi apriva
        // "Modifica e approva" pubblicava quindi dati diversi da quelli
        // dell'approvazione diretta.
        const rawUnits = editingProposal.bestVariant?.units || editingProposal.offenseNames.map((name) => ({
          name, lead: false, runes: "", stats: "", statsFlexible: false, statsMinText: "",
          artifactLeft: [], artifactRight: [], notes: [""],
        }));
        // Leader dal log: l'unità già marcata `lead` nella variante; se
        // manca (dati vecchi) si ripiega sul primo, come fa l'approvazione.
        const leadName = rawUnits.find((u) => u.lead)?.name || editingProposal.offenseNames[0];
        const units = rawUnits.map((u) => ({ ...u, lead: u.name === leadName }));
        // Stesso identico criterio di turnOrderBySpd (lib/siegeStats.js):
        // SPD di combattimento (torre + leader + set), mai l'ordine squadra.
        const spdOf = (u) => u?.combatStats?.spdCombat ?? u?.combatStats?.spd ?? u?.spd;
        const turnOrder = units.every((u) => typeof spdOf(u) === "number" && spdOf(u) > 0)
          ? [...units].sort((a, b) => spdOf(b) - spdOf(a)).map((u) => u.name)
          : editingProposal.offenseNames;

        return (
          <Modal title={`Modifica e approva — ${editingProposal.offenseNames.join(" / ")} contro ${editingProposal.defenseNames.join(" / ")}`} onClose={() => setEditingProposal(null)} wide>
            <CounterForm
              defMonsters={editingProposal.defenseNames}
              initial={{
                offense: editingProposal.offenseNames,
                lead: leadName,
                turnOrder,
                units,
                focus: [],
                strategy: `Proposto dal sistema Siege Log: ${Math.round((editingProposal.currentWinRate || 0) * 100)}% vittorie su tutte le sieges osservate. Controlla comunque rune/artefatti/strategia.`,
                warning: "",
                video: null,
                images: [],
              }}
              onSubmit={approveWithOverride}
              onCancel={() => setEditingProposal(null)}
              initialTag={tagByKey[`${editingProposal.defK}::${editingProposal.counterK}`] ?? editingProposal.counterTag ?? "main"}
            />
          </Modal>
        );
      })()}
    </div>
  );
}

function ContentTab() {
  const [subTab, setSubTab] = useState("pending"); // pending | duplicates | all

  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 16 }}>
        <button className={`btn ${subTab === "pending" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("pending")}>In attesa di approvazione</button>
        <button className={`btn ${subTab === "duplicates" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("duplicates")}>Difese doppie</button>
        <button className={`btn ${subTab === "all" ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab("all")}>Tutte / elimina in blocco</button>
      </div>
      {subTab === "pending" && <PendingApprovalsSection />}
      {subTab === "duplicates" && <DuplicateDefsSection />}
      {subTab === "all" && <AllContentSection />}
    </div>
  );
}

function DuplicateDefsSection() {
  const [defs, setDefs] = useState([]);
  const [loading, setLoading] = useState(true);
  const [merging, setMerging] = useState(null);
  const [canonicalMap, setCanonicalMap] = useState({});

  function load() {
    setLoading(true);
    Promise.all([
      fetch("/api/defs").then((r) => r.json()),
      fetch("/api/admin/monsters/twins").then((r) => r.json()),
    ]).then(([d, tw]) => {
      const map = {};
      for (const p of tw.pairs || []) {
        map[normalizeMonsterName(p.canonical)] = p.canonical;
        for (const a of p.alts) map[normalizeMonsterName(a)] = p.canonical;
      }
      setCanonicalMap(map);
      setDefs(d.defs || []);
      setLoading(false);
    });
  }
  useEffect(load, []);

  // Stesso mostro conta uguale a prescindere da ordine/accenti/maiuscole —
  // stessa logica usata per il roster e la ricerca mostri.
  function keyFor(d) {
    // Passa per il nome canonico: due difese che differiscono solo per la
    // versione (collab o normale) dello stesso mostro sono la STESSA difesa
    // e vanno riconosciute come doppie, altrimenti restano separate per
    // sempre anche dopo aver registrato la coppia.
    return d.monsters
      .map((m) => normalizeMonsterName(canonicalMap[normalizeMonsterName(m)] || m))
      .sort()
      .join("|");
  }

  const groups = {};
  for (const d of defs) {
    const k = keyFor(d);
    (groups[k] ||= []).push(d);
  }
  const duplicateGroups = Object.values(groups).filter((g) => g.length > 1);

  async function mergeGroup(group) {
    // Tiene quella con più Counter (a parità, la prima creata).
    const sorted = [...group].sort((a, b) => b.counters.length - a.counters.length || a.createdAt - b.createdAt);
    const [keep, ...sources] = sorted;
    setMerging(keep.id);
    await fetch("/api/admin/merge-defs", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ keepId: keep.id, sourceIds: sources.map((s) => s.id) }),
    });
    setMerging(null);
    load();
  }

  return (
    <div>
      <p style={{ color: "var(--text-faint)", fontSize: 12.5, marginBottom: 16 }}>
        ⚠️ Consiglio: fai un <strong>Backup</strong> (tab apposita qui sopra) prima di unire — l'unione non si può
        annullare.
      </p>
      {loading && <p style={{ color: "var(--text-faint)", fontSize: 13.5 }}>Controllo...</p>}
      {!loading && duplicateGroups.length === 0 && (
        <p style={{ color: "var(--text-faint)", fontSize: 13.5 }}>Nessuna Difesa doppia trovata. 🎉</p>
      )}
      {duplicateGroups.map((group, i) => (
        <div key={i} className="card" style={{ marginBottom: 12 }}>
          <div className="section-label" style={{ marginBottom: 8 }}>
            {group.length} copie di questa Difesa ({group.reduce((s, d) => s + d.counters.length, 0)} counter in totale)
          </div>
          {group.map((d) => (
            <div key={d.id} style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 6 }}>
              {d.monsters.map((m, j) => <MonsterCrest key={j} name={m} size={30} />)}
              <span style={{ fontSize: 13 }}>{d.monsters.join(" / ")}</span>
              <span className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>({d.counters.length} counter)</span>
            </div>
          ))}
          <button className="btn btn-primary" disabled={merging} onClick={() => mergeGroup(group)} style={{ marginTop: 6 }}>
            {merging ? "Unione in corso..." : "🔗 Unisci tutte in una"}
          </button>
        </div>
      ))}
    </div>
  );
}

function PendingApprovalsSection() {
  const [defs, setDefs] = useState([]);
  const router = useRouter();
  const searchParams = useSearchParams();
  // La ricerca vive nell'URL (?q=...), non solo in memoria — così tornando
  // indietro o ricaricando la pagina si ritrova la ricerca fatta.
  const [query, setQuery] = useState(searchParams.get("q") || "");
  useEffect(() => { setQuery(searchParams.get("q") || ""); }, [searchParams]);
  function updateQuery(v) {
    setQuery(v);
    const params = new URLSearchParams(searchParams.toString());
    if (v) params.set("q", v); else params.delete("q");
    router.replace(`/admin${params.toString() ? `?${params}` : ""}`, { scroll: false });
  }
  const [managerNicknames, setManagerNicknames] = useState([]);
  const [expanded, setExpanded] = useState(new Set());
  const [editingDef, setEditingDef] = useState(null);
  const [editingCounter, setEditingCounter] = useState(null);
  const [tagBusyId, setTagBusyId] = useState(null); // counter il cui tag è in aggiornamento
  const [addingCounterToDef, setAddingCounterToDef] = useState(null);
  const [counterTemplate, setCounterTemplate] = useState(null);
  const [showTemplatePicker, setShowTemplatePicker] = useState(false);
  const [confirmRejectDef, setConfirmRejectDef] = useState(null);
  const [confirmRejectCounter, setConfirmRejectCounter] = useState(null);

  useEffect(() => {
    fetch("/api/managers").then((r) => r.json()).then((d) => setManagerNicknames(d.nicknames || [])).catch(() => {});
  }, []);

  function load() {
    fetch("/api/defs").then((r) => r.json()).then((d) => {
      setDefs(d.defs || []);
      // Apre da sole le Difese che hanno qualcosa da approvare, così si
      // vede subito il contenuto senza dover cliccare per espandere.
      setExpanded(new Set((d.defs || []).filter((def) => def.status === "pending" || def.counters.some((c) => c.status === "pending")).map((def) => def.id)));
    });
  }
  useEffect(load, []);

  function toggle(id) {
    setExpanded((prev) => { const n = new Set(prev); n.has(id) ? n.delete(id) : n.add(id); return n; });
  }

  async function approveDef(id) {
    await fetch(`/api/defs/${id}`, { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "approved" }) });
    load();
  }
  async function rejectDef(id) {
    await fetch(`/api/defs/${id}`, { method: "DELETE" });
    setConfirmRejectDef(null);
    load();
  }
  async function submitEditDef({ m1, m2, m3, desc }) {
    const res = await fetch(`/api/defs/${editingDef.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ m1, m2, m3, desc }),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    setEditingDef(null);
    load();
    return {};
  }

  async function approveCounter(id) {
    await fetch(`/api/counters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "approved" }) });
    load();
  }
  // Cambio rapido del tag MAIN COUNTER / ALTERNATIVA direttamente dall'elenco.
  async function changeCounterTag(id, tag) {
    setTagBusyId(id);
    await fetch(`/api/counters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ tag }) });
    setTagBusyId(null);
    load();
  }
  async function rejectCounter(defId, id) {
    await fetch(`/api/counters/${id}`, { method: "DELETE" });
    setConfirmRejectCounter(null);
    load();
  }
  async function submitEditCounter(payload) {
    const res = await fetch(`/api/counters/${editingCounter.id}`, {
      method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    setEditingCounter(null);
    load();
    return {};
  }
  async function submitAddCounter(payload) {
    const res = await fetch(`/api/defs/${addingCounterToDef.id}/counters`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(payload),
    });
    const data = await res.json();
    if (!res.ok) return { error: data.error };
    setAddingCounterToDef(null);
    setCounterTemplate(null);
    load();
    return {};
  }

  const totalPending = defs.filter((d) => d.status === "pending").length + defs.reduce((sum, d) => sum + d.counters.filter((c) => c.status === "pending").length, 0);

  const qTokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  // Ogni "parola" cercata (anche più di una — 1, 2 o tutti e 3 i mostri di
  // una squadra) deve trovarsi in ALMENO uno dei nomi, non serve scriverli
  // nell'ordine esatto né tutti insieme.
  function teamMatchesQuery(names) {
    return qTokens.every((t) => names.some((m) => m.toLowerCase().includes(t)));
  }
  const filteredDefs = (qTokens.length
    ? defs.filter((d) => teamMatchesQuery(d.monsters) || d.counters.some((c) => teamMatchesQuery(c.offense)))
    : defs
  ).slice().sort((a, b) => {
    const aNeeds = a.status === "pending" || a.counters.some((c) => c.status === "pending");
    const bNeeds = b.status === "pending" || b.counters.some((c) => c.status === "pending");
    if (aNeeds !== bNeeds) return aNeeds ? -1 : 1; // chi ha bisogno di attenzione va prima
    return (a.monsters[0] || "").localeCompare(b.monsters[0] || "");
  });

  return (
    <div>
      <input
        placeholder="Cerca per mostro (difesa o counter)..."
        value={query}
        onChange={(e) => updateQuery(e.target.value)}
        style={{ marginBottom: 14 }}
      />
      {totalPending === 0 && <p style={{ color: "var(--text-faint)", fontSize: 13.5 }}>Niente in attesa — tutto approvato. 🎉</p>}

      {filteredDefs.map((d) => {
        const pendingCounterCount = d.counters.filter((c) => c.status === "pending").length;
        const needsAttention = d.status === "pending" || pendingCounterCount > 0;
        if (!needsAttention && d.counters.length === 0) return null;
        return (
          <div key={d.id} style={{ borderBottom: "1px solid var(--border-soft)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: needsAttention ? "var(--ember-soft)" : "var(--bg-soft)" }}>
              <button onClick={() => toggle(d.id)} style={{ background: "none", border: "none", color: "var(--text-faint)" }}>
                {expanded.has(d.id) ? "▼" : "▶"}
              </button>
              {d.monsters.map((m, i) => <MonsterCrest key={i} name={m} size={30} />)}
              <span style={{ flex: 1, fontSize: 13.5 }}>{d.monsters.join(" / ")}</span>
              {d.status === "pending" && <span title="In attesa di approvazione" style={{ color: "var(--ember)", fontWeight: 700 }}>❗</span>}
              {d.status === "pending" ? (
                <div style={{ display: "flex", gap: 6 }}>
                  <button className="btn btn-ghost" onClick={() => setEditingDef(d)}>✎</button>
                  <button className="btn btn-ghost" onClick={() => setAddingCounterToDef(d)}>+ Counter</button>
                  <button className="btn btn-ghost" onClick={() => { setAddingCounterToDef(d); setShowTemplatePicker(true); }}>📋 Da esistente</button>
                  <button className="btn btn-green" onClick={() => approveDef(d.id)}>✓ Approva</button>
                  <button className="btn btn-danger" onClick={() => setConfirmRejectDef(d)}>✕ Rifiuta</button>
                </div>
              ) : (
                <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                  <button className="btn btn-ghost" onClick={() => setEditingDef(d)}>✎</button>
                  <button className="btn btn-ghost" onClick={() => setAddingCounterToDef(d)}>+ Counter</button>
                  <button className="btn btn-ghost" onClick={() => { setAddingCounterToDef(d); setShowTemplatePicker(true); }}>📋 Da esistente</button>
                  {pendingCounterCount > 0 && <span className="badge badge-pending">{pendingCounterCount} counter in attesa</span>}
                </div>
              )}
            </div>

            {expanded.has(d.id) && d.counters.map((c) => (
              <div
                key={c.id}
                style={{
                  display: "flex", alignItems: "center", gap: 8, padding: "8px 12px 8px 40px",
                  background: c.status === "pending" ? "rgba(255,106,53,.06)" : "transparent",
                }}
              >
                {(c.lead ? [c.lead, ...c.offense.filter((m) => m !== c.lead)] : c.offense).map((m, i) => <MonsterCrest key={i} name={m} size={28} lead={m === c.lead} />)}
                {c.units?.[3] && <MonsterCrest name={c.units[3].name} size={28} />}
                <span style={{ flex: 1, fontSize: 12.5 }}>{c.offense.join(" · ")}{c.units?.[3] && ` / ${c.units[3].name}`}</span>
                {!c.units?.some((u) => u.runes || u.artifactLeft?.length || u.artifactRight?.length) && (
                  <span className="badge" style={{ color: "var(--gold)", border: "1px solid var(--gold)" }}>⚠️ Rune mancanti</span>
                )}
                <CounterTagSwitch tag={c.tag} onChange={(t) => changeCounterTag(c.id, t)} busy={tagBusyId === c.id} />
                <span className="f-mono" style={{ fontSize: 10, color: "var(--text-faint)" }}>{formatNickname(counterAuthorLabel(c), managerNicknames.includes(c.authorNickname))}</span>
                {c.status === "approved" && c.approvedByNickname && c.approvedByNickname !== c.authorNickname && (
                  <span className="f-mono" style={{ fontSize: 10, color: "var(--green)" }}>
                    · Appr. da {formatNickname(displayAuthorName(c.approvedByNickname), managerNicknames.includes(c.approvedByNickname))}
                  </span>
                )}
                {c.status === "pending" && <span title="In attesa di approvazione" style={{ color: "var(--ember)", fontWeight: 700 }}>❗</span>}
                {c.status === "pending" ? (
                  <div style={{ display: "flex", gap: 6 }}>
                    <button className="btn btn-ghost" onClick={() => setEditingCounter({ ...c, __defMonsters: d.monsters })}>✎</button>
                    <button className="btn btn-green" onClick={() => approveCounter(c.id)}>✓</button>
                    <button className="btn btn-danger" onClick={() => setConfirmRejectCounter(c)}>✕</button>
                  </div>
                ) : (
                  <div style={{ display: "flex", gap: 6, alignItems: "center" }}>
                    <button className="btn btn-ghost" onClick={() => setEditingCounter({ ...c, __defMonsters: d.monsters })}>✎</button>
                    <button className="btn btn-danger" onClick={() => setConfirmRejectCounter(c)}>🗑</button>
                    <span className="badge badge-approved">approvato</span>
                  </div>
                )}
              </div>
            ))}
          </div>
        );
      })}

      {editingDef && (
        <Modal title={`Modifica difesa — ${editingDef.monsters.join(" / ")}`} onClose={() => setEditingDef(null)}>
          <DefForm initial={editingDef} onSubmit={submitEditDef} onCancel={() => setEditingDef(null)} />
        </Modal>
      )}
      {editingCounter && (
        <Modal title="Modifica counter" onClose={() => setEditingCounter(null)} wide>
          <CounterForm defMonsters={editingCounter.__defMonsters || editingCounter.offense} initial={editingCounter} isEdit onSubmit={submitEditCounter} onCancel={() => setEditingCounter(null)} />
        </Modal>
      )}
      {addingCounterToDef && !showTemplatePicker && (
        <Modal title={`Aggiungi counter — ${addingCounterToDef.monsters.join(" / ")}`} onClose={() => { setAddingCounterToDef(null); setCounterTemplate(null); }} wide>
          <CounterForm
            defMonsters={addingCounterToDef.monsters}
            initial={counterTemplate}
            onSubmit={submitAddCounter}
            onCancel={() => { setAddingCounterToDef(null); setCounterTemplate(null); }}
          />
        </Modal>
      )}
      {showTemplatePicker && (
        <Modal title="Parti da un counter esistente" onClose={() => { setShowTemplatePicker(false); setAddingCounterToDef(null); }} wide>
          <CounterTemplatePicker
            onClose={() => { setShowTemplatePicker(false); setAddingCounterToDef(null); }}
            onSelect={(sourceCounter) => {
              // Stessa logica della home: copia tutto tranne Focus (riguardava
              // i bersagli dell'altra Difesa) e gli allegati.
              setCounterTemplate({
                units: sourceCounter.units.map((u) => ({ ...u })),
                turnOrder: [...sourceCounter.turnOrder],
                focus: [],
                strategy: sourceCounter.strategy,
                warning: sourceCounter.warning || "",
                video: sourceCounter.video || "",
                images: [],
              });
              setShowTemplatePicker(false);
            }}
          />
        </Modal>
      )}
      {confirmRejectDef && (
        <ConfirmModal
          message={`Rifiutare (eliminare) la difesa ${confirmRejectDef.monsters.join(" / ")} e i suoi counter? Non si può annullare.`}
          confirmLabel="Rifiuta"
          onConfirm={() => rejectDef(confirmRejectDef.id)}
          onCancel={() => setConfirmRejectDef(null)}
        />
      )}
      {confirmRejectCounter && (
        <ConfirmModal
          message={
            confirmRejectCounter.status === "pending"
              ? `Rifiutare (eliminare) il counter ${confirmRejectCounter.offense.join(" / ")}? Non si può annullare.`
              : `Eliminare il counter già approvato ${confirmRejectCounter.offense.join(" / ")}? Non si può annullare.`
          }
          confirmLabel={confirmRejectCounter.status === "pending" ? "Rifiuta" : "Elimina"}
          onConfirm={() => rejectCounter(confirmRejectCounter.defId, confirmRejectCounter.id)}
          onCancel={() => setConfirmRejectCounter(null)}
        />
      )}
    </div>
  );
}

function AllContentSection() {
  const [defs, setDefs] = useState([]);
  const [selectedDefs, setSelectedDefs] = useState(new Set());
  const [selectedCounters, setSelectedCounters] = useState(new Set());
  const [expanded, setExpanded] = useState(new Set());
  const [confirmOpen, setConfirmOpen] = useState(false);

  useEffect(() => { fetch("/api/defs").then((r) => r.json()).then((d) => setDefs(d.defs || [])); }, []);

  function toggleSet(setter, key) {
    setter((prev) => { const n = new Set(prev); n.has(key) ? n.delete(key) : n.add(key); return n; });
  }

  const total = selectedDefs.size + selectedCounters.size;
  const allSelected = defs.length > 0 && defs.every((d) => selectedDefs.has(d.id));

  function toggleSelectAll() {
    setSelectedDefs(allSelected ? new Set() : new Set(defs.map((d) => d.id)));
    setSelectedCounters(new Set());
  }

  async function bulkDelete() {
    const counters = [...selectedCounters].map((key) => { const [defId, counterId] = key.split("::"); return { defId, counterId }; });
    await fetch("/api/admin/bulk-delete", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ defIds: [...selectedDefs], counters }),
    });
    setSelectedDefs(new Set()); setSelectedCounters(new Set()); setConfirmOpen(false);
    fetch("/api/defs").then((r) => r.json()).then((d) => setDefs(d.defs || []));
  }

  async function bulkApprove() {
    const counterIds = [...selectedCounters].map((key) => key.split("::")[1]);
    await Promise.all(counterIds.map((id) =>
      fetch(`/api/counters/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ status: "approved" }) })
    ));
    setSelectedCounters(new Set());
    fetch("/api/defs").then((r) => r.json()).then((d) => setDefs(d.defs || []));
  }

  function missingBuild(c) {
    return !c.units?.some((u) => u.runes || u.artifactLeft?.length || u.artifactRight?.length);
  }

  // Quanti dei counter selezionati sono lavoro umano (scritti a mano, oppure
  // arrivati dal log ma poi corretti da qualcuno): quelli, a differenza dei
  // counter da Siege Log, non si rigenerano reimportando.
  const manualSelectedCount = defs.reduce((sum, d) => {
    const defSelected = selectedDefs.has(d.id);
    return sum + (d.counters || []).filter((c) => {
      const selected = defSelected || selectedCounters.has(`${d.id}::${c.id}`);
      const isHuman = c.authorNickname !== "Siege Log" || c.manuallyEdited;
      return selected && isHuman;
    }).length;
  }, 0);

  const pendingCounterKeys = defs.flatMap((d) => (d.counters || []).filter((c) => c.status === "pending").map((c) => `${d.id}::${c.id}`));
  const allPendingCountersSelected = pendingCounterKeys.length > 0 && pendingCounterKeys.every((k) => selectedCounters.has(k));

  function toggleSelectAllPendingCounters() {
    if (allPendingCountersSelected) {
      setSelectedCounters(new Set());
      return;
    }
    setSelectedCounters(new Set(pendingCounterKeys));
    // Espande automaticamente le Difese coinvolte, altrimenti la selezione
    // non si vede da nessuna parte finché non apri tu ogni singola card.
    setExpanded((prev) => {
      const next = new Set(prev);
      for (const d of defs) {
        if ((d.counters || []).some((c) => c.status === "pending")) next.add(d.id);
      }
      return next;
    });
  }

  return (
    <div>
      <div style={{ display: "flex", justifyContent: "space-between", marginBottom: 14, flexWrap: "wrap", gap: 8 }}>
        <div className="section-label">Difese e Counter ({defs.length} difese)</div>
        <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
          <button className="btn btn-ghost" onClick={toggleSelectAll} disabled={defs.length === 0}>
            {allSelected ? "Deseleziona tutto" : "Seleziona tutte le Difese"}
          </button>
          <button className="btn btn-ghost" onClick={toggleSelectAllPendingCounters} disabled={pendingCounterKeys.length === 0}>
            {allPendingCountersSelected ? "Deseleziona counter in attesa" : `Seleziona tutti i counter in attesa (${pendingCounterKeys.length})`}
          </button>
          <button className="btn btn-green" disabled={selectedCounters.size === 0} onClick={bulkApprove}>✓ Approva selezionati ({selectedCounters.size})</button>
          <button className="btn btn-danger" disabled={total === 0} onClick={() => setConfirmOpen(true)}>🗑 Elimina selezionati ({total})</button>
        </div>
      </div>
      {defs.map((d) => (
        <div key={d.id} style={{ borderBottom: "1px solid var(--border-soft)" }}>
          <div style={{ display: "flex", alignItems: "center", gap: 8, padding: "10px 12px", background: "var(--bg-soft)" }}>
            <input type="checkbox" checked={selectedDefs.has(d.id)} onChange={() => toggleSet(setSelectedDefs, d.id)} />
            <button onClick={() => toggleSet(setExpanded, d.id)} style={{ background: "none", border: "none", color: "var(--text-faint)" }}>
              {expanded.has(d.id) ? "▼" : "▶"}
            </button>
            <span style={{ flex: 1 }}>{d.monsters.join(" / ")}</span>
            <span className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>{d.counters.length} counter</span>
          </div>
          {expanded.has(d.id) && d.counters.map((c) => {
            const key = `${d.id}::${c.id}`;
            return (
              <div key={c.id} style={{ display: "flex", alignItems: "center", gap: 8, padding: "7px 12px 7px 40px", flexWrap: "wrap" }}>
                <input type="checkbox" checked={selectedCounters.has(key)} disabled={selectedDefs.has(d.id)} onChange={() => toggleSet(setSelectedCounters, key)} />
                <span style={{ flex: 1, minWidth: 180, fontSize: 12.5 }}>{c.offense.join(" · ")}{c.units?.[3] && ` / ${c.units[3].name}`}</span>
                {/* Chi l'ha proposto e chi l'ha approvato: senza questi non si
                    capisce cosa si sta per eliminare in blocco (roba dal log,
                    rigenerabile, oppure lavoro scritto a mano da qualcuno). */}
                <span className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)", whiteSpace: "nowrap" }}>
                  {counterAuthorLabel(c)}
                </span>
                {c.approvedByNickname && c.approvedByNickname !== c.authorNickname && (
                  <span className="f-mono" style={{ fontSize: 10.5, color: "var(--green)", whiteSpace: "nowrap" }}>
                    · Appr. da {displayAuthorName(c.approvedByNickname)}
                  </span>
                )}
                {missingBuild(c) && <span className="badge" style={{ background: "var(--gold-soft, transparent)", color: "var(--gold)", border: "1px solid var(--gold)" }}>⚠️ Rune mancanti</span>}
                <span className={`badge ${c.status === "approved" ? "badge-approved" : "badge-pending"}`}>{c.status}</span>
              </div>
            );
          })}
        </div>
      ))}
      {confirmOpen && (
        <ConfirmModal
          message={
            `Eliminare ${selectedDefs.size} difese e ${selectedCounters.size} counter singoli? Non si può annullare.` +
            (manualSelectedCount > 0
              ? `\n\n⚠️ ${manualSelectedCount} dei counter selezionati sono scritti o corretti a mano: NON si rigenerano dal log.`
              : "")
          }
          onConfirm={bulkDelete}
          onCancel={() => setConfirmOpen(false)}
        />
      )}
    </div>
  );
}
