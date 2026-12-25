"use client";
import { useEffect, useRef, useState } from "react";

// Natale sul sito (Flora, 25/12/2026): neve che cade, neve sulle schede e un
// cumulo in fondo alla pagina. Si accende da sola dal 20 al 31 dicembre (ora
// di Londra) e il 1° gennaio sparisce senza toccare niente.
// Leggera: un canvas, pochi fiocchi, si ferma se la scheda del browser non è
// visibile; chi ha chiesto meno animazioni vede solo la neve ferma.
export function isXmas() {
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
      <SantaFlyby />
      <canvas ref={ref} aria-hidden="true" style={{ position: "fixed", inset: 0, pointerEvents: "none", zIndex: 30 }} />
      {/* Cumulo di neve sul fondo dello schermo: basso e "trasparente" ai clic. */}
      <svg aria-hidden="true" viewBox="0 0 1200 60" preserveAspectRatio="none" style={{ position: "fixed", left: 0, bottom: 0, width: "100%", height: 26, pointerEvents: "none", zIndex: 29 }}>
        <path d="M0 40 C 80 10 160 12 240 30 S 400 8 480 26 S 640 6 720 28 S 880 10 960 24 S 1120 8 1200 30 L1200 60 L0 60 Z" fill="#eef4ff" opacity="0.92" />
        <path d="M0 50 C 120 32 220 36 330 46 S 560 30 700 44 S 950 32 1200 46 L1200 60 L0 60 Z" fill="#ffffff" />
      </svg>
    </>
  );
}


// ---------------- Babbo Natale in pixel art (Flora, 25/12/2026) ----------------
// Ogni tanto attraversa lo schermo sulla slitta con le renne e lascia cadere
// pergamene (disegno nostro, generico). A ogni passaggio cambiano lato,
// altezza, inclinazione e grandezza: piccolo e lento = lontano, grande e
// veloce = vicino, come se si avvicinasse e si allontanasse.
const PAL = {
  b: "#8a5a2b", d: "#5e3b1a", a: "#c9a46a", r: "#e8322f", w: "#f4f4f4", p: "#f2c9a0", k: "#222",
  s: "#c0262d", g: "#e3b23c", y: "#d9a520", t: "#e9d8a6", u: "#7b5cd6", e: "#3b2a6e",
};
const REINDEER = [
  "a.a.........",
  ".aa.........",
  ".ddb........",
  "rbbbbbbbbb..",
  "..bbbbbbbbb.",
  "..bbbbbbbbb.",
  "..b.b...b.b.",
  "..d.d...d.d.",
];
const SLEIGH = [
  "......ww..........",
  ".....rrrr.........",
  "....rrrrrr........",
  "....pkpkp.........",
  "....wwwww.........",
  "...rrrrrrr........",
  "gggrrrrrrrgggggg..",
  "ssssssssssssssssg.",
  ".ssssssssssssssg..",
  "y..............y..",
  "yyyyyyyyyyyyyyyyy.",
];
const SCROLL = [
  ".tttttt.",
  "teuuuuet",
  "tuuuuuut",
  "teuuuuet",
  ".tttttt.",
];
function Pixels({ map, px, flip = false, style }) {
  const w = map[0].length, h = map.length;
  const rects = [];
  map.forEach((row, y) => [...row].forEach((c, x) => {
    if (c !== "." && PAL[c]) rects.push(<rect key={`${x}-${y}`} x={flip ? w - 1 - x : x} y={y} width="1.02" height="1.02" fill={PAL[c]} />);
  }));
  return <svg width={w * px} height={h * px} viewBox={`0 0 ${w} ${h}`} shapeRendering="crispEdges" style={style}>{rects}</svg>;
}

