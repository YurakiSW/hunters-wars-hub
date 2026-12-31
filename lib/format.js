// Date scritte sempre nello stesso modo (gg/mm/aaaa), nell'ora di chi guarda.
// `value` è in millisecondi; con secondi (dati di gioco) usare dataItSec.
export const due = (n) => String(n).padStart(2, "0");

export function dataIt(value) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return "?";
  return `${due(d.getDate())}/${due(d.getMonth() + 1)}/${d.getFullYear()}`;
}

export function dataOraIt(value) {
  const d = value ? new Date(value) : null;
  if (!d || Number.isNaN(d.getTime())) return "?";
  return `${dataIt(value)}, ${due(d.getHours())}:${due(d.getMinutes())}`;
}

export const dataItSec = (seconds) => dataIt(seconds ? seconds * 1000 : null);

// Colore di una percentuale di vittorie (da 0 a 1).
export function rateColor(rate) {
  if (rate >= 0.8) return "var(--green)";
  if (rate >= 0.5) return "var(--gold)";
  return "var(--red)";
}
