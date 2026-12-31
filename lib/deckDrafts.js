// Crea da soli, una volta sola, i deck scritti in data/deckDrafts.js.
import DRAFTS from "../data/deckDrafts";
import { redis } from "./redis";
import { normalizeMonsterName, canonicalMonsterName } from "./textUtils";
import { getCanonicalNameMap, findUnknownMonster } from "./monsters";
import { listDefs } from "./defs";
import { createDeckFromScratch, updateDeck } from "./decks";
import { computeAutoReq } from "./deckReq";

const DONE_KEY = "deckdrafts:done"; // già creati: se poi si eliminano, non tornano

export async function createPendingDrafts() {
  const done = new Set(await redis.smembers(DONE_KEY));
  for (const d of DRAFTS) {
    if (done.has(d.id) || (await findUnknownMonster(d.units.map((u) => u.name))) !== null) continue;
    if (!(await redis.sadd(DONE_KEY, d.id))) continue; // lo sta già creando un'altra visita
    try {
      const deck = await createDeckFromScratch({ units: d.units, turnOrder: d.turnOrder, strategy: d.strategy, warning: d.warning, authorId: null, authorNickname: d.from });
      // "Da usare contro": tutte le difese del sito con il mostro indicato.
      const canon = await getCanonicalNameMap();
      const key = (n) => normalizeMonsterName(canonicalMonsterName(n, canon));
      const sig = (m) => m.join("|").toLowerCase();
      const have = new Set(deck.against.map((a) => sig(a.monsters)));
      const more = (await listDefs())
        .filter((x) => x.status === "approved" && x.monsters.some((m) => key(m) === key(d.counterOf)) && !have.has(sig(x.monsters)))
        .map((x) => ({ id: `vs_${x.id}`, monsters: x.monsters }));
      const patch = { fromDraft: d.id, buildOf: d.from, against: [...deck.against, ...more] };
      // Se in Siege qualcuno ha già vinto con questi tre, le rune arrivano da lì.
      try { patch.req = await computeAutoReq({ ...deck, ...patch }); } catch { /* si calcola dopo, dal deck */ }
      await updateDeck(deck.id, patch);
    } catch (err) {
      await redis.srem(DONE_KEY, d.id);
      throw err;
    }
  }
}
