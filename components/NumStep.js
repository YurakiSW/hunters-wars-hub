"use client";
// Numero con − e + (Roberto/Flora, 31/12/2026): si cambia il valore coi tasti
// senza aprire ogni volta la tastiera (anche su PC, Flora 31/12). Tenendo premuto
// scorre da solo e accelera. La tastiera si apre solo toccando il numero.
// `compact`: tasti e campo più stretti, per i telefoni piccoli.
// Stesse props di <input type="number">: onChange riceve { target: { value } }.
import { useEffect, useRef, useState } from "react";

export function useTouch() {
  const [touch, setTouch] = useState(false);
  useEffect(() => {
    try {
      const mq = window.matchMedia("(pointer: coarse)");
      const upd = () => setTouch(mq.matches);
      upd();
      mq.addEventListener?.("change", upd);
      return () => mq.removeEventListener?.("change", upd);
    } catch { /* niente */ }
  }, []);
  return touch;
}

export function useNarrow(max = 640) {
  const [narrow, setNarrow] = useState(false);
  useEffect(() => {
    try {
      const mq = window.matchMedia(`(max-width: ${max}px)`);
      const upd = () => setNarrow(mq.matches);
      upd();
      mq.addEventListener?.("change", upd);
      return () => mq.removeEventListener?.("change", upd);
    } catch { /* niente */ }
  }, [max]);
  return narrow;
}

export default function NumStep({ value, onChange, min, max, step = 1, placeholder, style, force, compact, ...rest }) {
  const timer = useRef(null);
  const cur = useRef(value);
  cur.current = value;
  useEffect(() => () => clearTimeout(timer.current), []);
  const input = <input type="number" inputMode="decimal" value={value} min={min} max={max} step={step} placeholder={placeholder} onChange={onChange} style={style} {...rest} />;
  if (force === false) return input;
  const bump = (dir) => {
    const raw = cur.current;
    const startFrom = raw === "" || raw == null ? Number(placeholder) || 0 : Number(raw) || 0;
    let n = Math.round((startFrom + dir * step) * 100) / 100;
    if (min != null && min !== "" && n < Number(min)) n = Number(min);
    if (max != null && max !== "" && n > Number(max)) n = Number(max);
    cur.current = String(n);
    onChange?.({ target: { value: String(n) } });
  };
  const start = (dir) => (e) => {
    e.preventDefault();
    bump(dir);
    let delay = 380, count = 0;
    const loop = () => { bump(dir); count++; delay = count > 15 ? 35 : count > 6 ? 70 : 140; timer.current = setTimeout(loop, delay); };
    timer.current = setTimeout(loop, delay);
  };
  const stop = () => clearTimeout(timer.current);
  const fixedW = style?.width != null && !String(style.width).includes("%");
  const btn = { flex: "0 0 auto", width: compact ? 22 : 24, minHeight: 26, padding: 0, border: "1px solid var(--border)", background: "var(--surface-hover)", color: "var(--text)", borderRadius: 6, fontSize: 15, fontWeight: 700, lineHeight: 1, touchAction: "manipulation", userSelect: "none", WebkitUserSelect: "none", cursor: "pointer" };
  return (
    <span style={{ display: "inline-flex", alignItems: "stretch", gap: compact ? 2 : 3, width: fixedW ? undefined : "100%", maxWidth: "100%", minWidth: 0 }}>
      <button type="button" aria-label="meno" style={btn} onPointerDown={start(-1)} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}>−</button>
      <input type="number" inputMode="decimal" value={value} min={min} max={max} step={step} placeholder={placeholder} onChange={onChange} {...rest}
        style={{ ...style, width: fixedW ? style.width : 0, minWidth: compact ? 30 : 34, flex: fixedW ? "0 0 auto" : "1 1 0", textAlign: "center", padding: "2px 1px" }} />
      <button type="button" aria-label="più" style={btn} onPointerDown={start(1)} onPointerUp={stop} onPointerLeave={stop} onPointerCancel={stop} onContextMenu={(e) => e.preventDefault()}>+</button>
    </span>
  );
}
