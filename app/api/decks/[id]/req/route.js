import { NextResponse } from "next/server";
import { getCurrentUser, canManageDecks } from "../../../../../lib/auth";
import { getDeck, updateDeck } from "../../../../../lib/decks";
import { computeAutoReq } from "../../../../../lib/deckReq";
import { STAT_KEYS, SET_NAMES, MAIN_OPTIONS, mergeReq } from "../../../../../lib/presetReq";
import { safeJson } from "../../../../../lib/apiUtils";

// Requisiti del deck (set + statistiche rosse/verdi/gialle). Li scrivono a
// mano admin e deck manager; "auto" li ricalcola dalle build vinte in Siege.
function clean(req) {
  if (!req || !Array.isArray(req.units)) return null;
  const num = (v) => (v === "" || v == null || !Number.isFinite(Number(v)) ? null : Number(v));
  const sets = (a) => (Array.isArray(a) ? a.filter((x) => SET_NAMES.includes(x)).slice(0, 3) : []);
  return {
    units: req.units.slice(0, 4).map((u) => {
      if (!u) return null;
      const stats = {};
      for (const k of STAT_KEYS) {
        const r = u.stats?.[k];
        if (!r) continue;
        const locked = r.locked ? { locked: true } : {};
        if (r.lvl === "red" && num(r.min) != null) stats[k] = { lvl: "red", min: num(r.min), ...(num(r.sug) != null && num(r.sug) > num(r.min) ? { sug: num(r.sug) } : {}), ...locked };
        if (r.lvl === "range" && num(r.opt) != null) {
          const opt = num(r.opt), acc = num(r.acc) ?? opt;
          stats[k] = { lvl: "range", opt: Math.max(opt, acc), acc: Math.min(opt, acc), ...locked };
        }
      }
      const main = {};
      for (const slot of [2, 4, 6]) main[slot] = MAIN_OPTIONS[slot].includes(u.main?.[slot]) ? u.main[slot] : null;
      const acc = sets(u.setsAcc);
      const offLocks = Array.isArray(u.offLocks) ? u.offLocks.filter((k) => STAT_KEYS.includes(k) && !stats[k]) : [];
      return {
        setsOpt: sets(u.setsOpt), setsAcc: acc.length ? acc : null, main, stats,
        ...(u.lockSets ? { lockSets: true } : {}), ...(u.lockMain ? { lockMain: true } : {}), ...(offLocks.length ? { offLocks } : {}),
        ...(u.accBasis ? { accBasis: u.accBasis } : {}), ...(u.wins ? { wins: u.wins } : {}),
        ...(u.best && typeof u.best === "object" ? { best: {
          stats: Object.fromEntries(STAT_KEYS.map((k) => [k, num(u.best.stats?.[k])]).filter(([, v]) => v != null)),
          sets: sets(u.best.sets), main: u.best.main && typeof u.best.main === "object" ? Object.fromEntries([2, 4, 6].map((sl) => [sl, MAIN_OPTIONS[sl].includes(u.best.main[sl]) ? u.best.main[sl] : null])) : null,
        } } : {}),
      };
    }),
  };
}

export async function PUT(request, { params }) {
  const user = await getCurrentUser();
  if (!user || !canManageDecks(user)) return NextResponse.json({ error: "Solo Admin e Deck Manager possono cambiare i requisiti." }, { status: 403 });
  const deck = await getDeck(params.id);
  if (!deck) return NextResponse.json({ error: "Deck non trovato." }, { status: 404 });
  const { data, error } = await safeJson(request);
  if (error) return NextResponse.json({ error }, { status: 400 });
  const req = clean(data.req);
  if (!req) return NextResponse.json({ error: "Requisiti non validi." }, { status: 400 });
  // le modifiche a mano restano bloccate; il resto continua a seguire la Siege
  const source = deck.req?.source === "auto" ? "auto" : "manual";
  const updated = await updateDeck(params.id, { req: { ...req, source, locks: true, builds: deck.req?.builds, updatedAt: Date.now(), updatedBy: user.nickname } });
  return NextResponse.json({ deck: updated });
}

export async function POST(request, { params }) {
  const user = await getCurrentUser();
  if (!user || !canManageDecks(user)) return NextResponse.json({ error: "Solo Admin e Deck Manager possono cambiare i requisiti." }, { status: 403 });
  const deck = await getDeck(params.id);
  if (!deck) return NextResponse.json({ error: "Deck non trovato." }, { status: 404 });
  const auto = await computeAutoReq(deck);
  if (!auto) return NextResponse.json({ error: "Nessuna build vinta in Siege per questa squadra: i requisiti vanno messi a mano." }, { status: 400 });
  const updated = await updateDeck(params.id, { req: mergeReq(deck.req, auto) });
  return NextResponse.json({ deck: updated });
}
