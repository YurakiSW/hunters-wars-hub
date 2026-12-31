// Crea da soli, una volta sola, i deck scritti in data/deckDrafts.js.
import DRAFTS from "../data/deckDrafts";
import { redis } from "./redis";
import { normalizeMonsterName, canonicalMonsterName } from "./textUtils";
import { getCanonicalNameMap, getFullMonsterList, findUnknownMonster } from "./monsters";
import { listDefs } from "./defs";
import { listDecks, createDeckFromScratch, updateDeck } from "./decks";
import { autoReqFromBuilds, parseSets, parseMains } from "./presetReq";

const DONE_KEY = "deckdrafts:done"; // già creati: se poi si eliminano, non tornano
const doneId = (d) => (d.rev > 1 ? `${d.id}@${d.rev}` : d.id);

// Requisiti del deck dai valori scritti nella bozza.
function reqOf(d, bases) {
  const req = autoReqFromBuilds(
    d.units.map((u) => [{ sets: parseSets(u.runes), main: parseMains(u.stats), stats: u.combatStats, wins: 1 }]),
    d.units.map((u) => bases.get(normalizeMonsterName(u.name))),
  );
  const units = req.units.map(({ best, wins, ...r }, i) => {
    const { spdMin, combatStats: { spd } } = d.units[i];
    return { ...r, stats: { ...r.stats, spd: spdMin && spdMin < spd ? { lvl: "red", min: spdMin, sug: spd } : { lvl: "red", min: spd } } };
  });
  return { units, source: "manual", locks: true, updatedAt: Date.now(), updatedBy: d.from };
}

export async function createPendingDrafts() {
  const done = new Set(await redis.smembers(DONE_KEY));
  const todo = DRAFTS.filter((d) => !done.has(doneId(d)));
  if (!todo.length) return;
  const [map, monsters, defs, decks] = await Promise.all([getCanonicalNameMap(), getFullMonsterList(), listDefs(), listDecks()]);
  const key = (n) => normalizeMonsterName(canonicalMonsterName(n, map));
  const bases = new Map(monsters.map((m) => [normalizeMonsterName(m.name), m.maxStats || null]));
  for (const d of todo) {
    if ((await findUnknownMonster(d.units.map((u) => u.name))) !== null) continue;
    if (!(await redis.sadd(DONE_KEY, doneId(d)))) continue; // lo sta già facendo un'altra visita
    try {
      const units = d.units.map(({ spdMin, ...u }) => u), req = reqOf(d, bases);
      const old = decks.find((x) => x.fromDraft === d.id);
      if (!old && [...done].some((x) => x === d.id || x.startsWith(`${d.id}@`))) continue; // eliminato: non torna
      if (old) {
        await updateDeck(old.id, { units, req, turnOrder: d.turnOrder, strategy: d.strategy, warning: d.warning });
        continue;
      }
      const deck = await createDeckFromScratch({ units, turnOrder: d.turnOrder, strategy: d.strategy, warning: d.warning, authorId: null, authorNickname: d.from });
      // "Da usare contro": tutte le difese del sito con il mostro indicato.
      const sig = (m) => m.join("|").toLowerCase();
      const have = new Set(deck.against.map((a) => sig(a.monsters)));
      const more = defs
        .filter((x) => x.status === "approved" && x.monsters.some((m) => key(m) === key(d.counterOf)) && !have.has(sig(x.monsters)))
        .map((x) => ({ id: `vs_${x.id}`, monsters: x.monsters }));
      await updateDeck(deck.id, { fromDraft: d.id, against: [...deck.against, ...more], req });
    } catch (err) {
      await redis.srem(DONE_KEY, doneId(d));
      throw err;
    }
  }
}
