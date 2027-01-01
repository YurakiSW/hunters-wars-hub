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

const SWIFT_PCT = 25;
const SPEED_BUFF_PCT = 30;
export const CHILLING_PER_BUFF = 19.5; // Roberto/Flora 26/12/2026: in gioco 19,5 per buff, non 20
// DEF ignorata da Ciri/Rigna (test in gioco di Roberto, 22/12/2026, Water
// Ciri: +80/90/100/110/120/126/130 di speed sul bersaglio -> a +126 ignora
// il 100% della DEF e oltre non sale più; uguale per Light e Wind Ciri).
// Quindi: DEF ignorata = differenza di speed / 126 (cap 100%).
const DEF_IGNORE_FULL_AT = 126;
const TICK_SIZE = 7;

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
function modeFor(size, chosen) {
  if (chosen === "siege" || chosen === "arena" || chosen === "dungeon") return chosen;
  return size >= 5 ? "dungeon" : size === 4 ? "arena" : "siege";
}
// Torri della gilda maxate per tutti (Flora): +15% ovunque, dungeon compresi.
export const DEFAULT_TOWER_BY_MODE = { siege: 15, arena: 15, dungeon: 15 };

// Speed per ogni buff in testa agli altri (Andrei, 31/12/2026):
//  Elsharion / Ifrit Luce: +5 a buff sugli alleati, lui compreso, fino a +100;
//  Miles / Water Sky Surfer: +5% della speed BASE a buff su alleati E nemici, fino a +100%.
// I buff di partenza (Will, Shield...) si contano a mano (0–20, di partenza 0);
// lo speed buff dato in battaglia si aggiunge da solo.
export function buffSpdOf(name) {
  const n = String(name || "");
  if (/^elsharion\b|^light ifrit\b/i.test(n)) return { flat: 5, foes: false, steal: true };
  if (/^miles\b|^water sky surfer\b/i.test(n)) return { pct: 5, foes: true };
  return null;
}
export const MAX_ALLY_BUFFS = 20;
export const allyBuffsOf = (u) => Math.max(0, Math.min(MAX_ALLY_BUFFS, Math.floor(Number(u?.allyBuffs)) || 0));

export const isChilling = (name) => /^(?:water\s+)?chilling\b|^water\s+jack-o'-lantern\b/i.test(String(name || ""));

// Speed reale in un momento: totale (+ buff di Chilling) × speed buff se attivo.
// `extra`: speed accumulata in battaglia (Light Ciri, Light Taebaek...), già in punti.
// slowed: "Decrease ATK SPD" (−30%), si somma allo speed buff se ci sono tutti e due.
const SLOW_PCT = 30;
// othersBuffed: quanti mostri tra quelli che contano hanno lo speed buff in quel momento (Elsharion, Miles).
export function liveSpeed(unit, buffed, extra = 0, slowed = false, othersBuffed = 0) {
  let s = unit.total + (extra || 0);
  if (unit.chilling) s += CHILLING_PER_BUFF * (chillBuffsOf(unit) + (buffed ? 1 : 0));
  if (unit.buffSpd) s += (unit.buffSpd.flat ?? (unit.base || 0) * unit.buffSpd.pct / 100) * Math.max(0, Math.min(MAX_ALLY_BUFFS, allyBuffsOf(unit) + othersBuffed));
  if (!buffed && !slowed) return s;
  return s * (1 + (buffed ? speedBuffPct(unit.eff) : 0) / 100 - (slowed ? SLOW_PCT : 0) / 100);
}

// Leader skill di speed valide per la squadra: Siege -> Guild, Arena -> Arena,
// Dungeon -> Dungeon; General sempre; quelle "Element" valgono ovunque ma solo
// per quell'elemento.
// Come in gioco (Flora, 21/12/2026): il leader è SEMPRE il primo mostro della
// squadra. Vale la sua leader skill se è di speed e vale per il contenuto;
// se il primo mostro ha un lead di altro tipo, niente bonus di speed.
export function autoLead(team, mode = modeFor(team.length)) {
  const want = { siege: "guild", arena: "arena", dungeon: "dungeon" }[mode];
  const okArea = (a) => {
    const x = String(a || "").toLowerCase();
    return x.startsWith("general") || x.startsWith("element") || x.startsWith(want);
  };
  const u = team[0];
  const ls = u?.leaderSkill;
  if (!ls || !/attack\s*speed|^spd$/i.test(String(ls.attribute || "")) || typeof ls.amount !== "number" || !okArea(ls.area)) return null;
  return { amount: ls.amount, element: ls.element || null, from: u.name };
}
export function leadFor(unit, lead) {
  if (!lead) return 0;
  if (lead.element && unit.element && lead.element !== unit.element) return 0;
  return lead.amount;
}

