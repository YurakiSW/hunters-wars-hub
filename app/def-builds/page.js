"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Header from "../../components/Header";
import MonsterCrest from "../../components/MonsterCrest";
import Modal from "../../components/Modal";
import ConfirmModal from "../../components/ConfirmModal";
import UnitBuildView from "../../components/UnitBuildView";
import LoadingScreen from "../../components/LoadingScreen";
import Sticker from "../../components/Sticker";
import { due } from "../../lib/format";
import DeckSheet from "../../components/deck/DeckSheet";
import { useMonsterIndex } from "../../components/deck/GameBits";
import { TeamTile, copyText } from "../../components/team/TeamBits";
import { formatNickname, formatTeamForChat } from "../../lib/textUtils";

// DEF BUILDS (13/12/2026, Flora): una scheda per ogni squadra di difesa siege,
// con la copia che va meglio e come è runata. Visibile a tutti i membri
// approvati; modificano ed eliminano Admin e Revisori (come i Counter).
// I dati li manda da solo il plugin SWEX — vedi lib/defBuilds.js.

function fmtDate(t) {
  if (!t) return "?";
  const d = new Date(t);
  return `${due(d.getDate())}/${due(d.getMonth() + 1)} ${due(d.getHours())}:${due(d.getMinutes())}`;
}
const pct = (w, t) => (t ? `${Math.round((w / t) * 100)}%` : "—");

