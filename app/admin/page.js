"use client";
import { Suspense, useEffect, useState } from "react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import Header from "../../components/Header";
import LoadingScreen from "../../components/LoadingScreen";
import { Loading } from "../../components/admin/shared";

// Ogni scheda si scarica solo quando si apre: l'Admin resta leggero.
const tab = (load) => dynamic(load, { ssr: false, loading: () => <Loading /> });
const ApproveTab = tab(() => import("../../components/admin/ApproveTab"));
const ImportLogTab = tab(() => import("../../components/admin/ImportLogTab"));
const ContentTab = tab(() => import("../../components/admin/ContentTab"));
const MonstersTab = tab(() => import("../../components/admin/MonstersTab"));
const RosterTab = tab(() => import("../../components/admin/RosterTab"));
const UsersTab = tab(() => import("../../components/admin/UsersTab"));
const UsageTab = tab(() => import("../../components/admin/UsageTab"));
const SeasonBackupTab = tab(() => import("../../components/admin/SeasonBackupTab"));
const DiagnosticaTab = tab(() => import("../../components/admin/DiagnosticaTab"));

// Chi vede cosa. "manager" = Admin e Revisori; "roster" = Admin e chi ha il
// permesso di caricare il roster (di solito i Vice), anche senza essere manager.
// Le API controllano comunque i permessi per conto loro.
// Tre gruppi (Flora, 31/12/2026): i counter, le persone, il sito.
const GROUPS = [
  { label: "Counter", tabs: [
    { id: "siegeStats", label: "Da approvare", need: "manager", Tab: ApproveTab },
    { id: "content", label: "Tutti", need: "manager", Tab: ContentTab },
    { id: "import", label: "Importa log", need: "admin", Tab: ImportLogTab },
  ] },
  { label: "Gilda", tabs: [
    { id: "roster", label: "Roster", need: "roster", Tab: RosterTab },
    { id: "users", label: "Utenti e ruoli", need: "admin", Tab: UsersTab },
    { id: "usage", label: "Utilizzo", need: "admin", Tab: UsageTab },
  ] },
  { label: "Sito", tabs: [
    { id: "monsters", label: "Mostri", need: "manager", Tab: MonstersTab },
    { id: "season", label: "Stagioni e backup", need: "admin", Tab: SeasonBackupTab },
    { id: "status", label: "Diagnostica", need: "admin", Tab: DiagnosticaTab },
  ] },
];

// useSearchParams() vuole un confine <Suspense> attorno, altrimenti la build
// fallisce in fase di generazione statica.
export default function AdminPage() {
  return (
    <Suspense fallback={null}>
      <AdminPageContent />
    </Suspense>
  );
}

function AdminPageContent() {
  const [user, setUser] = useState(null);
  const router = useRouter();
  const searchParams = useSearchParams();

  useEffect(() => {
    fetch("/api/me").then((r) => r.json()).then((d) => {
      if (!d.user) return router.push("/login");
      const allowed = ["admin", "reviewer"].includes(d.user.role) || d.user.canUploadRoster;
      if (!allowed) return router.push("/defs");
      setUser(d.user);
    });
  }, []);

  if (!user) return <LoadingScreen />;
  const isAdmin = user.role === "admin";
  const can = { admin: isAdmin, manager: isAdmin || user.role === "reviewer", roster: isAdmin || user.canUploadRoster };
  const groups = GROUPS.map((g) => ({ ...g, tabs: g.tabs.filter((t) => can[t.need]) })).filter((g) => g.tabs.length);
  // La scheda aperta sta nell'indirizzo (?tab=...): ricaricando si resta lì.
  const current = groups.flatMap((g) => g.tabs).find((t) => t.id === searchParams.get("tab")) || groups[0].tabs[0];
  const group = groups.find((g) => g.tabs.includes(current));
  const open = (t) => window.history.replaceState(null, "", `/admin?tab=${t.id}`);

  return (
    <div>
      <Header user={user} />
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 20px 60px" }}>
        <h1 className="f-display" style={{ fontSize: 24 }}>{isAdmin ? "Pannello Admin" : "Pannello Gestione"}</h1>
        <nav className="admin-nav">
          {groups.length > 1 && (
            <div className="admin-groups">
              {groups.map((g) => <button key={g.label} aria-current={g === group ? "page" : undefined} onClick={() => open(g.tabs[0])}>{g.label}</button>)}
            </div>
          )}
          {group.tabs.length > 1 && (
            <div className="admin-tabs">
              {group.tabs.map((t) => <button key={t.id} aria-current={t === current ? "page" : undefined} onClick={() => open(t)}>{t.label}</button>)}
            </div>
          )}
        </nav>
        <current.Tab key={current.id} isAdmin={isAdmin} />
      </div>
    </div>
  );
}
