"use client";
import { useEffect, useState } from "react";
import { formatNickname } from "../../lib/textUtils";
import { dataOraIt } from "../../lib/format";

// Chi guarda davvero i counter prima di giocare e chi no (27/09/2026, Flora).
// In cima chi non ne ha mai aperto uno, poi chi non lo fa da più tempo.
export default function UsageTab() {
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
        Login e aperture di una scheda Difesa/Counter dal 27/09/2026, ripetizioni comprese. In cima chi non guarda i
        counter da più tempo.
      </p>
      {loading ? (
        <p style={{ color: "var(--text-faint)" }}>Caricamento...</p>
      ) : (
        <table className="adm-table adm-two">
          <thead>
            <tr>
              <th>Nickname</th>
              <th>Ultimo accesso</th>
              <th>Login totali</th>
              <th>Ultima scheda Counter</th>
              <th>Counter aperti</th>
            </tr>
          </thead>
          <tbody>
            {sorted.map((u) => (
              <tr key={u.id}>
                <td data-l="Nickname" className="wide">{formatNickname(u.nickname, u.role === "admin" || u.role === "reviewer")}</td>
                <td data-l="Ultimo accesso" style={{ color: u.lastLoginAt ? "var(--text)" : "var(--text-faint)" }}>
                  {u.lastLoginAt ? dataOraIt(u.lastLoginAt) : "mai"}
                </td>
                <td data-l="Login totali">{u.loginCount || 0}</td>
                <td data-l="Ultima scheda Counter" style={{ color: u.lastCounterViewAt ? "var(--text)" : "var(--red)" }}>
                  {u.lastCounterViewAt ? dataOraIt(u.lastCounterViewAt) : "mai"}
                </td>
                <td data-l="Counter aperti">{u.counterViewCount || 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <SpeedTunerUsage />
    </div>
  );
}

// Utilizzo dello Speed Tuner negli ultimi 30 giorni: membri loggati con nome e
// numero, esterni solo numeri (Flora, 24/12/2026).
function SpeedTunerUsage() {
  const [d, setD] = useState(null);
  useEffect(() => { fetch("/api/admin/speed-tuner-stats").then((r) => r.json()).then(setD).catch(() => setD({ rows: [], members: [] })); }, []);
  if (!d) return <p style={{ color: "var(--text-faint)" }}>Caricamento Speed Tuner...</p>;
  const rows = d.rows || [];
  const sum = (f) => rows.reduce((a, r) => a + f(r), 0);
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
        <table className="adm-table adm-two" style={{ marginBottom: 16 }}>
          <thead><tr><th>Nickname</th><th>Aperture totali</th><th>Ultima volta</th></tr></thead>
          <tbody>{d.members.map((m) => (
            <tr key={m.nickname}>
              <td data-l="Nickname" className="wide">{m.nickname}</td><td data-l="Aperture totali">{m.total}</td><td data-l="Ultima volta">{m.lastAt ? dataOraIt(m.lastAt) : "—"}</td>
            </tr>
          ))}</tbody>
        </table>
      ) : <p style={{ color: "var(--text-faint)", fontSize: 13 }}>Ancora nessun membro.</p>}
      <h4 style={{ margin: "6px 0" }}>Giorno per giorno</h4>
      <table className="adm-table adm-two">
        <thead><tr>
          <th>Giorno</th><th>Membri (aperture / unici)</th><th>Esterni (aperture / unici)</th><th>Siege / Arena / Dungeon</th><th>Chi</th>
        </tr></thead>
        <tbody>{rows.filter((r) => r.opensIn || r.opensExt).map((r) => (
          <tr key={r.day}>
            <td data-l="Giorno" className="wide">{r.day.split("-").reverse().join("/")}</td>
            <td data-l="Membri (aperture / unici)">{r.opensIn} / {r.uniqIn}</td>
            <td data-l="Esterni (aperture / unici)">{r.opensExt} / {r.uniqExt}</td>
            <td data-l="Siege / Arena / Dungeon">{r.modes.siege} / {r.modes.arena} / {r.modes.dungeon}</td>
            <td data-l="Chi" className="wide" style={{ color: "var(--text-muted)" }}>{Object.entries(r.who).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(", ") || "—"}</td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}
