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
      <ChristmasScene />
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
// Tutti gli sprite sono disegnati rivolti a DESTRA; per il volo verso
// sinistra si specchia l'intero gruppo.
const PAL = {
  b: "#8b5a2b", B: "#6b4220", c: "#d9b88a", d: "#3a2412", a: "#e9d3a8",
  k: "#1b1b1b", R: "#ff3b30", g: "#f2c14e", G: "#2f8f46", H: "#1f6b34", L: "#45b35f",
  r: "#d6283b", q: "#a81c2c", w: "#ffffff", W: "#dfe7ef", p: "#f6c9a3", o: "#9a6a3a", O: "#7a4f27",
  S: "#b3202f", s: "#8c1825", y: "#f0c043", Y: "#ffe27a",
  t: "#f3e2b8", T: "#d9bf86", D: "#7a4f27", m: "#5fcf7a", M: "#3fa45a", n: "#ff8fb1",
  u: "#4aa3ff", v: "#ff6b3d", e: "#9a7cff", z: "#ffd84a",
  C: "#8fd8ff", E: "#3f86e0", F: "#d3dae4", I: "#8a95a6", P: "#7a5ad6", Q: "#4a2f90",
  U: "#7ee08a", V: "#2e9a4a", X: "#9ff4ff", f: "#ff9a3d", j: "#ff8fa8", K: "#3a7d4f",
  A: "#9b7be0", Z: "#5d3fa8", J: "#c9f0ff",
};
// Renna, due fotogrammi di galoppo. N = naso (k nero, R rosso per Rudolph).
const DEER_TOP = [
  "............a..a..",
  "...........aa.aa..",
  "............aaa...",
  "............bbbb..",
  "............bkbbbN",
  "............bbcc..",
  "...........gbbb...",
  "..bbbbbbbbbbbbb...",
  ".wbbbbbbbbbbbbb...",
  "..Bccccccccccbb...",
];
const DEER_A = [...DEER_TOP,
  "..BB........bb....",
  ".BB..........bb...",
  ".d............d...",
];
const DEER_B = [...DEER_TOP,
  "....bb....bb......",
  "....Bb....bB......",
  "....dd....dd......",
];
const SLEIGH = [
  "..........ww.............",
  ".........rrrw............",
  "........rrrq.............",
  ".......rrrrrr............",
  ".......wwwwww............",
  ".......pkppkp............",
  "...oo..pwwwwpp...........",
  "..oOoo.wwwwwwrp.........y",
  "..ooOorrwwwwrrr.........y",
  ".ooooOorrrrrrrr........yy",
  "SSSSSSSSSSSSSSSSSSSSSSSy.",
  "SggggggggggggggggggggggS.",
  ".SSSSSSSSSSSSSSSSSSSSSs..",
  "..y......y........y......",
  "yyyyyyyyyyyyyyyyyyyyyyyy.",
];
const SCROLL = [
  ".DD......DD.",
  "DttTTTTTTttD",
  "DttTTrrTTttD",
  "DttTTrrTTttD",
  "DttTTTTTTttD",
  ".DD......DD.",
];
// Pergamene per tipo (disegno nostro, colori per riconoscerle).
// [peso, chiaro, ombra, sigillo, bordi]; "ld" = metà luce e metà buio.
const SCROLL_TYPES = [
  { w: 28, t: "#c9b896", T: "#9c8b6a", r: "#5a4632", D: "#5a4632" },              // sconosciuta
  { w: 28, t: "#7cc4ff", T: "#3f86e0", r: "#e9f6ff", D: "#1f4f99" },              // mistica
  { w: 14, ld: true, r: "#ffe27a", D: "#2a1d4f" },                                // luce e buio
  { w: 18, t: "#ffd84a", T: "#e0a21a", r: "#c0262d", D: "#8a5a10" },              // leggendaria
  { w: 7, t: "#ff8be0", T: "#9b6bff", r: "#fff3a6", D: "#5a2fa0" },               // trascendenza
  { w: 5, t: "#ff7a6b", T: "#d43c3c", r: "#ffe27a", D: "#7a1a1a" },               // fuoco/acqua/vento: una a caso
];
const ELEM = [["#ff7a6b", "#d43c3c", "#7a1a1a"], ["#6fd0ff", "#2f8fd6", "#16507a"], ["#ffe07a", "#e0b020", "#7a5a10"]];
function randomScroll(px) {
  let x = Math.random() * SCROLL_TYPES.reduce((n, t) => n + t.w, 0);
  let ty = SCROLL_TYPES[0];
  for (const t of SCROLL_TYPES) { if ((x -= t.w) < 0) { ty = t; break; } }
  if (ty === SCROLL_TYPES[5]) { const e = ELEM[Math.floor(Math.random() * 3)]; ty = { t: e[0], T: e[1], r: "#fff3c4", D: e[2] }; }
  let r = "";
  SCROLL.forEach((row, y) => [...row].forEach((c, x) => {
    if (c === ".") return;
    let col;
    if (ty.ld && c !== "r" && c !== "D") col = x < 6 ? (c === "t" ? "#fff6d0" : "#e8d48e") : (c === "t" ? "#6a4bc0" : "#3e2a80");
    else col = ty[c];
    r += `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${col}"/>`;
  }));
  const glow = ty.ld || ty === SCROLL_TYPES[3] || ty === SCROLL_TYPES[4] ? `filter:drop-shadow(0 0 ${px * 2}px ${ty.ld ? "#c9b6ff" : ty.t});` : "";
  return `<svg style="${glow}" width="${12 * px}" height="${6 * px}" viewBox="0 0 12 6" shape-rendering="crispEdges">${r}</svg>`;
}
function rectsOf(map, ox = 0, oy = 0, sub = {}) {
  const out = [];
  map.forEach((row, y) => [...row].forEach((ch, x) => {
    const c = sub[ch] || ch;
    if (c !== "." && PAL[c]) out.push(<rect key={`${ox}-${oy}-${x}-${y}`} x={ox + x} y={oy + y} width="1.03" height="1.03" fill={PAL[c]} />);
  }));
  return out;
}
export function Pixels({ map, px, style, className }) {
  return (
    <svg className={className} width={map[0].length * px} height={map.length * px} viewBox={`0 0 ${map[0].length} ${map.length}`} shapeRendering="crispEdges" style={style}>
      {rectsOf(map)}
    </svg>
  );
}
function svgString(map, px) {
  let r = "";
  map.forEach((row, y) => [...row].forEach((c, x) => { if (c !== "." && PAL[c]) r += `<rect x="${x}" y="${y}" width="1.03" height="1.03" fill="${PAL[c]}"/>`; }));
  return `<svg width="${map[0].length * px}" height="${map.length * px}" viewBox="0 0 ${map[0].length} ${map.length}" shape-rendering="crispEdges">${r}</svg>`;
}

