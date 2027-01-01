// Grind delle rune per "I miei team" (Flora, 1/1/2027): il calcolo si può fare con le rune
// come sono o come sarebbero coi grind Legend al massimo, solo sulle stats che servono al mostro.
// Massimi [runa normale, runa antica], controllati sulle rune vere di due account.
// Codici: 1 HP, 2 HP%, 3 ATK, 4 ATK%, 5 DEF, 6 DEF%, 8 SPD (CRI, Resistance e Accuracy non si grindano).
const MAX = { 1: [550, 610], 2: [10, 12], 3: [30, 34], 4: [10, 12], 5: [30, 34], 6: [10, 12], 8: [5, 6] };
const CODES = { hp: [1, 2], atk: [3, 4], def: [5, 6], spd: [8] };

// Quali righe vale la pena grindare: le stats col numero o con la freccia; la SPD anche
// quando è vuota ma il mostro deve stare attaccato nei turni, o se non è chiesto niente.
export function grindCodes(unit, tight) {
  const keys = Object.keys(CODES).filter((k) => Number(unit.mins?.[k]) > 0 || unit.then?.[k]);
  const any = Object.values(unit.mins || {}).some((v) => Number(v) > 0) || Object.values(unit.then || {}).some(Boolean);
  if ((tight || !any) && !keys.includes("spd")) keys.push("spd");
  return new Set(keys.flatMap((k) => CODES[k]));
}
// La runa coi grind messi. Ogni riga cambiata porta in fondo il grind che ha adesso:
// [codice, valore, gemma, grind nuovo, grind di adesso].
export function ground(r, codes) {
  const old = r.cls > 10 ? 1 : 0;
  let hit = false;
  const sec = (r.sec || []).map((e) => {
    const top = codes.has(e[0]) ? MAX[e[0]]?.[old] : null;
    if (!top || (e[3] || 0) >= top) return e;
    hit = true;
    return [e[0], e[1], e[2], top, e[3] || 0];
  });
  return hit ? { ...r, sec } : r;
}
export const toGrind = (r) => (r.sec || []).filter((e) => e.length > 4).length;
