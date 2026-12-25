"use client";
import { useEffect, useRef, useState } from "react";

// Natale sul sito (Flora, 25/12/2026): neve che cade, neve sulle schede e un
// cumulo in fondo alla pagina. Si accende da sola dal 20 al 31 dicembre (ora
// di Londra) e il 1° gennaio sparisce senza toccare niente.
// Leggera: un canvas, pochi fiocchi, si ferma se la scheda del browser non è
// visibile; chi ha chiesto meno animazioni vede solo la neve ferma.
function isXmas() {
  const parts = new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/London", month: "numeric", day: "numeric" }).formatToParts(new Date());
  const m = Number(parts.find((p) => p.type === "month")?.value);
  const d = Number(parts.find((p) => p.type === "day")?.value);
  return m === 12 && d >= 20;
}

export default function ChristmasDecor() {
  const [on, setOn] = useState(false);
  const ref = useRef(null);

  useEffect(() => {
    if (!isXmas()) return;
    setOn(true);
    document.documentElement.classList.add("xmas");
    return () => document.documentElement.classList.remove("xmas");
  }, []);

  useEffect(() => {
    if (!on) return;
    const cv = ref.current;
    if (!cv) return;
    const ctx = cv.getContext("2d");
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    let w = 0, h = 0, raf = 0;
    const resize = () => { w = cv.width = window.innerWidth; h = cv.height = window.innerHeight; };
    resize();
    window.addEventListener("resize", resize);
    const n = w < 700 ? 35 : 70;
    const flakes = Array.from({ length: n }, () => ({
      x: Math.random() * w, y: Math.random() * h, r: 1 + Math.random() * 2.4,
      vy: 0.3 + Math.random() * 0.9, vx: -0.3 + Math.random() * 0.6, o: 0.35 + Math.random() * 0.5, p: Math.random() * 6.28,
    }));
    const draw = () => {
      ctx.clearRect(0, 0, w, h);
      for (const f of flakes) {
        ctx.globalAlpha = f.o;
        ctx.beginPath(); ctx.arc(f.x, f.y, f.r, 0, 6.283); ctx.fillStyle = "#fff"; ctx.fill();
      }
    };
    const step = () => {
      for (const f of flakes) {
        f.p += 0.01; f.y += f.vy; f.x += f.vx + Math.sin(f.p) * 0.3;
        if (f.y > h + 5) { f.y = -5; f.x = Math.random() * w; }
        if (f.x > w + 5) f.x = -5; else if (f.x < -5) f.x = w + 5;
      }
      draw();
      raf = requestAnimationFrame(step);
    };
    const vis = () => { cancelAnimationFrame(raf); if (!document.hidden && !reduce) raf = requestAnimationFrame(step); };
    if (reduce) draw(); else raf = requestAnimationFrame(step);
    document.addEventListener("visibilitychange", vis);
    return () => { cancelAnimationFrame(raf); window.removeEventListener("resize", resize); document.removeEventListener("visibilitychange", vis); };
  }, [on]);

  if (!on) return null;
  return (
    <>
      <canvas ref={ref} aria-hidden="true" style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 30 }} />
      {/* Cumulo di neve sul fondo dello schermo: basso e "trasparente" ai clic. */}
      <svg aria-hidden="true" viewBox="0 0 1200 60" preserveAspectRatio="none" style={{ position: "fixed", left: 0, bottom: 0, width: "100%", height: 26, pointerEvents: "none", zIndex: 29 }}>
        <path d="M0 40 C 80 10 160 12 240 30 S 400 8 480 26 S 640 6 720 28 S 880 10 960 24 S 1120 8 1200 30 L1200 60 L0 60 Z" fill="#eef4ff" opacity="0.92" />
        <path d="M0 50 C 120 32 220 36 330 46 S 560 30 700 44 S 950 32 1200 46 L1200 60 L0 60 Z" fill="#ffffff" />
      </svg>
    </>
  );
}
