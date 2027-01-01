"use client";
import { isXmas } from "./ChristmasDecor";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import NicknameHeart from "./NicknameHeart";
import Sticker from "./Sticker";
import WhackADevilmon from "./WhackADevilmon";
import { DEVILMON_CAUGHT_EVENT } from "./AmbientSticker";

function NavPill({ href, icon, children, accent = "gold", external, onClick }) {
  const glows = {
    gold: "rgba(211,169,79,.35)",
    violet: "rgba(147,118,242,.35)",
    ember: "rgba(255,106,53,.35)",
    red: "rgba(216,72,82,.35)",
    blue: "rgba(77,126,194,.35)",
  };
  const glow = glows[accent];

  const Tag = href ? "a" : "button";
  return (
    <Tag
      href={href}
      onClick={onClick}
      target={external ? "_blank" : undefined}
      rel={external ? "noopener noreferrer" : undefined}
      style={{
        display: "inline-flex",
        alignItems: "center",
        gap: 8,
        padding: "7px 14px 7px 8px",
        borderRadius: 10,
        border: "1px solid transparent",
        background: "rgba(255,255,255,.02)",
        color: "var(--text)",
        textDecoration: "none",
        fontFamily: "'Cinzel', serif",
        fontSize: 13,
        fontWeight: 600,
        letterSpacing: ".01em",
        cursor: "pointer",
        transition: "box-shadow .15s, transform .1s",
        whiteSpace: "nowrap",
      }}
      onMouseEnter={(e) => { e.currentTarget.style.boxShadow = `0 0 16px 2px ${glow}`; }}
      onMouseLeave={(e) => { e.currentTarget.style.boxShadow = "none"; }}
    >
      <span
        style={{
          display: "inline-flex", alignItems: "center", justifyContent: "center",
          width: 22, height: 22, borderRadius: 6,
          background: glow, fontSize: 12, flexShrink: 0,
        }}
      >
        {icon}
      </span>
      {children}
    </Tag>
  );
}

