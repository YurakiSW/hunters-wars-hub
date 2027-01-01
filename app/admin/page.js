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
// Una fila di pulsanti, nell'ordine di sempre: i gruppi con le sottoschede provati il
// 31/12/2026 non piacevano (Flora, 1/1/2027).
const TABS = [
  { id: "roster", label: "Roster gilda", need: "roster", Tab: RosterTab },
  { id: "users", label: "Utenti & ruoli", need: "admin", Tab: UsersTab },
  { id: "monsters", label: "Mostri", need: "manager", Tab: MonstersTab },
  { id: "import", label: "Import Log ATK Siege", need: "admin", Tab: ImportLogTab },
  { id: "content", label: "Gestione def/counter", need: "manager", Tab: ContentTab },
  { id: "siegeStats", label: "Approvazioni", need: "manager", Tab: ApproveTab },
  { id: "season", label: "Stagioni e backup", need: "admin", Tab: SeasonBackupTab },
  { id: "status", label: "Diagnostica", need: "admin", Tab: DiagnosticaTab },
  { id: "usage", label: "Utilizzo", need: "admin", Tab: UsageTab },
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
  const tabs = TABS.filter((t) => can[t.need]);
  // La scheda aperta sta nell'indirizzo (?tab=...): ricaricando si resta lì.
  const current = tabs.find((t) => t.id === searchParams.get("tab")) || tabs.find((t) => t.id === "content") || tabs[0];

  return (
    <div>
      <Header user={user} />
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "24px 20px 60px" }}>
        <h1 className="f-display" style={{ fontSize: 24 }}>{isAdmin ? "Pannello Admin" : "Pannello Gestione"}</h1>
        <nav style={{ display: "flex", gap: 8, margin: "18px 0", flexWrap: "wrap" }}>
          {tabs.map((t) => (
            <button key={t.id} aria-current={t === current ? "page" : undefined} className={`btn ${t === current ? "btn-primary" : "btn-ghost"}`} onClick={() => window.history.replaceState(null, "", `/admin?tab=${t.id}`)}>{t.label}</button>
          ))}
        </nav>
        <current.Tab key={current.id} isAdmin={isAdmin} />
      </div>
    </div>
  );
}
