"use client";
import { useEffect, useState } from "react";
import { useRouter, useParams } from "next/navigation";
import Header from "../../../components/Header";
import LoadingScreen from "../../../components/LoadingScreen";
import { useMonsterIndex } from "../../../components/deck/GameBits";
import { callApi } from "../../../components/admin/shared";
import TeamEditor from "../../../components/team/TeamEditor";
import TeamView from "../../../components/team/TeamView";
import { KindBadge, teamTitle } from "../../../components/team/TeamBits";
import { newTeam, fromDeck, copyOf } from "../../../lib/teamModel";

// /miei-team/<id>: il proprio team si modifica, quello degli altri (link condiviso)
// si guarda e si copia. /miei-team/nuovo: da zero (?tipo=atk|def), da un deck
// pubblico (?da=), da una difesa consigliata (?dif=) o dal team di un altro (?copia=).
export default function TeamPage() {
  const { id } = useParams();
  const router = useRouter();
  const idx = useMonsterIndex();
  const [user, setUser] = useState(null);
  const [data, setData] = useState(null); // { team, mine } | { error }

  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => {
      if (!d.user) return router.push("/login");
      if (d.user.status !== "approved") return router.push("/pending");
      setUser(d.user);
    });
  }, []);
  useEffect(() => {
    const q = new URLSearchParams(window.location.search);
    const open = (team) => setData({ team, mine: true });
    if (id !== "nuovo") callApi(`/api/my-teams/${id}`).then((r) => setData(r.ok ? r.data : { error: r.error }));
    else if (q.get("da")) callApi("/api/decks").then((r) => { const d = r.data.decks?.find((x) => x.id === q.get("da")); if (d) open(fromDeck(d)); else setData({ error: r.error || "Deck non trovato." }); });
    else if (q.get("dif")) callApi("/api/def-teams").then((r) => { const d = r.data.teams?.find((x) => x.id === q.get("dif")); if (d) open(fromDeck(d, "def")); else setData({ error: r.error || "Difesa non trovata." }); });
    else if (q.get("copia")) callApi(`/api/my-teams/${q.get("copia")}`).then((r) => { if (r.ok) open(copyOf(r.data.team)); else setData({ error: r.error }); });
    else open(newTeam(q.get("tipo") === "def" ? "def" : "atk"));
  }, [id]);

  if (!user || !data || !idx) return <LoadingScreen />;
  const { team, mine, error } = data;
  return (
    <div>
      <Header user={user} />
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "12px 16px 50px" }}>
        {!mine && <a href="/miei-team" style={{ display: "inline-block", fontSize: 13, color: "var(--violet)", textDecoration: "none", marginBottom: 8 }}>← I miei team</a>}
        {error ? <p style={{ color: "var(--text-muted)" }}>{error}</p>
          : mine ? <TeamEditor initial={team} user={user} idx={idx} />
            : (
              <div style={{ maxWidth: 760 }}>
                <h1 className="f-display" style={{ fontSize: 20, margin: "0 0 6px" }}>{teamTitle(team)}</h1>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap", marginBottom: 14, fontSize: 12.5, color: "var(--text-muted)" }}>
                  <KindBadge kind={team.kind} /> di <b style={{ color: "var(--gold)" }}>{team.ownerNickname}</b>
                  <div style={{ flex: 1 }} />
                  <a className="btn btn-gold" href={`/miei-team/nuovo?copia=${team.id}`}>Copia nei miei team</a>
                </div>
                <TeamView team={team} idx={idx} />
              </div>
            )}
      </div>
    </div>
  );
}