export default function Header({ user }) {
  const [xmas, setXmas] = useState(false);
  useEffect(() => { setXmas(isXmas()); }, []);
  const router = useRouter();
  const academy = user?.role === "academy";
  // Rank Accademia diventato tale a sessione già aperta (il token di login non
  // lo sa ancora): si rimanda comunque allo Speed Tuner.
  useEffect(() => {
    if (academy && !window.location.pathname.startsWith("/speed-tuner")) router.replace("/speed-tuner");
  }, [academy]);
  const canManage = user?.role === "admin" || user?.role === "reviewer" || user?.canUploadRoster;
  const [devilmonCount, setDevilmonCount] = useState(user?.devilmonCount || 0);
  const [streak, setStreak] = useState(user?.catchStreak || 0);

  useEffect(() => {
    function onCaught(e) {
      setDevilmonCount(e.detail.count);
      if (e.detail.streak != null) setStreak(e.detail.streak);
    }
    window.addEventListener(DEVILMON_CAUGHT_EVENT, onCaught);
    return () => window.removeEventListener(DEVILMON_CAUGHT_EVENT, onCaught);
  }, []);

  // Minigioco nascosto: click ripetuti sul logo entro una finestra breve.
  // Un click normale ("vai alla home") naviga comunque, solo con un
  // ritardo minimo (appena percettibile) per poter contare eventuali
  // click successivi prima che la pagina cambi — nessun indizio scritto
  // da nessuna parte, nessun avviso, come tutti gli altri easter egg.
  const [showGame, setShowGame] = useState(false);
  const logoClicksRef = useRef(0);
  const logoTimerRef = useRef(null);
  const LOGO_TRIGGER_CLICKS = 6;
  const LOGO_WINDOW_MS = 500;

  function handleLogoClick(e) {
    e.preventDefault();
    logoClicksRef.current += 1;
    clearTimeout(logoTimerRef.current);
    if (logoClicksRef.current >= LOGO_TRIGGER_CLICKS) {
      logoClicksRef.current = 0;
      setShowGame(true);
      return;
    }
    logoTimerRef.current = setTimeout(() => {
      logoClicksRef.current = 0;
      router.push(academy ? "/speed-tuner" : "/defs");
    }, LOGO_WINDOW_MS);
  }

  // Soglie basse apposta: lo sticker ambientale è raro (1/6 a caricamento,
  // garantito solo entro 5), quindi anche "Cacciatore" a 3 catture è già
  // un traguardo vero, non un numero buttato lì a caso.
  const devilmonRank =
    devilmonCount >= 25 ? "Maestro Cacciatore di Devilmon"
    : devilmonCount >= 10 ? "Cacciatore Esperto di Devilmon"
    : devilmonCount >= 3 ? "Cacciatore di Devilmon"
    : null;
  const devilmonColor = devilmonCount >= 25 ? "var(--violet)" : "var(--gold)";

  async function logout() {
    await fetch("/api/auth/logout", { method: "POST" });
    router.push("/login");
    router.refresh();
  }

  return (
    <>
    <div style={{ borderBottom: "1px solid var(--border-soft)", background: "var(--bg-soft)" }}>
      <div style={{ maxWidth: 1040, margin: "0 auto", padding: "16px 20px", display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 12 }}>
        <a href={academy ? "/speed-tuner" : "/defs"} onClick={handleLogoClick} style={{ display: "flex", alignItems: "center", gap: 12, textDecoration: "none", color: "inherit" }}>
          <span style={{ position: "relative", display: "inline-block", width: 46, height: 46 }}>
            <img
              src="/logo.jpg"
              alt="Hunters Nux"
              style={{ width: 46, height: 46, borderRadius: "9999px", border: "1.5px solid var(--gold)", boxShadow: "0 0 18px 2px rgba(255,106,53,.35)" }}
            />
            {/* Cappellino di Natale (20–31 dicembre). */}
            {xmas && (
              <svg aria-hidden="true" viewBox="0 0 60 50" width="44" height="37" style={{ position: "absolute", left: 4, top: -22, transform: "rotate(14deg)", transformOrigin: "50% 90%", pointerEvents: "none", filter: "drop-shadow(0 2px 2px rgba(0,0,0,.45))" }}>
                <defs>
                  <linearGradient id="hwhHatR" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#ff5a5a" />
                    <stop offset=".55" stopColor="#d4202f" />
                    <stop offset="1" stopColor="#8e1220" />
                  </linearGradient>
                  <radialGradient id="hwhHatW" cx=".35" cy=".3" r=".8">
                    <stop offset="0" stopColor="#ffffff" />
                    <stop offset="1" stopColor="#d5dde6" />
                  </radialGradient>
                </defs>
                {/* cono che si piega di lato */}
                <path d="M10 39 C 13 22, 24 9, 40 6 C 49 4.5, 55 9, 54 19 C 51 15.5, 47 15, 45 18 C 44.5 26, 47 33, 51 39 Z" fill="url(#hwhHatR)" />
                <path d="M40 6 C 49 4.5, 55 9, 54 19 C 51 15.5, 47 15, 45 18 C 44 13, 42 9, 40 6 Z" fill="#9e1626" opacity=".55" />
                <path d="M17 33 C 20 22, 27 13, 37 9" stroke="#ff8a8a" strokeWidth="2" strokeLinecap="round" fill="none" opacity=".55" />
                {/* bordo di pelliccia curvo che segue il logo */}
                <path d="M5 38 Q 30 29 56 38 Q 57.5 43 55 46 Q 30 37.5 6 46 Q 3.5 42 5 38 Z" fill="url(#hwhHatW)" />
                {[9, 16, 23, 30, 37, 44, 51].map((x, k) => <circle key={k} cx={x} cy={41.5 - Math.sin((x - 5) / 51 * Math.PI) * 3.6} r="2.6" fill="#fff" opacity=".9" />)}
                {/* pompon */}
                <circle cx="53.5" cy="21.5" r="5.6" fill="url(#hwhHatW)" />
                <circle cx="51.8" cy="19.6" r="1.8" fill="#fff" />
              </svg>
            )}
          </span>
          <div>
            <div className="f-mono" style={{ color: "var(--text-faint)", fontSize: 10.5, letterSpacing: ".18em", textTransform: "uppercase" }}>Hunters Wars</div>
            <h1 className="f-hero" style={{ fontSize: 20, margin: "1px 0 0", color: "var(--gold)" }}>Guild Hub</h1>
          </div>
        </a>
        <div className="hwh-nav" style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {/* Rank Accademia (21/12/2026): solo lo Speed Tuner. */}
          {!academy && <NavPill href="/defs" icon="⚔" accent="gold">Counters</NavPill>}
          {!academy && <NavPill href="/difese-gilda" icon="🛡" accent="blue">Difese Gilda</NavPill>}
          {!academy && <NavPill href="/def-builds" icon="🧱" accent="ember">DEF BUILDS</NavPill>}
          {!academy && <NavPill href="/deck-build" icon="🗡" accent="violet">ATK Deck</NavPill>}
          {!academy && <NavPill href="/miei-team" icon="🧩" accent="gold">I miei team</NavPill>}
          {!academy && <NavPill href="/previsione-siege" icon="📈" accent="red">Previsione</NavPill>}
          <NavPill href="/speed-tuner" icon="⏱" accent="blue">Speed Tuner</NavPill>
          {canManage && !academy && (
            <NavPill href="/admin" icon="⚙" accent="ember">{user.role === "admin" ? "Admin" : "Gestione"}</NavPill>
          )}
          {!academy && <NavPill href="https://sw-guild-site.vercel.app" icon="🎁" accent="gold" external>Redeem codici</NavPill>}
          <span className="hwh-nav-me" style={{ display: "inline-flex", alignItems: "center", gap: 10 }}>
          <span className="f-mono" style={{ fontSize: 11, color: "var(--text-faint)", marginLeft: 4 }}><NicknameHeart isOwn>{user?.nickname}</NicknameHeart></span>
          <span className="f-mono" title={devilmonRank || "Devilmon catturati"} style={{ fontSize: 11, color: devilmonColor, display: "inline-flex", alignItems: "center", gap: 3 }}>
            <Sticker name="saltella" size={32} alt="" />
            x{devilmonCount}
          </span>
          {streak > 1 && (
            <span className="f-mono" title={`${streak} giorni di fila`} style={{ fontSize: 11, color: "var(--ember)" }}>
              🔥{streak}
            </span>
          )}
          </span>
          <NavPill icon="↪" accent="red" onClick={logout}>Esci</NavPill>
        </div>
      </div>
    </div>
    {showGame && <WhackADevilmon onClose={() => setShowGame(false)} />}
    </>
  );
}
