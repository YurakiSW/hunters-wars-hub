"use client";
import { useState } from "react";
import PendingApprovalsSection from "./PendingApprovalsSection";
import DuplicatesSection from "./DuplicatesSection";
import AllContentSection from "./AllContentSection";

const SUB_TABS = [["pending", "In attesa di approvazione"], ["duplicates", "Doppioni"], ["all", "Tutte / elimina in blocco"]];

export default function ContentTab({ isAdmin }) {
  const [subTab, setSubTab] = useState("pending");
  return (
    <div>
      <div style={{ display: "flex", gap: 8, marginBottom: 16, flexWrap: "wrap" }}>
        {SUB_TABS.map(([id, label]) => (
          <button key={id} className={`btn ${subTab === id ? "btn-primary" : "btn-ghost"}`} onClick={() => setSubTab(id)}>{label}</button>
        ))}
      </div>
      {subTab === "pending" && <PendingApprovalsSection />}
      {subTab === "duplicates" && <DuplicatesSection isAdmin={isAdmin} />}
      {subTab === "all" && <AllContentSection />}
    </div>
  );
}