export default function DefBuildsPage() {
  const router = useRouter();
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null);
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(null);       // scheda aperta in dettaglio (la build scelta)
  const [openGroup, setOpenGroup] = useState(null); // tutte le build dello stesso team
  const [editing, setEditing] = useState(null); // scheda in modifica
  const [deleting, setDeleting] = useState(null);
  const [view, setView] = useState("live");   // "live" = difese attive, "archive" = eliminate in gioco, "teams" = consigliate
  const [teams, setTeams] = useState([]);      // difese di "I miei team" approvate da un Admin
  const [openTeam, setOpenTeam] = useState(null);
  const idx = useMonsterIndex();
  const [arch, setArch] = useState([]);

  function reload() {
    fetch("/api/def-teams").then((r) => r.json()).then((d) => setTeams(d.teams || [])).catch(() => {});
    fetch("/api/def-builds/archive").then((r) => r.json()).then((d) => setArch(d.cards || [])).catch(() => {});
    fetch("/api/def-builds").then((r) => r.json()).then((d) => {
      if (d.error) return setData({ cards: [], proposals: 0, missing: { open: [], touch: [] }, siegeCount: 0 });
      setData(d);
    });
  }

  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => {
      if (!d.user) return router.push("/login");
      if (d.user.status !== "approved") return router.push("/pending");
      setUser(d.user);
    });
    reload();
  }, []);

  if (!user || !data) return <LoadingScreen />;
  const canManage = ["admin", "reviewer", "siege_leader"].includes(user.role);

  const tokens = query.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const matches = (c) => tokens.every((t) => c.monsters.some((m) => m.toLowerCase().includes(t)) || (c.owner || "").toLowerCase().includes(t));
  const archive = view === "archive";
  const cards = (archive ? arch : data.cards).filter(matches);
  const proposals = cards.filter((c) => c.proposalFor);
  const normal = cards.filter((c) => !c.proposalFor);
  const manualById = new Map(data.cards.map((c) => [c.id, c]));

  // Una scheda per team (Flora, 24/12/2026): stessi mostri + stesso leader.
  // Le build diverse (set da 4 diversi) stanno DENTRO la scheda e si scelgono
  // con i tastini; si apre sulla build con il WR migliore.
  const wr = (c) => (c.total ? c.w / c.total : 0);
  const groupMap = new Map();
  for (const c of normal) {
    const k = c.teamKey || c.monsters.join("|");
    if (!groupMap.has(k)) groupMap.set(k, []);
    groupMap.get(k).push(c);
  }
  const groups = [...groupMap.values()].map((g) => g.sort((a, b) => wr(b) - wr(a) || b.total - a.total));
  function openCard(c, group) { setOpen(c); setOpenGroup(group && group.length > 1 ? group : null); }

  async function decide(card, choice) {
    await fetch(`/api/def-builds/${card.id}/decide`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ choice }),
    });
    setOpen(null); setOpenGroup(null);
    reload();
  }
  async function confirmDelete() {
    await fetch(`/api/def-builds/${deleting.id}`, { method: "DELETE" });
    setDeleting(null);
    setOpen(null); setOpenGroup(null);
    reload();
  }

  return (
    <div>
      <Header user={user} />
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 20px 60px" }}>
        <div style={{ display: "flex", gap: 12, marginBottom: 14, flexWrap: "wrap", alignItems: "center" }}>
          <input placeholder="Cerca per mostro o giocatore..." value={query} onChange={(e) => setQuery(e.target.value)} style={{ maxWidth: 320 }} />
          <button className={`btn ${view === "live" ? "btn-gold" : "btn-ghost"}`} onClick={() => setView("live")}>Attive</button>
          <button className={`btn ${archive ? "btn-gold" : "btn-ghost"}`} onClick={() => setView("archive")}>Archivio ({arch.length})</button>
          {teams.length > 0 && <button className={`btn ${view === "teams" ? "btn-gold" : "btn-ghost"}`} onClick={() => setView("teams")}>Consigliate ({teams.length})</button>}
          <a className="btn btn-primary" href="/miei-team" title="Costruisci le tue difese e trova le rune migliori fra le tue">🛡 I miei team</a>
          <div style={{ flex: 1 }} />
          <span className="f-mono" style={{ fontSize: 11.5, color: "var(--text-faint)" }}>
            {view === "teams" ? "proposte dai membri, approvate da un Admin" : archive ? `${arch.length} difese eliminate in gioco` : `${data.cards.filter((c) => !c.proposalFor).length} difese · ricontrollo a ogni siege e a ogni invio di dati`}
          </span>
        </div>
        {view === "teams" ? (
          <div className="deck-gallery">
            {teams.filter((t) => tokens.every((k) => t.units.some((u) => u.name.toLowerCase().includes(k)))).map((t) => (
              <TeamTile key={t.id} title={t.buildName} units={t.units.map((u, i) => ({ ...u, setsOpt: t.req.units[i].setsOpt }))} idx={idx} onOpen={() => setOpenTeam(t)}>
                <span className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>di {formatNickname(t.authorNickname)}</span>
              </TeamTile>
            ))}
          </div>
        ) : <>
        {archive && (
          <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: "0 0 18px", maxWidth: 720 }}>
            Difese che i giocatori hanno eliminato in gioco, con le rune e il win rate che avevano. Restano qui per sempre (non dipendono dalla stagione): possono tornare utili.
          </p>
        )}
        {!archive && <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: "0 0 18px", maxWidth: 720 }}>
          Per ogni squadra di difesa, la copia con il miglior win rate tra quelle della gilda e come è runata. Le varianti con un leader diverso sono schede diverse; le build con set da 4 pezzi diversi stanno nella stessa scheda e si scelgono dentro (si apre sulla migliore). Compaiono solo le difese con almeno il 20% di win rate (calcolato su tutte le battaglie raccolte nella stagione).
        </p>}

        {!archive && canManage && proposals.length > 0 && (
          <div className="card" style={{ borderTop: "1.5px solid var(--gold)", marginBottom: 18 }}>
            <div className="f-display" style={{ fontSize: 15, marginBottom: 4 }}>{proposals.length} da decidere</div>
            <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: "0 0 10px" }}>
              È spuntata una copia migliore di una scheda modificata a mano. Aprila e scegli se tenere entrambe, solo l'automatica o solo la tua.
            </p>
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
              {proposals.map((p) => (
                <button key={p.id} className="btn btn-ghost" onClick={() => openCard(p, null)}>{p.monsters.join(" / ")}</button>
              ))}
            </div>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fill, minmax(260px, 1fr))", gap: 14 }}>
          {[...proposals.map((p) => [p]), ...groups].map((group) => {
            const c = group[0];
            const isProp = !!c.proposalFor;
            const accent = isProp ? "var(--gold)" : c.source === "manual" ? "var(--violet)" : "var(--blue, var(--violet))";
            return (
              <div
                key={c.id}
                className="card"
                onClick={() => openCard(c, group)}
                style={{ position: "relative", cursor: "pointer", borderTop: `1.5px solid ${accent}`, boxShadow: `0 0 22px -10px ${accent}`, transition: "transform .12s" }}
                onMouseEnter={(e) => { e.currentTarget.style.transform = "translateY(-2px)"; }}
                onMouseLeave={(e) => { e.currentTarget.style.transform = "translateY(0)"; }}
              >
                {canManage && !archive && group.length === 1 && (
                  <button
                    className="btn btn-ghost"
                    title="Elimina questa scheda"
                    style={{ position: "absolute", top: 10, right: 10, padding: "3px 8px", zIndex: 2 }}
                    onClick={(e) => { e.stopPropagation(); setDeleting(c); }}
                  >
                    🗑
                  </button>
                )}
                <div style={{ display: "flex", marginBottom: 8 }}>
                  {c.monsters.map((m, i) => (
                    <div key={i} style={{ marginLeft: i === 0 ? 0 : -10, zIndex: 10 - i }}>
                      <MonsterCrest name={m} size={40} />
                    </div>
                  ))}
                </div>
                <div className="f-display" style={{ fontSize: 16, marginBottom: 6 }}>{c.monsters.join(" / ")}</div>
                <div className="f-mono" style={{ fontSize: 12, color: "var(--text)", marginBottom: 6 }}>
                  {group.length > 1 ? "WR migliore " : "WR "}{pct(c.w, c.total)}
                  {c.few && <span style={{ color: "var(--ember)" }}> · poche battaglie</span>}
                </div>
                {group.length > 1 && (
                  <div style={{ marginBottom: 6 }}>
                    <span className="badge" style={{ background: "var(--violet-soft, rgba(140,120,220,.18))", color: "var(--violet)" }}>{group.length} build</span>
                  </div>
                )}
                {group.length === 1 && c.buildLabel && c.buildLabel.replace(/[—/ ]/g, "") !== "" && (
                  <div className="f-mono" style={{ fontSize: 11, color: "var(--text-dim, var(--text-faint))", marginBottom: 6 }}>
                    set 4: {c.buildLabel}
                  </div>
                )}
                {group.length === 1 && (
                  <div className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 8 }}>
                    di {c.owner || "?"} · rune del {fmtDate(c.capturedAt)}
                  </div>
                )}
                {group.length === 1 && c.sharedWR && (
                  <div className="f-mono" style={{ fontSize: 10.5, color: "var(--ember)", marginBottom: 6 }}>
                    WR condiviso con un'altra build dello stesso giocatore
                  </div>
                )}
                {archive && <span className="badge badge-pending">Archiviata il {fmtDate(c.archivedAt).split(" ")[0]}</span>}
                {isProp && <span className="badge badge-pending">Proposta automatica</span>}
                {!isProp && group.some((x) => x.source === "manual") && <span className="badge badge-approved">Modificata a mano</span>}
              </div>
            );
          })}
        </div>

        {normal.length + proposals.length === 0 && (
          <div style={{ textAlign: "center", marginTop: 30, color: "var(--text-faint)" }}>
            <Sticker name="depresso" revealOnClick="emozionato" size={190} />
            <p>{archive ? (arch.length ? "Nessuna scheda trovata." : "L'archivio è vuoto: ci finiscono le difese che i giocatori eliminano in gioco.") : data.cards.length ? "Nessuna scheda trovata." : "Ancora nessuna scheda: arrivano da sole quando in gioco apri i giocatori e le loro difese."}</p>
          </div>
        )}

        {!archive && canManage && (data.missing.open.length > 0 || data.missing.touch.length > 0) && (
          <div className="card" style={{ marginTop: 26 }}>
            <div className="f-display" style={{ fontSize: 15, marginBottom: 6 }}>Cosa manca per completare le schede</div>
            {data.missing.open.length > 0 && (
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: "0 0 6px" }}>
                <b style={{ color: "var(--text)" }}>Da aprire in gioco</b> (di queste difese si sa il win rate ma non la squadra):{" "}
                {data.missing.open.map((m) => `${m.name} (${m.decks})`).join(", ")}
              </p>
            )}
            {data.missing.touch.length > 0 && (
              <p style={{ fontSize: 12.5, color: "var(--text-muted)", margin: 0 }}>
                <b style={{ color: "var(--text)" }}>Da toccare un mostro</b> (squadra nota, rune ancora no):{" "}
                {data.missing.touch.map((m) => `${m.name} (${m.decks})`).join(", ")}
              </p>
            )}
          </div>
        )}
        </>}
      </div>

      {open && (
        <Modal title={open.monsters.join(" / ")} onClose={() => { setOpen(null); setOpenGroup(null); }} wide>
          {openGroup && (
            <div style={{ marginBottom: 12 }}>
              <div className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 6 }}>Scegli la build ({openGroup.length})</div>
              <div style={{ display: "flex", flexDirection: "column", gap: 5 }}>
                {openGroup.map((b) => {
                  const on = b.id === open.id;
                  const label = b.buildLabel && b.buildLabel.replace(/[—/ ]/g, "") !== "" ? b.buildLabel : "set da 4 non rilevato";
                  return (
                    <button key={b.id} onClick={() => setOpen(b)}
                      className={`btn ${on ? "btn-gold" : "btn-ghost"}`}
                      style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, textAlign: "left", width: "100%", fontSize: 12, padding: "7px 10px", whiteSpace: "nowrap" }}>
                      <span style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis" }}>{label}{b.source === "manual" ? " · a mano" : ""}</span>
                      <span className="f-mono" style={{ flexShrink: 0, fontSize: 11 }}>{pct(b.w, b.total)} · {b.owner || "?"}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="f-mono" style={{ fontSize: 12, color: "var(--text)", marginBottom: 4 }}>
            WR {pct(open.w, open.total)} · {open.w} vinte su {open.total}
            {open.few && <span style={{ color: "var(--ember)" }}> · poche battaglie</span>}
          </div>
          <div className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)", marginBottom: 12 }}>
            Difesa di {open.owner || "?"} · rune viste il {fmtDate(open.capturedAt)}
            {open.archived && ` · archiviata il ${fmtDate(open.archivedAt)} (eliminata in gioco)`}
            {open.source === "manual" && ` · modificata a mano${open.editedBy ? ` da ${open.editedBy}` : ""}`}
          </div>
          {open.desc && <p style={{ color: "var(--text-muted)", fontSize: 13, margin: "0 0 12px" }}>{open.desc}</p>}

          {open.proposalFor && (
            <div style={{ border: "1px solid var(--gold)", borderRadius: 8, padding: 12, marginBottom: 14 }}>
              <div className="f-display" style={{ fontSize: 14, marginBottom: 4 }}>Proposta automatica</div>
              <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: "0 0 10px" }}>
                Questa copia va meglio di quella da cui parte la scheda modificata a mano
                {manualById.get(open.proposalFor) ? ` (${manualById.get(open.proposalFor).w} su ${manualById.get(open.proposalFor).total}, ${pct(manualById.get(open.proposalFor).w, manualById.get(open.proposalFor).total)})` : ""}.
              </p>
              {canManage ? (
                <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                  <button className="btn btn-green" onClick={() => decide(open, "both")}>Tieni entrambe</button>
                  <button className="btn btn-gold" onClick={() => decide(open, "auto")}>Tieni solo l'automatica</button>
                  <button className="btn btn-ghost" onClick={() => decide(open, "manual")}>Tieni solo la mia</button>
                </div>
              ) : (
                <span className="f-mono" style={{ fontSize: 11.5, color: "var(--text-faint)" }}>In attesa della decisione dei gestori.</span>
              )}
            </div>
          )}

          <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 290px), 1fr))", gap: 14 }}>
            {open.units.map((u, i) => (
              <div key={i} style={{ background: "var(--bg-soft)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: 12 }}>
                <div style={{ display: "flex", alignItems: "center", gap: 8, marginBottom: 8 }}>
                  <MonsterCrest name={u.name} size={34} />
                  <div className="f-display" style={{ fontSize: 14 }}>{u.name}{u.lead ? " ★" : ""}</div>
                </div>
                <UnitBuildView u={u} />
              </div>
            ))}
          </div>

          {canManage && !open.archived && (
            <div style={{ display: "flex", gap: 8, marginTop: 16 }}>
              <button className="btn btn-ghost" onClick={() => { setEditing(open); setOpen(null); setOpenGroup(null); }}>✎ Modifica</button>
              <button className="btn btn-ghost" onClick={() => setDeleting(open)}>🗑 Elimina</button>
            </div>
          )}
        </Modal>
      )}

      {openTeam && (
        <DeckSheet
          def deck={{ ...openTeam, buildLabel: openTeam.buildName || "Difesa consigliata" }} idx={idx} canManage={canManage}
          onClose={() => setOpenTeam(null)} author={formatNickname(openTeam.authorNickname)}
          onCopy={() => copyText(formatTeamForChat(openTeam))}
          onDelete={async () => {
            if (!confirm(`Eliminare ${openTeam.units.map((u) => u.name).join(" / ")} dalle difese consigliate?`)) return;
            await fetch(`/api/def-teams/${openTeam.id}`, { method: "DELETE" });
            setOpenTeam(null); setView("live"); reload();
          }}
        />
      )}
      {editing && <EditModal card={editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
      {deleting && (
        <ConfirmModal
          message={`Eliminare la scheda ${deleting.monsters.join(" / ")}? Non risorge da sola finché non compare una copia chiaramente migliore.`}
          onConfirm={confirmDelete}
          onCancel={() => setDeleting(null)}
        />
      )}
    </div>
  );
}