// Simulazione dei tick. units: [{ key, team: "green"|"red", order, total,
// eff, chilling, chillBuffs, receivesBuff, support }], dove `support` (se il
// mostro ne ha) = { buff, buffCd, atbAll, atbAllCd, atbOne, atbOneCd }:
//   buff    = dà lo speed buff alla squadra
//   atbAll  = % di barra a TUTTI gli alleati
//   atbOne  = % di barra a UN alleato (100 = la riempie, es. Konamiya)
//   *Cd     = ricarica in turni (null = una volta per battaglia)
// Come in autoplay (Flora, 21/12/2026): chi ha queste skill le usa A OGNI
// turno in cui sono pronte, senza che nessuno scelga niente. Una skill per
// turno: se due effetti hanno la stessa ricarica si assume che siano la
// stessa skill e scattano insieme.
// Barra a un alleato: va all'alleato con la barra più BASSA in quel momento
// (Flora, 21/12/2026: Konamiya -> Teshar che ha appena agito).
// `support.oneTarget` (key) lo forza a mano.
// Dungeon: a ogni ondata buff cancellati e barre da 0, ma le ricariche
// continuano: `init.cd` le porta dall'ondata prima, rows.cd le restituisce.
export function simulate(units, _teams, ticks = 40, init = {}) {
  // selfBuff: speed buff dato a sé stesso; selfCd: ricarica di quella skill;
  // stack: speed accumulata (punti), vedi lib/skillFlags.js
  // Lo speed buff DURA un tot di turni (Flora, 21/12/2026): buffLeft = turni
  // rimasti del buff dato dalla squadra, selfLeft = quello dato a sé stesso.
  // Scende di 1 alla fine di ogni turno di chi lo ha; chi lo lancia nel suo
  // turno non lo consuma in quel turno (come in gioco).
  // stun = turni da saltare; hcd = ricarica degli effetti sui nemici (opzione "Effetti").
  const st = units.map((u) => ({ u, atb: 0, turns: 0, immLeft: 0, buffLeft: 0, selfLeft: 0, stack: 0, stun: 0, slowLeft: 0, hcd: {}, got: [], lost: 0 }));
  // Buff rubati (ADVANCED): `got` = turni rimasti di ognuno di quelli ricevuti, `lost` = quelli tolti.
  const headDelta = (s) => s.got.length - s.lost;
  const tickGot = (s) => { s.got = s.got.map((n) => n - 1).filter((n) => n > 0); };
  // ADVANCED (Flora, 29/12/2026): speed extra da un evento di battaglia, scelta
  // a mano: vale dal suo turno N in poi (1 = da subito). % sulla speed base.
  const extraOf = (s) => {
    const a = s.u.advSpd;
    let x = s.stack || 0;
    // Buff rubati da Elsharion: contano anche in testa a Chilling.
    if (s.u.chilling) x += CHILLING_PER_BUFF * Math.max(-chillBuffsOf(s.u), headDelta(s));
    if (a && s.turns >= Math.max(1, a.from || 1) - 1) x += (a.flat || 0) + (s.u.base || 0) * (a.pct || 0) / 100;
    return x;
  };
  const isBuffed = (s) => (s.buffLeft > 0 && s.u.receivesBuff !== false) || s.selfLeft > 0;
  const addStack = (s) => {
    const k = s.u.stack;
    if (!k) return;
    const step = k.flat != null ? k.flat : (s.u.base || 0) * (k.pct || 0) / 100;
    const cap = k.flat != null ? k.cap : (s.u.base || 0) * (k.cap || 0) / 100;
    s.stack = Math.min(cap, s.stack + step);
  };
  const cd = {}; // key -> { buff, all, one } turni di ricarica rimasti
  const fixedTarget = { ...(init.targets || {}) }; // key supporto -> key bersaglio fisso
  for (const u of units) cd[u.key] = { buff: 0, all: 0, one: 0, fp: 0, self: 0, self2: 0, imm: 0, imm2: 0, alt: 0, sb: 0, ...(init.cd?.[u.key] || {}) };
  const rows = new Map(units.map((u) => [u.key, []]));
  const uses = [];
  let turnNo = 0;
  // Leo / Dragon Knight Vento (Flora, 29/12/2026): "la speed di TUTTI, alleati e
  // nemici, è limitata alla tua speed". Con più Leo vale il più lento. A speed
  // uguale e barra uguale muove prima chi attacca (green).
  const cappers = st.filter((x) => x.u.spdCap);
  const othersBuffed = (x) => (x.u.buffSpd ? st.filter((y) => x.u.buffSpd.foes || y.u.team === x.u.team).reduce((n, y) => n + (isBuffed(y) ? 1 : 0) + headDelta(y), 0) : 0);
  const rawSpd = (x) => liveSpeed(x.u, isBuffed(x), extraOf(x), x.slowLeft > 0, othersBuffed(x));
  const spdOf = (x) => {
    const v = rawSpd(x);
    if (!cappers.length) return v;
    return Math.min(v, ...cappers.map(rawSpd));
  };
  for (let t = 1; t <= ticks; t++) {
    // Turno extra ("gains a turn instantly"): tocca subito a lui, la barra degli altri non
    // sale (31/12/2026). Diverso da "riempie la barra": lì conta chi ha più barra.
    const extra = st.find((s) => s.extraTurn);
    if (!extra) for (const s of st) s.atb += (spdOf(s) * TICK_SIZE) / 100;
    // Chi è stato portato a barra piena da una skill alleata SU DI LUI SOLO
    // agisce SUBITO dopo, prima degli altri pronti (in gioco: Konamiya ->
    // Teshar muove di nuovo, anche se Lebannen ha più barra). Con la barra
    // "a tutti" no: gioca chi ha più barra (Roberto, 26/12/2026: Megan a 250
    // dopo il +30% di Belladeon viene tagliata dal Belladeon nemico).
    const pushed = st.filter((s) => s.pushed && s.atb >= 100);
    const ready = extra ? [extra] : pushed.length ? pushed : st.filter((s) => s.atb >= 100);
    let actor = null;
    if (ready.length) {
      // Barra uguale: prima la squadra green, poi chi è più veloce in quel
      // momento (in gioco dopo Fast Pace tutti a 100: muove Ian buffato, poi
      // il drago, poi Homunculus; Nicola 29/12/2026), poi l'ordine in squadra.
      const sp = spdOf;
      ready.sort((a, b) => b.atb - a.atb || (a.u.team !== b.u.team ? (a.u.team === "green" ? -1 : 1) : sp(b) - sp(a) || a.u.order - b.u.order));
      actor = ready[0];
    }
    for (const s of st) {
      rows.get(s.u.key).push({
        atb: Math.round(s.atb * 10) / 10,
        acted: s === actor ? ++turnNo : 0,
        buffed: isBuffed(s),
        // Questo turno arriva anche grazie a barra data da un alleato.
        boosted: s === actor && !!s.gotBar,
        ...(s === extra ? { extra: true } : {}),
        ...(s === actor && s.u.buffSpd ? { othersBuffed: othersBuffed(s) } : {}),
      });
    }
    if (!actor) continue;
    actor.atb = 0; actor.turns++; actor.pushed = false; actor.gotBar = false; actor.extraTurn = false;
    // Stordito: il turno passa senza fare niente (in gioco la barra si
    // consuma e lo stun scende di 1). I buff che ha scendono comunque.
    if (actor.stun > 0) {
      actor.stun--;
      rows.get(actor.u.key)[t - 1].stunned = true;
      if (actor.buffLeft > 0) actor.buffLeft--;
      if (actor.immLeft > 0) actor.immLeft--;
      if (actor.selfLeft > 0) actor.selfLeft--;
      tickGot(actor);
      continue;
    }
    // DEF ignorata da Ciri/Rigna (Roberto, 26/12/2026): si calcola AL SUO
    // TURNO, con la speed sua e del bersaglio in quel momento. Se Rigna
    // attacca prima che l'Adriana nemica si metta lo speed buff, il buff non
    // conta ancora.
    if (actor.u.defIgnoreSpd && (actor.u.defTarget || (actor.u.defTargetSpeed !== "" && actor.u.defTargetSpeed != null))) {
      const me = spdOf(actor);
      const manual = actor.u.defTargetSpeed !== "" && actor.u.defTargetSpeed != null ? Number(actor.u.defTargetSpeed) : null;
      const foe = manual == null ? st.find((x) => x.u.key === actor.u.defTarget && x.u.team !== actor.u.team) : null;
      const foeSpeed = manual != null ? manual : foe ? spdOf(foe) : null;
      if (foeSpeed != null && Number.isFinite(foeSpeed)) {
        rows.get(actor.u.key)[t - 1].defIgn = { ...defIgnore(me, foeSpeed, actor.u.defFullAt), me, foe: foeSpeed, foeBuffed: !!foe && isBuffed(foe), foeName: foe?.u.name || null };
      }
    }
    // ADVANCED: barra tolta a un nemico in un suo turno preciso (pushback a evento).
    for (const b of actor.u.advPush || []) {
      if (!b || b.at !== actor.turns || !b.pct) continue;
      const foes = st.filter((x) => x.u.team !== actor.u.team);
      const tg = b.all ? foes : [foes.find((x) => x.u.key === b.target) || foes[0]].filter(Boolean);
      for (const x of tg) {
        const before = x.atb; x.atb = Math.max(0, x.atb - b.pct);
        const c = rows.get(x.u.key)[t - 1]; c.barOut = (c.barOut || 0) + Math.round(before - x.atb);
        // "Absorbs the Attack Bar": la barra tolta va a chi la ruba.
        if (b.absorb && before > x.atb) { const me = rows.get(actor.u.key)[t - 1]; actor.atb += before - x.atb; me.barIn = (me.barIn || 0) + Math.round(before - x.atb); }
      }
    }
    // ADVANCED: barra a sé in un suo turno preciso (uccisione, critico, turno extra...).
    for (const b of actor.u.advBar || []) {
      if (b && b.at === actor.turns && b.pct) { actor.atb = Math.max(0, actor.atb + b.pct); if (b.extra && b.pct >= 100) actor.extraTurn = true; rows.get(actor.u.key)[t - 1].barIn = (rows.get(actor.u.key)[t - 1].barIn || 0) + b.pct; }
    }
    // ADVANCED: barra agli alleati in un suo turno preciso (Mihyang: +15% per buff
    // tolto con Blade Fan; Flora 29/12/2026).
    for (const b of actor.u.advAlly || []) {
      if (!b || b.at !== actor.turns || !b.pct) continue;
      const mates = st.filter((x) => x !== actor && x.u.team === actor.u.team);
      const tg = b.one ? [mates.find((x) => x.u.key === b.target) || [...mates].sort((p, q) => p.u.order - q.u.order)[0]].filter(Boolean) : b.noSelf ? mates : [actor, ...mates];
      for (const x of tg) {
        x.atb = Math.max(0, x.atb + b.pct); x.gotBar = true;
        const c = rows.get(x.u.key)[t - 1]; c.barIn = (c.barIn || 0) + b.pct; c.barGot = true;
      }
    }
    // ADVANCED: speed buff a un alleato in un suo turno preciso (Kovarci, Harg...).
    for (const b of actor.u.advBuff || []) {
      if (!b || b.at !== actor.turns) continue;
      const mates = st.filter((x) => x !== actor && x.u.team === actor.u.team);
      const x = mates.find((y) => y.u.key === b.target) || [...mates].sort((p, q) => p.u.order - q.u.order)[0];
      if (x) { x.buffLeft = Math.max(x.buffLeft, b.turns || 2); if (x.u.receivesBuff !== false) rows.get(x.u.key)[t - 1].buffIn = true; }
    }
    // Speed che si accumula: al proprio turno, o a ogni turno di un nemico.
    if (actor.u.stack?.on === "own") addStack(actor);
    for (const s of st) if (s.u.stack?.on === "enemy" && s.u.team !== actor.u.team) addStack(s);
    // Speed buff a sé stesso (skill propria): pronto -> si attiva per i turni dopo.
    // Fine del turno: i buff che aveva già scendono di 1 (anche lo slow).
    if (actor.slowLeft > 0) actor.slowLeft--;
    if (actor.buffLeft > 0) actor.buffLeft--;
    if (actor.immLeft > 0) actor.immLeft--;
    if (actor.selfLeft > 0) actor.selfLeft--;
    tickGot(actor);
    // ADVANCED: Elsharion ruba un buff al bersaglio e lo dà a tutti gli alleati, lui
    // compreso, solo nei turni scelti a mano (Flora, 31/12/2026: non è certo che rubi).
    for (const b of actor.u.advSteal || []) {
      if (!b || b.at !== actor.turns) continue;
      const foes = st.filter((x) => x.u.team !== actor.u.team);
      const from = foes.find((x) => x.u.key === b.target) || foes[0] || null;
      const team = st.filter((x) => x.u.team === actor.u.team);
      if (b.speed) {
        const left = (from && Math.max(from.buffLeft, from.selfLeft)) || 2;
        if (from) { from.buffLeft = 0; from.selfLeft = 0; }
        for (const x of team) { x.buffLeft = Math.max(x.buffLeft, left); if (x.u.receivesBuff !== false) rows.get(x.u.key)[t - 1].buffIn = true; }
      } else {
        if (from) from.lost++;
        for (const x of team) { x.got.push(2); rows.get(x.u.key)[t - 1].stealIn = true; }
      }
      if (from) rows.get(from.u.key)[t - 1].stealOut = true;
    }
    // UNA skill per turno (31/12/2026): prima si sceglie quale, poi partono i SUOI
    // effetti. Le passive scattano sempre. Prima il supporto; se è in ricarica la
    // skill coi nemici che ha la ricarica più lunga; la prima skill (sempre pronta) per ultima.
    const sp = actor.u.support || {};
    const c = cd[actor.u.key];
    const kinds = [];
    if (sp.buff) kinds.push(["buff", sp.buffCd, sp.sk?.buff]);
    if (sp.atbAll != null) kinds.push(["all", sp.atbAllCd, sp.sk?.all, sp.atbAllPassive]);
    if (sp.atbOne != null) kinds.push(["one", sp.atbOneCd, sp.sk?.one]);
    if (sp.fastPace) kinds.push(["fp", sp.fastPaceCd ?? 4, "fp"]);
    if (sp.selfAtb) kinds.push(["self", sp.selfAtbCd ?? null, sp.sk ? sp.selfAtbSk : null, sp.selfAtbPassive]);
    if (sp.selfMore) kinds.push(["self2", sp.selfMore.cd ?? null, sp.selfMore.sk, sp.selfMore.passive]);
    if (sp.imm) kinds.push(["imm", sp.imm.cd ?? 1, sp.sk?.imm, sp.imm.passive]);
    if (sp.immMore) kinds.push(["imm2", sp.immMore.cd ?? 1, sp.immMore.sk, sp.immMore.passive]);
    if (actor.u.selfBuff) kinds.push(["sb", actor.u.selfBuff.cd ?? 1, actor.u.selfBuff.sk, actor.u.selfBuff.passive ?? actor.u.selfBuff.cd == null]);
    // Barra a uno della S1, quando la skill grossa è in ricarica (Dova).
    if (sp.oneAlt && sp.atbOne != null) kinds.push(["alt", 1, sp.sk?.alt]);
    // Reset di Jamire: prima di usare la sua skill, come prima.
    actor.myTurns = (actor.myTurns || 0) + 1;
    const isPas = (k) => !!k[3];
    const pas = kinds.filter((k) => isPas(k) && c[k[0]] <= 0);
    const late = ([, kcd]) => (kcd === 1 ? 1 : 0);
    const readyKinds = kinds.filter((k) => !isPas(k) && c[k[0]] <= 0).sort((a, b) => late(a) - late(b));
    const hxAll = actor.u.hostile || [];
    // Effetti sui nemici legati a una skill precisa (gli altri, senza numero, partono sempre come prima).
    const hxTagged = hxAll.filter((h) => h.sk != null && !h.passive);
    const hxReady = hxTagged.filter((h) => !((actor.hcd[h.id] || 0) > 0)).sort((a, b) => (b.cd || 0) - (a.cd || 0));
    let used = null; // skill scelta in questo turno
    if (readyKinds.length && !(late(readyKinds[0]) && hxReady.length && (hxReady[0].cd || 1) > 1)) used = { sk: readyKinds[0][2], cd: readyKinds[0][1] };
    else if (hxReady.length) used = { sk: hxReady[0].sk, cd: hxReady[0].cd ?? 1 };
    // Senza numero di skill (dati vecchi): stessa ricarica = stessa skill, come prima.
    const same = (k) => (used.sk != null && k[2] != null ? k[2] === used.sk : k[1] === used.cd);
    const fire = [...(used ? readyKinds.filter(same) : []), ...pas];
    // Effetti sui nemici attivati a mano (opzione "Effetti", Flora 25/12/2026):
    // "e se entra" — pushback toglie barra, stun fa saltare il prossimo turno.
    // Ogni effetto ha la sua ricarica (quella della skill).
    for (const h of actor.u.hostile || []) {
      const left = actor.hcd[h.id] || 0;
      if (left > 0) { actor.hcd[h.id] = left - 1; continue; }
      if (h.sk != null && !h.passive && used && used.sk != null && h.sk !== used.sk) continue; // in questo turno ha usato un'altra skill
      actor.hcd[h.id] = h.cd != null && h.cd > 0 ? h.cd - 1 : 0;
      const foes = st.filter((x) => x.u.team !== actor.u.team);
      if (!foes.length) continue;
      const targets = h.aoe ? [...foes] : [foes.find((x) => x.u.key === h.target) || foes[0]];
      const cellOf = (x) => rows.get(x.u.key)[t - 1];
      if (h.kind === "selfstun" || h.selfStun) { actor.stun = Math.max(actor.stun, h.selfStun || h.turns || 1); cellOf(actor).selfStun = true; }
      if (h.kind === "selfstun") continue;
      (cellOf(actor).hostile ||= []).push(h.kind);
      // "Stuns all Monsters" (Einheri): anche i suoi alleati, non lui.
      if (h.alliesToo && h.kind === "stun") targets.push(...st.filter((x) => x !== actor && x.u.team === actor.u.team));
      for (const x of targets) {
        // Immunità: blocca tutto, a meno che la skill dica che la ignora (Flora, 29/12/2026).
        if ((x.immLeft > 0 || (h.kind === "stun" && x.u.immune?.stun) || (h.kind === "atb" && x.u.immune?.atb) || (h.kind === "slow" && x.u.immune?.slow)) && !h.ignImm) { cellOf(x).immBlock = true; continue; }
        if (h.kind === "atb") {
          const before = x.atb;
          // "−X% each" con più colpi: ogni colpo toglie la sua parte (Chun-Li S2).
          x.atb = Math.max(0, x.atb - n0(h.pct) * Math.max(1, h.hits || 1));
          cellOf(x).barOut = (cellOf(x).barOut || 0) + Math.round(before - x.atb);
          // Ruba barra: quella tolta va a chi la ruba.
          if (h.absorb && before - x.atb > 0) { actor.atb += before - x.atb; cellOf(actor).barIn = (cellOf(actor).barIn || 0) + Math.round(before - x.atb); }
        } else if (h.kind === "slow") {
          x.slowLeft = Math.max(x.slowLeft, h.turns || 2);
          cellOf(x).slowIn = true;
        } else if (h.kind === "stun") {
          x.stun = Math.max(x.stun, h.turns || 1);
          cellOf(x).stunIn = true;
        }
      }
      uses.push({ team: actor.u.team, kind: h.kind === "atb" ? (h.absorb ? "steal" : "push") : h.kind, tick: t, key: actor.u.key, pct: h.kind === "atb" ? h.pct : null, target: h.aoe ? null : targets[0]?.u.key || null });
    }
    // Illusion of Time (Jamire, drago Vento; Nicola 29/12/2026): al turno scelto
    // azzera le ricariche di tutti gli alleati (in gioco Homunculus rifà Fast Pace).
    if (sp.resetCdTurn && actor.myTurns === sp.resetCdTurn) {
      for (const s of st) if (s !== actor && s.u.team === actor.u.team) {
        if (cd[s.u.key]) for (const k of Object.keys(cd[s.u.key])) cd[s.u.key][k] = 0;
        if (s.hcd) for (const k of Object.keys(s.hcd)) s.hcd[k] = 0;
      }
      (rows.get(actor.u.key)[t - 1].used ||= []).push("reset");
    }
    for (const [k] of kinds) if (!fire.some(([f]) => f === k) && c[k] > 0) c[k]--;
    // Skill di supporto non pronta a questo turno: quanti turni mancano.
    if (!fire.some(([k]) => k !== "sb") && kinds.some(([k]) => k !== "sb")) {
      const left = kinds.filter(([k]) => k !== "sb").map(([k]) => c[k] + 1).filter((v) => v !== Infinity && v > 0);
      if (left.length) rows.get(actor.u.key)[t - 1].cdLeft = Math.min(...left);
    }
    for (const [k, kcd] of fire) {
      c[k] = kcd != null && kcd > 0 ? kcd - 1 : Infinity;
      if (k === "sb") { actor.selfLeft = actor.u.selfBuff.turns || 2; continue; }
      const mates = st.filter((s) => s !== actor && s.u.team === actor.u.team);
      let immTo = null;
      // Per mostrarlo nella timeline (Flora, 21/12/2026): sulla cella di chi
      // usa la skill cosa ha usato, su quella di chi riceve quanta barra.
      const cellOf = (x) => rows.get(x.u.key)[t - 1];
      const mark = (x, key, v) => { const c = cellOf(x); c[key] = (c[key] || 0) + v; };
      (cellOf(actor).used ||= []).push(k === "alt" ? "one" : k === "self2" ? "self" : k === "imm2" ? "imm" : k); if (k === "alt") cellOf(actor).alt = true;
      // Fast Pace (Homunculus Luce, Nicola 29/12/2026): barra al 100% a TUTTI,
      // alleati e nemici, e speed buff 2 turni all'alleato scelto.
      // Barra a sé dopo il turno (es. "+50% dopo l'attacco", "turno extra").
      if (k === "self" || k === "self2") {
        const own = k === "self" ? { pct: n0(sp.selfAtb), extra: sp.selfExtra } : sp.selfMore;
        actor.atb += n0(own.pct); mark(actor, "barIn", n0(own.pct));
        if (own.extra) actor.extraTurn = true;
      }
      if (k === "fp") {
        // anche chi la usa (in gioco Homunculus rigioca subito dopo: Nicola 29/12/2026)
        // "Imposta" la barra al 100%: chi era già oltre 100 nello stesso tick torna a 100
        // (in gioco dopo Fast Pace rigiocano Homunculus e Ian, poi i nemici).
        for (const s of st) { if (s.atb < 100) { mark(s, "barIn", Math.round(100 - s.atb)); s.gotBar = true; cellOf(s).barGot = true; } s.atb = 100; }
        actor.fpCount = (actor.fpCount || 0) + 1;
        const want = actor.fpCount > 1 && sp.fastPaceTarget2 ? sp.fastPaceTarget2 : sp.fastPaceTarget;
        const tgt = want === actor.u.key ? actor : (mates.find((s) => s.u.key === want) || mates[0]);
        if (tgt) { tgt.buffLeft = Math.max(tgt.buffLeft, 2); if (tgt.u.receivesBuff !== false) cellOf(tgt).buffIn = true; }
      }
      if (k === "imm" || k === "imm2") {
        const im = k === "imm" ? sp.imm : sp.immMore;
        // L'Immunità dura N turni di chi la riceve (come lo speed buff).
        const who = im.who === "self" ? [actor] : im.who === "one"
          ? [mates.find((s) => s.u.key === sp.immTarget) || [...mates].sort((a, b) => a.u.order - b.u.order)[0] || actor] : [actor, ...mates];
        if (im.who === "one") immTo = who[0].u.key;
        for (const x of who) { x.immLeft = Math.max(x.immLeft, im.turns || 1); cellOf(x).immIn = true; }
      }
      if (k === "buff") {
        const dur = sp.buffTurns || 2;
        if (sp.allZero) {
          for (const x of st) if (x !== actor) { if (x.atb > 0) mark(x, "barOut", Math.round(x.atb)); x.atb = 0; x.pushed = false; }
          if (sp.allZero.stun) { actor.stun = Math.max(actor.stun, sp.allZero.stun); cellOf(actor).selfStun = true; }
        }
        if (!sp.buffNoSelf) actor.buffLeft = Math.max(actor.buffLeft, dur);
        for (const s of mates) { s.buffLeft = Math.max(s.buffLeft, dur); if (s.u.receivesBuff !== false) cellOf(s).buffIn = true; }
      }
      // Altri buff dati dalla stessa skill (ATK, Immunity...): contano in testa a Chilling ed
      // Elsharion. Li passa solo "I miei team" (1/1/2027).
      const more = k === "buff" ? sp.moreBuff : k === "all" && !(fire.some(([x]) => x === "buff")) ? sp.moreAll : 0;
      for (let n = 0; n < (more || 0); n++) for (const s of [actor, ...mates]) s.got.push(2);
      // "A tutti gli alleati" vale anche per chi la lancia: la sua barra si svuota col
      // turno e poi sale (Flora, 31/12/2026, visto in gioco con Bernard e Megan).
      // Non per "excluding yourself" / "other allies" (Hongyeon).
      if (k === "all") for (const s of sp.atbAllNoSelf ? mates : [actor, ...mates]) { s.atb += n0(sp.atbAll); if (n0(sp.atbAll) > 0) { s.gotBar = true; mark(s, "barIn", n0(sp.atbAll)); cellOf(s).barGot = true; } }
      let target = null;
      if ((k === "one" || k === "alt") && mates.length) {
        const onePct = k === "alt" ? sp.oneAlt.pct : sp.atbOne, rule = k === "alt" ? sp.oneAlt.rule : sp.oneRule;
        const want = k === "alt" && rule ? null : sp.oneTarget;
        // A chi: scelto a mano, oppure come dice la skill ("barra più alta" per
        // Lionel/Ezio...), altrimenti come l'autoplay: barra più bassa.
        target = mates.find((s) => s.u.key === want)
          || (rule === "highest"
            ? [...mates].sort((a, b) => b.atb - a.atb || a.u.order - b.u.order)[0]
            : [...mates].sort((a, b) => a.atb - b.atb || a.u.order - b.u.order)[0]);
        if (k === "one") fixedTarget[actor.u.key] = target.u.key;
        const was = target.atb;
        target.gotBar = true; cellOf(target).barGot = true;
        mark(target, "barIn", onePct >= 100 ? Math.max(0, 100 - was) : n0(onePct));
        target.atb = onePct >= 100 ? Math.max(target.atb, 100) : target.atb + n0(onePct);
        // Dova & co.: lo speed buff va solo a chi riceve la barra.
        // Turno regalato (Elenoa, Jaduel): l'alleato gioca subito, la barra degli altri non sale.
        if (k === "one" && sp.oneExtra) target.extraTurn = true;
        if (k === "one" && sp.oneBuff) { target.buffLeft = Math.max(target.buffLeft, sp.oneBuff); if (target.u.receivesBuff !== false) cellOf(target).buffIn = true; }
        if (was < 100 && target.atb >= 100) target.pushed = true;
      }
      uses.push({ team: actor.u.team, kind: k === "alt" ? "one" : k === "self2" ? "self" : k === "imm2" ? "imm" : k, tick: t, key: actor.u.key, pct: k === "all" ? sp.atbAll : k === "one" ? sp.atbOne : k === "alt" ? sp.oneAlt.pct : k === "self" ? sp.selfAtb : k === "self2" ? sp.selfMore.pct : k === "imm" ? sp.imm?.turns ?? null : k === "imm2" ? sp.immMore.turns : null, who: k === "imm" ? sp.imm?.who : k === "imm2" ? sp.immMore.who : undefined, target: target?.u.key || immTo });
    }
  }
  const fin = (v) => (v === Infinity ? 0 : v);
  rows.cd = Object.fromEntries(Object.entries(cd).map(([k, v]) => [k, Object.fromEntries(Object.entries(v).map(([a, b]) => [a, fin(b)]))]));
  rows.uses = uses;
  rows.targets = fixedTarget;
  return rows;
}

