// Speed tuner (21/12/2026, Flora): calcoli puri, usati dalla pagina
// /speed-tuner e dai test. Niente rete, niente React.
//
// FORMULE
// - Speed in battaglia (verificata sul team Mihyang/Adriana/Rigna di Flora,
//   identica al gioco, vedi lib/runeSets.js withPctSum):
//     base + ceil(base × (Swift 25% + lead% + torre%) / 100) + speed piatta
//   Il "+speed" che si legge in gioco sulla scheda del mostro contiene già il
//   25% di Swift arrotondato A PARTE: per questo SWCalc con Swift dà spesso
//   1 di speed in più del vero. Qui si toglie e si rifà il conto unico.
// - Speed buff = 30% × (1 + "SPD UP Effect" artefatti), arrotondato per
//   difetto, sulla speed totale (stessi numeri di SWCalc).
// - Chilling: +20 per ogni buff in testa (community, confermato da Flora);
//   quando riceve lo speed buff ha un buff in più. I +20 vanno prima del
//   moltiplicatore dello speed buff.
// - Timeline: ogni tick ATB += speed × 0,07 (tick 7%). Agisce UN solo
//   mostro per tick: quello con più ATB tra chi è ≥ 100 (a parità prima la
//   squadra verde, poi l'ordine). Dopo il turno la sua barra va a 0.
//   Speed buff e avanzamento barra scattano al PRIMO turno di chi li dà:
//   lo speed buff vale dai tick successivi (non scade: limite noto),
//   l'avanzamento barra si aggiunge subito agli alleati.
// - Ciri/Rigna: 1% di DEF ignorata per ogni punto di speed di vantaggio,
//   massimo 100% (stima: la formula ufficiale non esiste, scelta di Flora).

export const SWIFT_PCT = 25;
export const SPEED_BUFF_PCT = 30;
export const CHILLING_PER_BUFF = 20;
export const DEF_IGNORE_PER_POINT = 1;
export const DEFAULT_TOWER = 15;
export const TICK_SIZE = 7;

const n0 = (v) => { const x = Number(v); return Number.isFinite(x) && x > 0 ? x : 0; };

export function combatSpeed({ base, plus, swift, lead, tower }) {
  const b = n0(base);
  const swiftPart = swift ? Math.ceil((b * SWIFT_PCT) / 100) : 0;
  const flat = Math.max(0, n0(plus) - swiftPart);
  const pct = (swift ? SWIFT_PCT : 0) + n0(lead) + n0(tower);
  return b + Math.ceil((b * pct) / 100) + flat;
}

export function speedBuffPct(eff) {
  return Math.floor((SPEED_BUFF_PCT * (100 + n0(eff))) / 100);
}

// Buff in testa di Chilling impostati a mano (0–10, di partenza 2: Will + Shield).
export const chillBuffsOf = (u) => Math.max(0, Math.min(10, Number.isFinite(Number(u?.chillBuffs)) && u?.chillBuffs !== "" && u?.chillBuffs != null ? Number(u.chillBuffs) : 2));

// Contenuto: Siege (3 mostri), Arena (4), Dungeon (5). Decide quali leader
// skill valgono e la torre di partenza (in dungeon non c'è torre).
export function modeFor(size, chosen) {
  if (chosen === "siege" || chosen === "arena" || chosen === "dungeon") return chosen;
  return size >= 5 ? "dungeon" : size === 4 ? "arena" : "siege";
}
export const DEFAULT_TOWER_BY_MODE = { siege: 15, arena: 15, dungeon: 0 };

export const isChilling = (name) => /^(?:water\s+)?chilling\b/i.test(String(name || ""));

// Speed reale in un momento: totale (+ buff di Chilling) × speed buff se attivo.
export function liveSpeed(unit, buffed) {
  let s = unit.total;
  if (unit.chilling) s += CHILLING_PER_BUFF * (chillBuffsOf(unit) + (buffed ? 1 : 0));
  return buffed ? s * (1 + speedBuffPct(unit.eff) / 100) : s;
}

// Leader skill di speed valide per la squadra: Siege -> Guild, Arena -> Arena,
// Dungeon -> Dungeon; General sempre; quelle "Element" valgono ovunque ma solo
// per quell'elemento.
export function autoLead(team, mode = modeFor(team.length)) {
  const area = { siege: "Guild", arena: "Arena", dungeon: "Dungeon" }[mode];
  const okArea = (a) => a === "General" || a === "Element" || a === area;
  let best = null;
  for (const u of team) {
    const ls = u.leaderSkill;
    if (!ls || ls.attribute !== "Attack Speed" || typeof ls.amount !== "number" || !okArea(ls.area)) continue;
    if (!best || ls.amount > best.amount) best = { amount: ls.amount, element: ls.element || null, from: u.name };
  }
  return best;
}
export function leadFor(unit, lead) {
  if (!lead) return 0;
  if (lead.element && unit.element && lead.element !== unit.element) return 0;
  return lead.amount;
}

// Simulazione dei tick. units: [{ key, team: "green"|"red", order, total,
// eff, chilling, chillBuffs, receivesBuff }]; teams: { green: { buffGiver,
// atbGiver, atbPct }, red: {...} } (giver = key del mostro).
// `init.buffOn`: speed buff già attivo all'inizio (dungeon: dato in un'ondata
// precedente, i buff restano). Le barre partono sempre da 0 (ogni ondata è una
// battaglia a sé). Alla fine rows.buffOn dice chi ha il buff attivo.
export function simulate(units, teams, ticks = 40, init = {}) {
  const st = units.map((u) => ({ u, atb: 0, turns: 0 }));
  const buffOn = { green: !!init.buffOn?.green, red: !!init.buffOn?.red };
  const used = { green: { buff: false, atb: false }, red: { buff: false, atb: false } };
  const rows = new Map(units.map((u) => [u.key, []]));
  let turnNo = 0;
  for (let t = 1; t <= ticks; t++) {
    for (const s of st) {
      const buffed = buffOn[s.u.team] && s.u.receivesBuff !== false;
      s.atb += (liveSpeed(s.u, buffed) * TICK_SIZE) / 100;
    }
    const ready = st.filter((s) => s.atb >= 100);
    let actor = null;
    if (ready.length) {
      ready.sort((a, b) => b.atb - a.atb || (a.u.team === b.u.team ? a.u.order - b.u.order : a.u.team === "green" ? -1 : 1));
      actor = ready[0];
    }
    for (const s of st) {
      rows.get(s.u.key).push({
        atb: Math.round(s.atb * 10) / 10,
        acted: s === actor ? ++turnNo : 0,
        buffed: buffOn[s.u.team] && s.u.receivesBuff !== false,
      });
    }
    if (actor) {
      actor.atb = 0; actor.turns++;
      const tm = teams?.[actor.u.team] || {};
      const us = used[actor.u.team];
      if (tm.buffGiver === actor.u.key && !us.buff) { buffOn[actor.u.team] = true; us.buff = true; }
      if (tm.atbGiver === actor.u.key && !us.atb) {
        us.atb = true;
        for (const s of st) if (s !== actor && s.u.team === actor.u.team) s.atb += n0(tm.atbPct);
      }
    }
  }
  rows.buffOn = { ...buffOn };
  return rows;
}

export function defIgnore(mySpeed, targetSpeed) {
  const diff = n0(mySpeed) - n0(targetSpeed);
  return {
    pct: Math.max(0, Math.min(100, diff * DEF_IGNORE_PER_POINT)),
    needed: Math.ceil(n0(targetSpeed) + 100 / DEF_IGNORE_PER_POINT),
  };
}