const lines = (arr) => (arr || []).filter(Boolean).join("\n");
const toList = (s) => s.split("\n").map((x) => x.trim()).filter(Boolean);

function EditModal({ card, onClose, onSaved }) {
  const [desc, setDesc] = useState(card.desc || "");
  const [units, setUnits] = useState(card.units.map((u) => ({
    runes: u.runes || "", stats: u.stats || "", relicMainStat: u.relicMainStat || "",
    artifactLeft: lines(u.artifactLeft), artifactRight: lines(u.artifactRight), notes: lines(u.notes),
  })));
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState("");

  function set(i, k, v) { setUnits((prev) => prev.map((u, j) => (j === i ? { ...u, [k]: v } : u))); }

  async function save() {
    setSaving(true); setErr("");
    const body = {
      desc,
      units: units.map((u) => ({
        runes: u.runes, stats: u.stats, relicMainStat: u.relicMainStat,
        artifactLeft: toList(u.artifactLeft), artifactRight: toList(u.artifactRight), notes: toList(u.notes),
      })),
    };
    const res = await fetch(`/api/def-builds/${card.id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    setSaving(false);
    if (!res.ok) { const d = await res.json().catch(() => ({})); return setErr(d.error || "Salvataggio non riuscito."); }
    onSaved();
  }

  return (
    <Modal title={`Modifica — ${card.monsters.join(" / ")}`} onClose={onClose} wide>
      <p style={{ color: "var(--text-muted)", fontSize: 12.5, margin: "0 0 12px" }}>
        Dopo la modifica la scheda non si aggiorna più da sola: se spunta una copia migliore te la propone affiancata.
      </p>
      <label className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)" }}>Nota sulla difesa</label>
      <textarea value={desc} onChange={(e) => setDesc(e.target.value)} rows={2} style={{ width: "100%", marginBottom: 12 }} />
      <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))", gap: 14 }}>
        {card.units.map((cu, i) => (
          <div key={i} style={{ background: "var(--bg-soft)", border: "1px solid var(--border-soft)", borderRadius: 8, padding: 12 }}>
            <div className="f-display" style={{ fontSize: 14, marginBottom: 8 }}>{cu.name}</div>
            <label className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>Rune</label>
            <input value={units[i].runes} onChange={(e) => set(i, "runes", e.target.value)} style={{ width: "100%", marginBottom: 6 }} />
            <label className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>Stat (slot 2 / 4 / 6)</label>
            <input value={units[i].stats} onChange={(e) => set(i, "stats", e.target.value)} style={{ width: "100%", marginBottom: 6 }} />
            <label className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>Art. Attributo (uno per riga)</label>
            <textarea value={units[i].artifactLeft} onChange={(e) => set(i, "artifactLeft", e.target.value)} rows={2} style={{ width: "100%", marginBottom: 6 }} />
            <label className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>Art. Tipo (uno per riga)</label>
            <textarea value={units[i].artifactRight} onChange={(e) => set(i, "artifactRight", e.target.value)} rows={2} style={{ width: "100%", marginBottom: 6 }} />
            <label className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>Relic</label>
            <input value={units[i].relicMainStat} onChange={(e) => set(i, "relicMainStat", e.target.value)} style={{ width: "100%", marginBottom: 6 }} />
            <label className="f-mono" style={{ fontSize: 10.5, color: "var(--text-faint)" }}>Note (una per riga)</label>
            <textarea value={units[i].notes} onChange={(e) => set(i, "notes", e.target.value)} rows={2} style={{ width: "100%" }} />
          </div>
        ))}
      </div>
      {err && <p style={{ color: "var(--red)", fontSize: 12.5 }}>{err}</p>}
      <div style={{ display: "flex", gap: 8, marginTop: 14 }}>
        <button className="btn btn-gold" onClick={save} disabled={saving}>{saving ? "..." : "Salva"}</button>
        <button className="btn btn-ghost" onClick={onClose}>Annulla</button>
      </div>
    </Modal>
  );
}
