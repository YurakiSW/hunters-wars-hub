"use client";
// Tutto quello che aspetta una decisione, in una pagina sola: i counter usciti
// dalle battaglie di Siege, quelli scritti dai membri (Flora, 31/12/2026) e i team
// proposti da "I miei team", che approva solo l'Admin (1/1/2027).
import ProposalsTab from "./ProposalsTab";
import DefCounterList from "./DefCounterList";
import TeamReview from "./TeamReview";

export default function ApproveTab({ isAdmin }) {
  return (
    <div style={{ display: "grid", gap: 28 }}>
      <section style={{ minWidth: 0 }}>
        <div className="section-label">Dalla Siege</div>
        <ProposalsTab isAdmin={isAdmin} />
      </section>
      <section style={{ minWidth: 0 }}>
        <div className="section-label">Scritti dai membri</div>
        <DefCounterList onlyPending />
      </section>
      {isAdmin && (
        <section style={{ minWidth: 0 }}>
          <div className="section-label">Team proposti dai membri</div>
          <TeamReview />
        </section>
      )}
    </div>
  );
}
