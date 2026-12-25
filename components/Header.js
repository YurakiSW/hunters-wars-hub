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
              <svg aria-hidden="true" viewBox="0 0 40 32" width="34" height="27" style={{ position: "absolute", left: -9, top: -17, transform: "rotate(-18deg)", pointerEvents: "none" }}>
                <path d="M6 26 C 10 12, 22 2, 34 8 C 30 12, 26 18, 30 26 Z" fill="#d42b2b" />
                <path d="M22 4 C 26 3, 31 4, 34 8" stroke="#a61e1e" strokeWidth="1" fill="none" />
                <rect x="3" y="23" width="30" height="7" rx="3.5" fill="#f5f5f5" />
                <circle cx="35" cy="9" r="4" fill="#f5f5f5" />
              </svg>
            )}
          </span>
          <div>
            <div className="f-mono" style={{ color: "var(--text-faint)", fontSize: 10.5, letterSpacing: ".18em", textTransform: "uppercase" }}>Hunters Wars</div>
            <h1 className="f-hero" style={{ fontSize: 20, margin: "1px 0 0", color: "var(--gold)" }}>Counter Siege</h1>
          </div>
        </a>
        <div style={{ display: "flex", alignItems: "center", gap: 10, flexWrap: "wrap" }}>
          {/* Rank Accademia (21/12/2026): solo lo Speed Tuner. */}
          {!academy && <NavPill href="/defs" icon="⚔" accent="gold">Counters</NavPill>}
          {!academy && <NavPill href="/difese-gilda" icon="🛡" accent="blue">Difese Gilda</NavPill>}
          {!academy && <NavPill href="/def-builds" icon="🧱" accent="ember">DEF BUILDS</NavPill>}
          {!academy && <NavPill href="/deck-build" icon="🗡" accent="violet">ATK Deck</NavPill>}
          {!academy && <NavPill href="/previsione-siege" icon="📈" accent="red">Previsione</NavPill>}
          <NavPill href="/speed-tuner" icon="⏱" accent="blue">Speed Tuner</NavPill>
          {canManage && !academy && (
            <NavPill href="/admin" icon="⚙" accent="ember">{user.role === "admin" ? "Admin" : "Gestione"}</NavPill>
          )}
          {!academy && <NavPill href="https://sw-guild-site.vercel.app" icon="🎁" accent="gold" external>Redeem codici</NavPill>}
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
          <NavPill icon="↪" accent="red" onClick={logout}>Esci</NavPill>
        </div>
      </div>
    </div>
    {showGame && <WhackADevilmon onClose={() => setShowGame(false)} />}
    </>
  );
}