// Probabilità che un effetto (stun, pushback) entri, con ACC di chi lancia e
// RES del bersaglio: nel gioco resta sempre almeno il 15% di resistenza.
export function landChance(h, acc, res) {
  const resist = h.resist === false ? 0 : Math.max(15, n0(res) - n0(acc));
  const per = Math.max(0, Math.min(1, (n0(h.chance) / 100) * (1 - resist / 100)));
  const hits = Math.max(1, n0(h.hits) || 1);
  return 1 - Math.pow(1 - per, hits);
}

// fullAt = differenza di speed per ignorare il 100% della DEF. Ciri/Rigna 126
// (Roberto, verificato), Agrius 201 (Roberto, DB12, 28/12/2026).
export function defIgnore(mySpeed, targetSpeed, fullAt = DEF_IGNORE_FULL_AT) {
  const diff = n0(mySpeed) - n0(targetSpeed);
  const full = n0(fullAt) > 0 ? n0(fullAt) : DEF_IGNORE_FULL_AT;
  return {
    pct: Math.max(0, Math.min(100, diff * 100 / full)),
    needed: Math.ceil(n0(targetSpeed) + full),
    fullAt: full,
  };
}
export function defFullAtFor(name) {
  return /\bagrius\b|^fire\s+centaur\s+knight\b/i.test(String(name || "")) ? 201 : DEF_IGNORE_FULL_AT;
}
// DEF ignorata solo contro i boss (Agrius: "nelle battaglie contro i boss",
// testo di gioco mandato da Roberto 29/12/2026): conta solo nei Dungeon.
export function defBossOnlyFor(name) {
  return /\bagrius\b|^fire\s+centaur\s+knight\b/i.test(String(name || ""));
}
// Bonus danno per speed (Chun-Li Luce: "fino al 200% quanto più la tua speed
// supera quella del nemico"). Stima della community: +50% ogni 25 di speed in
// più, cioè +2% a punto, massimo raggiunto con +100. Da verificare in gioco.
export function spdDmgBonus(mySpeed, targetSpeed, max = 200) {
  const diff = n0(mySpeed) - n0(targetSpeed);
  const m = n0(max) || 200;
  return { pct: Math.max(0, Math.min(m, diff * 2)), needed: Math.ceil(n0(targetSpeed) + m / 2), max: m };
}