// Gruppo completo: slitta + 2 renne (davanti Rudolph), redini dorate.
const TEAM_W = 70, TEAM_H = 17;
function Deer({ x, y, rudolph, phase }) {
  const sub = { N: rudolph ? "R" : "k" };
  return (
    <g className={phase ? "hwh-bob2" : "hwh-bob1"}>
      <g className="hwh-fa">{rectsOf(DEER_A, x, y, sub)}</g>
      <g className="hwh-fb">{rectsOf(DEER_B, x, y, sub)}</g>
      {rudolph && <circle className="hwh-nose" cx={x + 17.5} cy={y + 4.5} r="1.8" fill="#ff3b30" />}
    </g>
  );
}
function Team({ px }) {
  return (
    <svg width={TEAM_W * px} height={TEAM_H * px} viewBox={`0 0 ${TEAM_W} ${TEAM_H}`} shapeRendering="crispEdges" style={{ overflow: "visible" }}>
      {/* redini: dalla mano di Babbo ai collari */}
      <path d={`M14.5 8.5 Q 24 5, 39.5 6.5 L 47 5.5 Q 52 4.5, 59.5 4.5`} stroke="#f2c14e" strokeWidth="0.45" fill="none" shapeRendering="geometricPrecision" />
      {rectsOf(SLEIGH, 0, 2)}
      <Deer x={28} y={1} phase={0} />
      <Deer x={48} y={-1} rudolph phase={1} />
    </svg>
  );
}

