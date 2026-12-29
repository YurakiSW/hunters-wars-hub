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

const ELEMENT_ICON = { fire: "/game/fire.png", water: "/game/water.png", wind: "/game/wind.png", light: "/game/light.png", dark: "/game/dark.png" };

function hashHue(str) {
  let h = 0;
  for (let i = 0; i < str.length; i++) h = (h * 31 + str.charCodeAt(i)) % 360;
  return h;
}

export default function MonsterCrest({ name, size = 40, lead = false, noSplit = false, square = false }) {
  const [icon, setIcon] = useState(undefined);
  const [twinIcon, setTwinIcon] = useState(null);
  const [info, setInfo] = useState(null); // elemento e awakening, per la cornice "come in gioco"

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
      const m = list.find((x) => normalize(x.name) === target) || list.find((x) => normalize(x.name) === normalize(name.replace(/ \(ID \d+\)$/, "")));
      const off = m?.isAlias && m.officialName ? list.find((x) => normalize(x.name) === normalize(m.officialName)) : m;
      setInfo(off ? { element: off.element || null, awaken: off.awaken ?? null } : null);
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

  // Cornice "come in gioco" su tutto il sito (Flora, 29/12/2026): bordo
  // dorato per il leader, 6 stelle, attributo; la dimensione resta quella
  // decisa per ogni pagina (la cornice sta DENTRO `size`).
  const pad = Math.max(2, Math.round(size * 0.05));
  const inner = size - pad * 2;
  const el = String(info?.element || "").toLowerCase();
  const star = info?.awaken >= 2 ? "/game/star-awakened2.png" : "/game/star-awakened.png";
  const starSize = Math.max(6, Math.round(size * 0.14));
  const showStars = size >= 30;
  const showEl = size >= 22 && ELEMENT_ICON[el];
  const radius = Math.max(5, Math.round(size * 0.17));
  return (
    <div
      title={name}
      style={{
        width: size, height: size, padding: pad, borderRadius: radius, flexShrink: 0, position: "relative", boxSizing: "border-box",
        background: lead ? "linear-gradient(135deg,#ffe08a,#b8862e 55%,#ffe7a3)" : "linear-gradient(135deg,#8b7aa8,#463a5c 55%,#a796c4)",
        boxShadow: lead ? "0 0 0 1px #3d2f14, 0 2px 8px rgba(211,169,79,.35)" : "0 0 0 1px #1a1424",
      }}
    >
      <div style={{
        width: inner, height: inner, borderRadius: Math.max(3, radius - pad), overflow: "hidden", position: "relative",
        background: icon ? "var(--bg-soft)" : `hsl(${hue} 55% 16%)`, display: "flex", alignItems: "center", justifyContent: "center",
      }}>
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
          <span className="f-display" style={{ color: "#ffffff", textShadow: "0 1px 2px rgba(0,0,0,.7)", fontSize: inner * 0.34, fontWeight: 800 }}>
            {(name || "?").slice(0, 2).toUpperCase()}
          </span>
        )}
      </div>
      {showStars && (
        <div style={{ position: "absolute", top: Math.max(0, pad - 2), left: "50%", transform: "translateX(-50%)", display: "flex", pointerEvents: "none" }}>
          {[0, 1, 2, 3, 4, 5].map((i) => <img key={i} src={star} alt="" style={{ width: starSize, height: starSize, marginLeft: i ? -Math.round(starSize * 0.22) : 0, filter: "drop-shadow(0 1px 1px rgba(0,0,0,.8))" }} />)}
        </div>
      )}
      {showEl && (
        <img src={ELEMENT_ICON[el]} alt={el} style={{ position: "absolute", right: -2, bottom: -2, width: Math.round(size * 0.3), height: Math.round(size * 0.3), filter: "drop-shadow(0 1px 2px rgba(0,0,0,.8))", pointerEvents: "none" }} />
      )}
      {lead && size >= 34 && (
        <span style={{ position: "absolute", top: -Math.round(size * 0.13), right: -Math.round(size * 0.12), background: "linear-gradient(180deg,#ffe08a,#c08a2a)", color: "#2a1a05", fontWeight: 900, fontSize: Math.max(7, Math.round(size * 0.14)), letterSpacing: 0.4, padding: "0 3px", borderRadius: 3, border: "1px solid #3d2f14", boxShadow: "0 1px 3px rgba(0,0,0,.6)", lineHeight: 1.35, pointerEvents: "none" }}>LEAD</span>
      )}
    </div>
  );
}
