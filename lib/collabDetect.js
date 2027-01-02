// Collab riconosciuti da soli (Flora, 26/12/2026). Un mostro collab e il suo
// gemello Com2uS hanno lo STESSO kit: stesso elemento, stesse stat base,
// stesse skill (testo uguale a parte i nomi). Il nome ripetuto su più
// elementi NON è un segnale (vale per centinaia di mostri normali), il kit
// identico sì. Funzione pura, nessuna rete.
import { normalizeMonsterName } from "./textUtils";

const bare = (name) => String(name || "")
  .replace(/\s*\(ID \d+\)$/, "")
  .replace(/\s+2A$/, "")
  .replace(/^(?:Fire|Water|Wind|Light|Dark)\s+/, "")
  .trim();

export const isCandidate = (name) => !/^Imperfect\s/i.test(String(name || "")) && !/\(ID \d+\)$/.test(String(name || ""));

function tokens(descs, ownNames) {
  const skip = new Set(ownNames.flatMap((n) => normalizeMonsterName(n).split(/\s+/)).filter((w) => w.length > 2));
  const out = new Set();
  for (const d of descs) {
    for (const w of String(d || "").toLowerCase().replace(/[^a-z0-9% ]+/g, " ").split(/\s+/)) {
      if (w && !skip.has(w)) out.add(w);
    }
  }
  return out;
}
function jaccard(a, b) {
  if (!a.size && !b.size) return 0;
  let inter = 0;
  for (const x of a) if (b.has(x)) inter++;
  return inter / (a.size + b.size - inter);
}

// entries: [{ name, com2usId, element, awaken, stats: {...numeri}, descs: [testo skill] }]
// twins: { altNormalizzato: canonico } già salvati; rejected: Set di "alt|canonico" tolti a mano.
// Ritorna [{ altName, canonicalName, score }].
export function detectTwins(entries, twins = {}, rejected = new Set()) {
  const known = new Set();
  for (const [alt, can] of Object.entries(twins)) { known.add(alt); known.add(normalizeMonsterName(can)); }
  const groups = new Map();
  for (const e of entries) {
    if (!e?.descs?.length || !e.element) continue;
    const s = e.stats || {};
    const key = [e.element, e.awaken ?? "", e.descs.length, ...Object.keys(s).sort().map((k) => `${k}:${s[k]}`)].join("|");
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(e);
  }
  const out = [];
  for (const list of groups.values()) {
    if (list.length < 2) continue;
    for (let i = 0; i < list.length; i++) {
      for (let j = i + 1; j < list.length; j++) {
        const a = list[i], b = list[j];
        if (bare(a.name).toLowerCase() === bare(b.name).toLowerCase()) continue; // stesso mostro (doppioni d'ID)
        // Non sono collab (Flora, 26/12/2026): le versioni "Imperfect" e i
        // doppioni disambiguati "(ID ...)", che sistema la sincronizzazione.
        if (!isCandidate(a.name) || !isCandidate(b.name)) continue;
        const na = normalizeMonsterName(a.name), nb = normalizeMonsterName(b.name);
        if (known.has(na) || known.has(nb)) continue;
        const names = [bare(a.name), bare(b.name)];
        const score = jaccard(tokens(a.descs, names), tokens(b.descs, names));
        if (score < 0.9) continue;
        // Verso: il canonico è il mostro più vecchio (ID Com2uS più basso).
        const [can, alt] = (a.com2usId ?? 0) <= (b.com2usId ?? 0) ? [a, b] : [b, a];
        if (rejected.has(`${normalizeMonsterName(alt.name)}|${normalizeMonsterName(can.name)}`)) continue;
        out.push({ altName: alt.name, canonicalName: can.name, score: Math.round(score * 100) / 100 });
        known.add(na); known.add(nb);
      }
    }
  }
  return out;
}

// Coppia salvata in tutti e due i versi (Legolas -> Elder Horn e Elder Horn -> Legolas):
// resta l'ultima, che è già quella che vale per i counter (vedi getCanonicalNameMap).
// Nello Speed Tuner sparivano tutti e due (Flora, 2/1/2027: LOTR e Tekken).
export function cleanTwins(twins) {
  const out = { ...(twins || {}) };
  const order = Object.keys(out);
  order.forEach((alt, i) => {
    const can = normalizeMonsterName(out[alt]);
    if (can === alt) { delete out[alt]; return; }
    if (can in out && normalizeMonsterName(out[can]) === alt && order.indexOf(can) > i) delete out[alt];
  });
  return out;
}

// Nello Speed Tuner una voce sola per coppia: { voci, con alt = gli altri nomi }.
// Si segue la coppia fino in fondo (A -> B -> C) e nessun nome va mai perso.
export function mergeTwins(monsters, twins) {
  const map = cleanTwins(twins);
  const byNorm = new Map(monsters.map((m) => [normalizeMonsterName(m.n), m]));
  const dup = (m) => /\(ID \d+\)$/.test(m.n); // doppione: non fa mai da nome principale
  const rootOf = (m) => {
    const seen = new Set();
    let cur = m, key = normalizeMonsterName(m.n);
    while (map[key] && !seen.has(key)) {
      seen.add(key);
      key = normalizeMonsterName(map[key]);
      const next = byNorm.get(key);
      if (next && next.e === m.e && (!dup(next) || dup(m))) cur = next;
    }
    return cur;
  };
  const roots = new Map(monsters.map((m) => [m, rootOf(m)]));
  return monsters.filter((m) => {
    const r = roots.get(m);
    if (r === m || roots.get(r) !== r) return true;
    r.alt = [...(r.alt || []), m.n];
    if (!r.ai && m.i) r.ai = m.i;
    return false;
  });
}
