"use client";

// Tag di un counter (21/12/2026, Flora): "MAIN COUNTER" oppure "ALTERNATIVA".
// Se non è mai stato scelto vale MAIN COUNTER (anche per i counter già esistenti).
export const COUNTER_TAGS = [
  { value: "main", label: "MAIN COUNTER" },
  { value: "alternative", label: "ALTERNATIVA" },
];
export const normalizeTag = (t) => (t === "alternative" ? "alternative" : "main");
export const tagLabel = (t) => COUNTER_TAGS.find((x) => x.value === normalizeTag(t)).label;

const chip = {
  fontSize: 10.5, fontWeight: 700, letterSpacing: "0.04em", padding: "3px 9px", borderRadius: 999,
  border: "1px solid", lineHeight: 1.4, fontFamily: "var(--font-mono, monospace)",
};

// Per i giocatori: solo il tag attivo, in verde.
export function CounterTagBadge({ tag }) {
  return (
    <span style={{ ...chip, background: "var(--green-soft)", color: "var(--green)", borderColor: "var(--green)" }}>
      {tagLabel(tag)}
    </span>
  );
}

// Per admin e revisori sulla scheda counter: entrambi i tag. Verde = attivo
// (quello che vedono tutti), rosso = non usato; un clic sul rosso lo attiva e
// disattiva l'altro.
export function CounterTagSwitch({ tag, onChange, busy }) {
  const active = normalizeTag(tag);
  return (
    <span style={{ display: "inline-flex", gap: 5, opacity: busy ? 0.6 : 1 }}>
      {COUNTER_TAGS.map((t) => {
        const on = t.value === active;
        return (
          <button
            key={t.value}
            type="button"
            disabled={busy || on}
            title={on ? "Tag attivo (lo vedono tutti)" : `Clicca per attivare ${t.label}`}
            onClick={() => onChange(t.value)}
            style={{
              ...chip, cursor: on || busy ? "default" : "pointer",
              background: on ? "var(--green-soft)" : "var(--red-soft)",
              color: on ? "var(--green)" : "var(--red)",
              borderColor: on ? "var(--green)" : "var(--red)",
            }}
          >
            {t.label}
          </button>
        );
      })}
    </span>
  );
}

// Per i form (creazione, modifica, approvazione da siege): scelta del tag.
export function CounterTagPicker({ value, onChange }) {
  const active = normalizeTag(value);
  return (
    <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
      {COUNTER_TAGS.map((t) => {
        const on = t.value === active;
        return (
          <button
            key={t.value}
            type="button"
            onClick={() => onChange(t.value)}
            style={{
              ...chip, fontSize: 11.5, padding: "5px 12px", cursor: "pointer",
              background: on ? "var(--green-soft)" : "transparent",
              color: on ? "var(--green)" : "var(--text-muted)",
              borderColor: on ? "var(--green)" : "var(--border)",
            }}
          >
            {t.label}
          </button>
        );
      })}
    </div>
  );
}