// Striscione "BUON NATALE" trainato dalla slitta: stoffa rossa con bordo
// dorato, scritta pixel bianca con ombra, coda a rondine, sventola.
const FONT = {
  B: ["####.", "#...#", "#...#", "####.", "#...#", "#...#", "####."],
  U: ["#...#", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  O: [".###.", "#...#", "#...#", "#...#", "#...#", "#...#", ".###."],
  N: ["#...#", "##..#", "#.#.#", "#.#.#", "#..##", "#...#", "#...#"],
  A: [".###.", "#...#", "#...#", "#####", "#...#", "#...#", "#...#"],
  T: ["#####", "..#..", "..#..", "..#..", "..#..", "..#..", "..#.."],
  L: ["#....", "#....", "#....", "#....", "#....", "#....", "#####"],
  E: ["#####", "#....", "#....", "####.", "#....", "#....", "#####"],
  "*": [".....", "..#..", ".###.", "#####", ".###.", ".#.#.", "....."],
};
function bannerLayout() {
  const text = "* BUON NATALE *";
  const px = []; // [x, y, kind] kind: t = testo, s = stella
  let x = 0;
  for (const ch of text) {
    if (ch === " ") { x += 4; continue; }
    const g = FONT[ch];
    g.forEach((row, y) => [...row].forEach((c, dx) => { if (c === "#") px.push([x + dx, y, ch === "*" ? "s" : "t"]); }));
    x += 6;
  }
  return { glyphs: px, w: x - 1 };
}
const BANNER = bannerLayout();
function Banner({ px, ropeRight }) {
  const pad = 4, clothW = BANNER.w + pad * 2, tail = 5, rope = 9;
  const top = 2, h = 11; // stoffa da y=2 a y=12
  const W = clothW + tail + rope;
  // colonne della stoffa (x relativo alla stoffa, 0 = lato verso la slitta)
  const cols = [];
  for (let cx = 0; cx < clothW + tail; cx++) {
    const rects = [];
    for (let y = 0; y < h; y++) {
      // coda a rondine: tacca triangolare sul lato lontano
      if (cx >= clothW) {
        const k = cx - clothW; // 0..tail-1
        const notch = Math.round((k + 1) * (h / 2) / tail);
        if (y > (h - 1) / 2 - notch && y < (h - 1) / 2 + notch) continue;
      }
      const border = y === 0 || y === h - 1 || cx === 0;
      let fill = border ? "#f2c14e" : (y === 1 || y === h - 2) ? "#b81f2e" : "#d6283b";
      if (!border && (cx + y) % 9 === 0) fill = "#c42232";
      rects.push(<rect key={y} x={0} y={top + y} width="1.03" height="1.03" fill={fill} />);
    }
    // testo: posizionato sullo schermo, così si legge sempre da sinistra a destra
    const sx = ropeRight ? clothW + tail - 1 - cx : cx;
    const tStart = (ropeRight ? tail : 1) + Math.floor((clothW - 1 - BANNER.w) / 2);
    BANNER.glyphs.forEach(([gx, gy, kind], i) => {
      if (gx + tStart === sx) {
        rects.push(<rect key={`sh${i}`} x={0.0} y={top + 2 + gy + 0.5} width="1.03" height="1.03" fill="#7a1220" opacity=".7" />);
        rects.push(<rect key={`g${i}`} x={0} y={top + 2 + gy} width="1.03" height="1.03" fill={kind === "s" ? "#ffe27a" : "#ffffff"} />);
      }
    });
    cols.push(rects);
  }
  const baseX = ropeRight ? 0 : rope;
  return (
    <svg width={W * px} height={TEAM_H * px} viewBox={`0 0 ${W} ${TEAM_H}`} shapeRendering="crispEdges" style={{ overflow: "visible", marginRight: ropeRight ? -px : 0, marginLeft: ropeRight ? 0 : -px }}>
      {/* corde: due capi dalla stoffa che si uniscono e vanno al retro della slitta */}
      {ropeRight ? (
        <g stroke="#e9d3a8" strokeWidth="0.35" shapeRendering="geometricPrecision">
          <line x1={clothW + tail} y1={top + 0.5} x2={W} y2={13.5} /><line x1={clothW + tail} y1={top + h - 0.5} x2={W} y2={13.5} />
        </g>
      ) : (
        <g stroke="#e9d3a8" strokeWidth="0.35" shapeRendering="geometricPrecision">
          <line x1={rope} y1={top + 0.5} x2={0} y2={13.5} /><line x1={rope} y1={top + h - 0.5} x2={0} y2={13.5} />
        </g>
      )}
      {cols.map((rects, cx) => {
        // l'onda parte dal lato della corda e va verso la coda
        const vx = ropeRight ? clothW + tail - 1 - cx : cx;
        const x = ropeRight ? baseX + (clothW + tail - 1 - cx) : baseX + cx;
        return (
          <g key={cx} transform={`translate(${x} 0)`}>
            <g className="hwh-wave" style={{ animationDelay: `${-vx * 0.05}s` }}>{rects}</g>
          </g>
        );
      })}
    </svg>
  );
}

function SantaFlyby() {
  const ref = useRef(null);
  const [run, setRun] = useState(null); // parametri del passaggio in corso
  useEffect(() => {
    if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return;
    let lastDur = 0;
    const run0 = () => { const d = lastDur; lastDur = 0; return d; };
    let t = setTimeout(function next() {
      if (!document.hidden) {
        const scale = 0.4 + Math.random() * 2.2;              // lontano … vicino
        const ltr = Math.random() < 0.5;
        const y0 = 4 + Math.random() * 62, y1 = Math.max(3, Math.min(75, y0 + (Math.random() * 40 - 20)));
        lastDur = 14000 / Math.sqrt(scale);
        setRun({ id: Date.now(), scale, ltr, y0, y1, dur: lastDur });
      }
      t = setTimeout(next, run0() + 15000 + Math.random() * 20000);   // ogni 15–35 secondi dopo la fine del passaggio
    }, 3000 + Math.random() * 3000);
    return () => clearTimeout(t);
  }, []);

  useEffect(() => {
    if (!run || !ref.current) return;
    const el = ref.current;
    const vw = window.innerWidth, vh = window.innerHeight;
    const width = el.offsetWidth;
    const from = run.ltr ? -width - 20 : vw + 20, to = run.ltr ? vw + 20 : -width - 20;
    const midY = ((run.y0 + run.y1) / 2 - 5) / 100 * vh;
    const anim = el.animate([
      { transform: `translate(${from}px, ${(run.y0 / 100) * vh}px)` },
      { transform: `translate(${(from + to) / 2}px, ${midY}px)` },
      { transform: `translate(${to}px, ${(run.y1 / 100) * vh}px)` },
    ], { duration: run.dur, easing: "linear" });
    const px = Math.max(2, Math.round(3 * run.scale));
    const spawn = (html, fx, fy, keyframes, dur) => {
      const r = el.getBoundingClientRect();
      if (r.right < 0 || r.left > vw) return;
      const d = document.createElement("div");
      d.style.cssText = `position:fixed;left:${r.left + r.width * fx}px;top:${r.top + r.height * fy}px;pointer-events:none;z-index:31;`;
      d.innerHTML = html;
      document.body.appendChild(d);
      d.animate(keyframes, { duration: dur, easing: "cubic-bezier(.3,.1,.7,1)" }).onfinish = () => d.remove();
    };
    // il sacco è sul retro della slitta, subito dopo lo striscione
    const bannerFrac = el.firstChild?.firstChild ? el.firstChild.firstChild.getBoundingClientRect().width / Math.max(1, el.getBoundingClientRect().width) : 0;
    const rear = run.ltr ? bannerFrac + 0.03 : 1 - bannerFrac - 0.03;
    // Pergamene che cadono dal sacco.
    const timers = [];
    const n = 3 + Math.floor(Math.random() * 3);
    for (let i = 0; i < n; i++) {
      timers.push(setTimeout(() => spawn(randomScroll(px), rear, 0.55, [
        { transform: "translate(0,0) rotate(0deg)", opacity: 1 },
        { transform: `translate(${(Math.random() * 90 - 45) * run.scale}px, ${(35 + Math.random() * 40) * vh / 100}px) rotate(${Math.random() * 540 - 270}deg)`, opacity: 0 },
      ], 2600 + Math.random() * 1600), run.dur * (0.15 + 0.7 * (i + Math.random() * 0.8) / n)));
    }
    // Scia di scintille dorate dietro la slitta.
    const sparkle = setInterval(() => {
      const sz = Math.max(2, Math.round(px * (0.6 + Math.random() * 0.8)));
      const col = Math.random() < 0.5 ? "#ffe27a" : "#ffffff";
      spawn(`<div style="width:${sz}px;height:${sz}px;background:${col};box-shadow:0 0 ${sz * 2}px ${col}"></div>`, run.ltr ? 0.01 : 0.99, 0.75 + Math.random() * 0.2, [
        { transform: "translate(0,0) scale(1)", opacity: 0.95 },
        { transform: `translate(${(run.ltr ? -1 : 1) * (10 + Math.random() * 25)}px, ${8 + Math.random() * 20}px) scale(.2)`, opacity: 0 },
      ], 900 + Math.random() * 500);
    }, 110);
    anim.onfinish = () => setRun(null);
    return () => { anim.cancel(); timers.forEach(clearTimeout); clearInterval(sparkle); };
  }, [run]);

  if (!run) return null;
  const px = Math.max(2, Math.round(3 * run.scale));
  return (
    <div ref={ref} aria-hidden="true" style={{ position: "fixed", left: 0, top: 0, zIndex: 31, pointerEvents: "none", opacity: 0.6 + Math.min(0.4, run.scale * 0.25), filter: run.scale < 0.9 ? "brightness(.8) saturate(.85)" : "drop-shadow(0 0 6px rgba(255,226,122,.25))" }}>
      <div style={{ display: "flex", alignItems: "flex-start", flexDirection: run.ltr ? "row" : "row-reverse" }}>
        <Banner px={px} ropeRight={run.ltr} />
        <div style={{ transform: run.ltr ? "none" : "scaleX(-1)" }}><Team px={px} /></div>
      </div>
    </div>
  );
}

// ---------------- Scena in fondo alla pagina: albero + amichetti ----------------
// Personaggi originali nostri in stile fantasy (valchiria, cavaliere viola, fatina, draghetto) col
// cappello di Natale, accanto all'albero con le palline che lampeggiano.
// Maga del ghiaccio
const MAGE = [
  ".......w......",
  "......rr......",
  ".....rrrr.....",
  "....rrrrrr....",
  "...wwwwwwww...",
  "..CCCCCCCCCC..",
  "..CEppppppEC..",
  "..CpkppppkpC..",
  "..CpjppppjpCX.",
  "..CEpppppEECXX",
  "..CEPPPPPPECX.",
  "...PPPwwPPP.F.",
  "..pPPPPPPPPpF.",
  "...PPPPPPPP.F.",
  "...QPPPPPPQ.F.",
  "...QQQQQQQQ.F.",
  "....kk..kk..F.",
];
// Cavaliere in armatura viola: elmo con visiera a T, scudo con croce, spada alzata
const KNIGHT = [
  "........w.......",
  ".......rr.......",
  "......rrrr....w.",
  ".....wwwwww...F.",
  ".....AAAAAA...F.",
  "....AAAAAAAA..F.",
  "....AkkkkkkA..F.",
  "....AAAkkAAA..F.",
  "....ZAAkkAAZ..F.",
  "..EEEE.ZZZZ..yyy",
  ".EuuyuEAAAAAApy.",
  ".EuyyyEAAAAAA.y.",
  ".EuuyuEAAAAAA...",
  ".EuuyuEOOgOOO...",
  "..EuuE.AAAAAA...",
  "...EE..AA..AA...",
  "......AA....AA..",
  ".....ZZZ....ZZZ.",
];
// Valchiria alata con lancia
const VALKYRIE = [
  "........w.......",
  ".......rr.......",
  "......rrrr....F.",
  ".....wwwwww..FFF",
  ".....vvvvvv...F.",
  "W...vppppppv..y.",
  "WW..vpkppkpv..y.",
  "WWW.vpjppjpv..y.",
  "WWWW.vppppv...y.",
  ".WWWW.FFFF...py.",
  "..WWWFFgFFFFFFy.",
  "...WWFFFFFF...y.",
  "....WFOOOOF...y.",
  ".....wFFFFw...y.",
  ".....wwwwww...y.",
  "......FF.FF...y.",
  "......FF.FF...y.",
  ".....III.III..y.",
];
// Fatina che svolazza
const FAIRY = [
  "......w......",
  ".....rr......",
  "....rrrr.....",
  "...wwwwww....",
  "JJ.nnnnnn.JJ.",
  "JJJnpkpkpnJJJ",
  "JJJnpjpjpnJJJ",
  ".JJ.ppppp.JJ.",
  ".JJJ.eee.JJJ.",
  "..J.eeeee.J..",
  "....eeeee....",
  ".....p.p.....",
];
// Draghetto con sciarpa
const DRAGON = [
  ".........w....",
  "........rr....",
  ".......rrrr...",
  "......wwwwww..",
  "......UUUUU...",
  ".....UUkUUUUU.",
  ".....UUUUUUUUf",
  "..KK.UUjUUUnU.",
  ".KVVK.rrrrrr..",
  ".KVVKUUUrUUU..",
  "..KUUUcccUUU..",
  "...UUUcccUUUUV",
  "....UUcccUU.VV",
  "....VV...VV...",
];
const GIFT1 = ["...yy...", "..y..y..", "rrrryrrr", "rrrryrrr", "yyyyyyyy", "rrrryrrr", "rrrryrrr"];
const GIFT2 = ["..zz..", "eeezee", "eeezee", "zzzzzz", "eeezee", "eeezee"];
function Tree({ px }) {
  const W = 25, H = 34, cx = 12;
  const rects = [];
  const tiers = [[3, 9, 1, 7], [9, 17, 3, 10], [16, 26, 5, 12]]; // [y0, y1, halfTop, halfBottom]
  for (const [y0, y1, h0, h1] of tiers) {
    for (let y = y0; y < y1; y++) {
      const half = Math.round(h0 + (h1 - h0) * (y - y0) / (y1 - y0 - 1));
      for (let x = cx - half; x <= cx + half; x++) {
        const edge = x === cx - half || x === cx + half || y === y1 - 1;
        rects.push(<rect key={`t${x}-${y}`} x={x} y={y} width="1.03" height="1.03" fill={edge ? PAL.H : ((x + y) % 7 === 0 ? PAL.L : PAL.G)} />);
      }
    }
  }
  for (let y = 26; y < 30; y++) for (let x = cx - 2; x <= cx + 2; x++) rects.push(<rect key={`k${x}-${y}`} x={x} y={y} width="1.03" height="1.03" fill={x === cx + 2 ? PAL.O : PAL.o} />);
  // ghirlanda dorata
  const garland = [[8, 7], [9, 8], [10, 8], [11, 9], [12, 9], [13, 10], [14, 10], [15, 11], [6, 15], [7, 15], [8, 14], [9, 14], [10, 14], [11, 13], [12, 13], [13, 13], [14, 14], [15, 14], [16, 15], [17, 15], [5, 23], [6, 22], [7, 22], [8, 21], [9, 21], [10, 21], [11, 20], [12, 20], [13, 20], [14, 21], [15, 21], [16, 21], [17, 22], [18, 22], [19, 23]];
  garland.forEach(([x, y]) => rects.push(<rect key={`g${x}-${y}`} x={x} y={y} width="1.03" height="1.03" fill={PAL.g} />));
  const balls = [[10, 6, "R"], [14, 7, "u"], [9, 11, "z"], [15, 12, "R"], [12, 15, "e"], [7, 18, "u"], [17, 18, "z"], [10, 23, "R"], [14, 24, "u"], [6, 24, "z"], [19, 24, "e"], [12, 11, "w"]];
  return (
    <svg width={W * px} height={H * px} viewBox={`0 0 ${W} ${H}`} shapeRendering="crispEdges" style={{ overflow: "visible" }}>
      {rects}
      {balls.map(([x, y, c], i) => <rect key={`b${i}`} className="hwh-twinkle" style={{ animationDelay: `${(i * 0.37) % 2}s` }} x={x} y={y} width="1.03" height="1.03" fill={PAL[c]} />)}
      {/* stella */}
      <g className="hwh-star">
        {[[12, 0], [11, 1], [12, 1], [13, 1], [10, 2], [11, 2], [12, 2], [13, 2], [14, 2], [11, 3], [13, 3]].map(([x, y]) => <rect key={`s${x}-${y}`} x={x} y={y} width="1.03" height="1.03" fill={PAL.Y} />)}
      </g>
      <g>{rectsOf(GIFT1, 1, 27)}</g>
      <g>{rectsOf(GIFT2, 18, 28)}</g>
    </svg>
  );
}
export function ChristmasScene() {
  const [on, setOn] = useState(false);
  useEffect(() => { setOn(isXmas()); }, []);
  if (!on) return null;
  // Sta sul cumulo di neve fisso in fondo allo schermo, nell'angolo a destra.
  const px = typeof window !== "undefined" && window.innerWidth < 640 ? 2 : 3;
  return (
    <div aria-hidden="true" style={{ position: "fixed", right: 8, bottom: 12, zIndex: 28, pointerEvents: "none", display: "flex", alignItems: "flex-end", gap: px * 3 }}>
      <Pixels map={VALKYRIE} px={px} className="hwh-hop" style={{ animationDelay: "0s" }} />
      <Pixels map={KNIGHT} px={px} className="hwh-hop" style={{ animationDelay: ".45s" }} />
      <Tree px={px + 1} />
      <Pixels map={FAIRY} px={px} className="hwh-float" style={{ marginBottom: px * 8 }} />
      <Pixels map={DRAGON} px={px} className="hwh-squish" />
    </div>
  );
}
