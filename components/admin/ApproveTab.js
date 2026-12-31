"use client";
// Tutto quello che aspetta una decisione, in una pagina sola: i counter usciti
// dalle battaglie di Siege e quelli scritti dai membri (Flora, 31/12/2026).
import ProposalsTab from "./ProposalsTab";
import DefCounterList from "./DefCounterList";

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
    </div>
  );
}