function SantaFlyby() {
  const ref = useRef(null);
  const [run, setRun] = useState(null); // parametri del passaggio in corso
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let t = setTimeout(function next() {
      if (!document.hidden) {
        const scale = 0.55 + Math.random() * 1.9;           // lontano … vicino
        const ltr = Math.random() < 0.5;
        const y0 = 6 + Math.random() * 45, y1 = Math.max(3, Math.min(70, y0 + (Math.random() * 30 - 15)));
        setRun({ id: Date.now(), scale, ltr, y0, y1, dur: 15000 / Math.sqrt(scale) });
      }
      t = setTimeout(next, 40000 + Math.random() * 70000);   // ogni 40–110 secondi
    }, 6000 + Math.random() * 8000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!run || !ref.current) return;
    const el = ref.current;
    const vw = window.innerWidth, vh = window.innerHeight;
    const width = el.offsetWidth;
    const from = run.ltr ? -width - 20 : vw + 20, to = run.ltr ? vw + 20 : -width - 20;
    const anim = el.animate([
      { transform: `translate(${from}px, ${(run.y0 / 100) * vh}px)` },
      { transform: `translate(${(from + to) / 2}px, ${(((run.y0 + run.y1) / 2 - 4) / 100) * vh}px)` },
      { transform: `translate(${to}px, ${(run.y1 / 100) * vh}px)` },
    ], { duration: run.dur, easing: "linear" });
    // Pergamene: ne cadono alcune durante il passaggio, da dove si trova la slitta.
    const drops = [];
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      drops.push(setTimeout(() => {
        const r = el.getBoundingClientRect();
        if (r.right < 0 || r.left > vw) return;
        const sc = document.createElement("div");
        sc.style.cssText = `position:fixed;left:${r.left + r.width * (run.ltr ? 0.82 : 0.18)}px;top:${r.top + r.height * 0.75}px;pointer-events:none;z-index:31;`;
        sc.innerHTML = scrollSvg(Math.max(2, Math.round(3 * run.scale)));
        document.body.appendChild(sc);
        const fall = sc.animate([
          { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
          { transform: `translate(${(Math.random() * 80 - 40) * run.scale}px, ${(35 + Math.random() * 40) * window.innerHeight / 100}px) rotate(${Math.random() * 540 - 270}deg)`, opacity: 0 },
        ], { duration: 2600 + Math.random() * 1600, easing: "cubic-bezier(.3,.1,.7,1)" });
        fall.onfinish = () => sc.remove();
      }, run.dur * (0.2 + 0.6 * (i + Math.random() * 0.8) / n)));
    }
    anim.onfinish = () => setRun(null);
    return () => { anim.cancel(); drops.forEach(clearTimeout); };
  }, [run]);

  if (!run) return null;
  const px = Math.max(2, Math.round(3 * run.scale));
  return (
    <div ref={ref} aria-hidden="true" style={{ position: "fixed", left: 0, top: 0, zIndex: 31, pointerEvents: "none", display: "flex", alignItems: "flex-end", gap: px, flexDirection: run.ltr ? "row" : "row-reverse", opacity: 0.55 + Math.min(0.45, run.scale * 0.25), filter: run.scale < 0.9 ? "brightness(.8)" : "none" }}>
      <Pixels map={SLEIGH} px={px} flip={!run.ltr} />
      <svg width={px * 4} height={px * 8} viewBox="0 0 4 8" style={{ marginBottom: px * 4 }}><line x1="0" y1="4" x2="4" y2="3" stroke="#d9a520" strokeWidth="0.3" /></svg>
      <Pixels map={REINDEER} px={px} flip={!run.ltr} style={{ marginBottom: px * 3 }} />
      <Pixels map={REINDEER} px={px} flip={!run.ltr} style={{ marginBottom: px * 4 }} />
    </div>
  );
}
function scrollSvg(px) {
  const w = SCROLL[0].length, h = SCROLL.length;
  let r = "";
  SCROLL.forEach((row, y) => [...row].forEach((c, x) => { if (c !== "." && PAL[c]) r += `<rect x="${x}" y="${y}" width="1.02" height="1.02" fill="${PAL[c]}"/>`; }));
  return `<svg width="${w * px}" height="${h * px}" viewBox="0 0 ${w} ${h}" shape-rendering="crispEdges">${r}</svg>`;
}
