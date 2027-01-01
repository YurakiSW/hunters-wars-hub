"use client";
import Modal from "./Modal";
import Sticker from "./Sticker";

export default function ConfirmModal({ message, confirmLabel = "Elimina", onConfirm, onCancel, safe = false }) {
  // Il cestino e "eliminazione" solo quando si elimina davvero.
  const deletes = /^(Elimina|Rimuovi|Svuota)/i.test(confirmLabel);
  return (
    <Modal title={deletes ? "Conferma eliminazione" : "Conferma"} onClose={onCancel}>
      <div style={{ display: "flex", gap: 12, alignItems: "flex-start", marginBottom: 18 }}>
        <Sticker name="sudaSconvolto" size={68} style={{ flexShrink: 0 }} />
        <p style={{ color: "var(--text-muted)", fontSize: 13.5, lineHeight: 1.5, whiteSpace: "pre-line", margin: 0 }}>{message}</p>
      </div>
      <div style={{ display: "flex", gap: 8 }}>
        <button className={`btn ${safe ? "btn-gold" : "btn-danger"}`} onClick={onConfirm}>{deletes ? "🗑 " : ""}{confirmLabel}</button>
        <button className="btn btn-ghost" onClick={onCancel}>Annulla</button>
      </div>
    </Modal>
  );
}
