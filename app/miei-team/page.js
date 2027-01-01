"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import Header from "../../components/Header";
import LoadingScreen from "../../components/LoadingScreen";
import Modal from "../../components/Modal";
import Sticker from "../../components/Sticker";
import { useMonsterIndex, monsterOf } from "../../components/deck/GameBits";
import { siegeSpd } from "../../lib/teamModel";
import { callApi } from "../../components/admin/shared";
import { TeamTile, StatusBadge, KindBadge } from "../../components/team/TeamBits";
import { AccountPanel, useAccount } from "../../components/deck/JsonOptimizer";

// I miei team (Flora, 1/1/2027): i team costruiti da ogni giocatore con le sue rune,
// d'attacco e di difesa. Li vede solo lui finché non li condivide o li propone.
export default function MyTeamsPage() {
  const router = useRouter();
  const idx = useMonsterIndex();
  const [user, setUser] = useState(null);
  const [teams, setTeams] = useState(null);
  const [err, setErr] = useState("");
  const [kind, setKind] = useState("all");
  const [showAccount, setShowAccount] = useState(false);
  const account = useAccount({ metaOnly: true });

  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => {
      if (!d.user) return router.push("/login");
      if (d.user.status !== "approved") return router.push("/pending");
      setUser(d.user);
    });
    callApi("/api/my-teams").then((r) => { setTeams(r.data.teams || []); if (!r.ok) setErr(r.error); });
  }, []);
  if (!user) return <LoadingScreen />;
  const list = (teams || []).filter((t) => kind === "all" || t.kind === kind);

  return (
    <div>
      <Header user={user} />
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 20px 60px" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap", marginBottom: 14 }}>
          <h1 className="f-display" style={{ fontSize: 22, margin: 0, flex: 1, minWidth: 130 }}>I miei team</h1>
          <button className="btn btn-ghost" onClick={() => setShowAccount(true)} title="Mostri, rune e artefatti del tuo account: servono a calcolare i team">
            🧾 Le mie rune{account.meta || account.acct ? ` · ${new Date(account.meta?.at || account.acct.at).toLocaleDateString("it-IT", { day: "numeric", month: "short" })}` : ": da caricare"}
          </button>
          <button className="btn btn-gold" onClick={() => router.push(`/miei-team/nuovo?tipo=${kind === "def" ? "def" : "atk"}`)}>+ Nuovo team</button>
        </div>
        {teams?.length > 0 && (
          <div style={{ display: "flex", gap: 6, flexWrap: "wrap", marginBottom: 14 }}>
            {[["all", "Tutti"], ["atk", "⚔ Attacco"], ["def", "🛡 Difesa"]].map(([k, l]) => <button key={k} className={`btn ${kind === k ? "btn-primary" : "btn-ghost"}`} style={{ padding: "6px 12px", fontSize: 12.5 }} onClick={() => setKind(k)}>{l}</button>)}
          </div>
        )}
        {err && <p style={{ color: "var(--red)", fontSize: 13 }}>{err}</p>}
        <div className="deck-gallery">
          {list.map((t) => (
            <TeamTile key={t.id} units={t.units} idx={idx} onOpen={() => router.push(`/miei-team/${t.id}`)}>
              <KindBadge kind={t.kind} /><StatusBadge team={t} />
              <div style={{ flex: 1 }} />
              <span style={{ fontSize: 10.5, color: "var(--text-faint)" }}>{t.result ? `SPD ${t.result.units.map((u, i) => siegeSpd(t.units[i], u.combat, monsterOf(idx, t.units[i].name)?.maxStats?.spd)).join(" · ")}` : "rune da calcolare"}</span>
            </TeamTile>
          ))}
        </div>
        {teams && !list.length && (
          <div style={{ textAlign: "center", marginTop: 20, color: "var(--text-faint)" }}>
            <Sticker name="totem" size={170} />
            <p style={{ maxWidth: 420, margin: "8px auto", lineHeight: 1.5 }}>{teams.length ? "Nessun team di questo tipo." : "Costruisci un team d'attacco o di difesa: scegli i mostri, scrivi le statistiche minime e il sito trova le rune migliori fra le tue."}</p>
          </div>
        )}
      </div>
      {showAccount && (
        <Modal title="Le mie rune" onClose={() => setShowAccount(false)}>
          <AccountPanel acct={account.acct} meta={account.meta} onSaved={(c, m) => { account.setAcct(c); if (m) { account.setMeta(m); setShowAccount(false); } }} />
        </Modal>
      )}
    </div>
  );
}
