"use client";
import { useEffect, useState } from "react";
import { normalizeMonsterName as normalize } from "../lib/textUtils";

// Cache condivisa in memoria: tutti i MonsterCrest della pagina fanno UNA
// sola richiesta, non una a testa. La lista arriva da /api/admin/monsters,
// che unisce i mostri sincronizzati da swarfarm.com (in automatico) e
// quelli aggiunti a mano dall'Admin.
let cache = null;
let pending = null;
export function getMonsterList() {
  if (cache) return Promise.resolve(cache);
  if (!pending) {
    pending = fetch("/api/admin/monsters")
      .then((r) => r.json())
      .then((d) => {
        cache = d.monsters || [];
        return cache;
      })
      .catch(() => []);
  }
  return pending;
}

// Stessa logica di cache per le coppie collab <-> normale: una sola
// richiesta per pagina, condivisa da tutte le icone.
let twinCache = null;
let twinPending = null;
function getTwinPairs() {
  if (twinCache) return Promise.resolve(twinCache);
  if (!twinPending) {
    twinPending = fetch("/api/admin/monsters/twins")
      .then((r) => r.json())
      .then((d) => {
        twinCache = d.pairs || [];
        return twinCache;
      })
      .catch(() => []);
  }
  return twinPending;
}

// Da chiamare dopo aver sincronizzato il bestiario: la lista mostri è in
// cache condivisa, senza svuotarla i mostri nuovi non comparirebbero fino
// a un reload completo della pagina.
export function invalidateMonsterCache() {
  cache = null;
  pending = null;
}

// Da chiamare dopo aver aggiunto/rimosso una coppia in admin: senza questo
// le icone continuerebbero a mostrare la versione vecchia fino al reload.
export function invalidateTwinCache() {
  twinCache = null;
  twinPending = null;
}

function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
  return h;
}

export default function MonsterCrest({ name, size = 40, lead = false, noSplit = false, square = false }) {
  const [icon, setIcon] = useState(undefined);
  const [twinIcon, setTwinIcon] = useState(null);

  useEffect(() => {
    let alive = true;
    Promise.all([getMonsterList(), noSplit ? Promise.resolve([]) : getTwinPairs()]).then(([list, pairs]) => {
      if (!alive) return;
      const target = normalize(name);
      const iconOf = (n) => list.find((m) => normalize(m.name) === normalize(n))?.iconUrl || null;
      // Fallback (07/08/2026, Flora): un counter/difesa già approvato tiene
      // il nome congelato a quando è stato creato — se quel giorno il sync
      // aveva quel mostro come "Nome (ID xxxxx)" (disambiguato) e poi
      // abbiamo confermato che il nome pulito spetta a lui, la stringa
      // esatta "Nome (ID xxxxx)" sparisce dall'elenco e l'icona smette di
      // trovarsi — pur restando lo stesso identico mostro. Se la ricerca
      // esatta fallisce, si riprova senza il suffisso "(ID...)": stessa
      // icona, senza dover toccare i dati salvati del counter.
      const iconOfWithFallback = (n) => iconOf(n) || iconOf(n.replace(/ \(ID \d+\)$/, ""));
      setIcon(iconOfWithFallback(name));
      // Se questo mostro fa parte di una coppia collab <-> normale, mostriamo
      // metà faccia per ciascuna versione: si capisce a colpo d'occhio che il
      // counter vale per entrambe, senza doverlo scrivere.
      const pair = pairs.find(
        (p) => normalize(p.canonical) === target || p.alts.some((a) => normalize(a) === target)
      );
      if (!pair) return setTwinIcon(null);
      // L'ordine delle due metà è FISSO per coppia (canonica a sinistra,
      // alternativa a destra) e non dipende da quale dei due nomi è salvato
      // nel counter: altrimenti lo stesso mostro apparirebbe specchiato da
      // una card all'altra, rendendo impossibile riconoscerlo a colpo d'occhio.
      setTwinIcon({ left: iconOf(pair.canonical), right: iconOf(pair.alts[0]) });
    });
    return () => { alive = false; };
  }, [name, noSplit]);

  const key = normalize(name);
  const hue = hashHue(key || "x");

  return (
    <div
      title={name}
      style={{
        width: size,
        height: size,
        borderRadius: square ? Math.max(6, Math.round(size * 0.2)) : "9999px",
        border: `2px solid ${lead ? "var(--gold)" : "var(--border)"}`,
        background: icon ? "var(--bg-soft)" : `hsl(${hue} 55% 16%)`,
        overflow: "hidden",
        display: "flex",
        alignItems: "center",
        justifyContent: "center",
        flexShrink: 0,
        position: "relative",
      }}
    >
      {twinIcon?.left && twinIcon?.right ? (
        // Mezza e mezza, sempre con lo stesso lato per ciascuna versione.
        <div style={{ position: "absolute", inset: 0, display: "flex" }} title={`${name} (versione collab e normale)`}>
          <img src={twinIcon.left} alt={name} style={{ width: "50%", height: "100%", objectFit: "cover", objectPosition: "left center" }} />
          <img src={twinIcon.right} alt="" style={{ width: "50%", height: "100%", objectFit: "cover", objectPosition: "right center" }} />
          <span style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1, background: "rgba(0,0,0,.45)" }} />
        </div>
      ) : icon ? (
        <img src={icon} alt={name} style={{ width: "100%", height: "100%", objectFit: "cover" }} />
      ) : (
        <span className="f-display" style={{ color: "#ffffff", textShadow: "0 1px 2px rgba(0,0,0,.7)", fontSize: size * 0.34, fontWeight: 800 }}>
          {(name || "?").slice(0, 2).toUpperCase()}
        </span>
      )}
    </div>
  );
}
