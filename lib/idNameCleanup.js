// Pulizia dei nomi "Nome (ID x)" salvati nei dati (Flora, 29/12/2026: "non
// possiamo pulire tutto?"). Solo i doppioni IDENTICI (stesse skill e stat del
// mostro col nome pulito: campo dupOf della sync); i mostri con skill diverse
// restano come sono. Ogni chiave cambiata viene salvata prima com'era, così la
// pulizia si può annullare.
import { redis } from "./redis";
import { getSyncedMonsters } from "./monsters";

const UNDO_PREFIX = "idclean:undo:";
const LAST_KEY = "idclean:last";
// Chiavi che non contengono nomi da sistemare (o che si rigenerano da sole).
const SKIP = /^(?:monsters:|idclean:|speedtuner:skill-|acct:|replay:|cap:|st:|user:|u:|sess|session)/;

export async function replacementPairs() {
  const synced = await getSyncedMonsters();
  const pairs = [];
  for (const m of synced) {
    if (!m?.dupOf || !/ \(ID \d+\)$/.test(m.name)) continue;
    pairs.push([m.name, m.dupOf]);
    pairs.push([m.name.toLowerCase(), m.dupOf.toLowerCase()]);
  }
  // I più lunghi prima (nessun nome è prefisso di un altro, ma per sicurezza).
  return pairs.sort((a, b) => b[0].length - a[0].length);
}

function replaceAll(str, pairs) {
  let out = str;
  for (const [a, b] of pairs) if (out.includes(a)) out = out.split(a).join(b);
  return out;
}

// Nome di chiave: i team "a|b|c" restano nello stesso ordine che il codice
// calcola (difesa tutta ordinata; attacco: leader primo, gli altri ordinati).
function splitTeam(seg) {
  const pi = seg.indexOf("|");
  const pre = seg.lastIndexOf(":", pi);
  const head = pre >= 0 ? seg.slice(0, pre + 1) : "";
  let body = seg.slice(head.length);
  let tail = "";
  const c = body.indexOf(":", body.lastIndexOf("|"));
  if (c >= 0) { tail = body.slice(c); body = body.slice(0, c); }
  return { head, names: body.split("|"), tail };
}
export function fixKeyName(key, pairs) {
  const nk = replaceAll(key, pairs);
  if (nk === key) return key;
  const parts = nk.split("::");
  const old = key.split("::");
  return parts.map((seg, i) => {
    if (seg === old[i] || !seg.includes("|")) return seg;
    const n = splitTeam(seg), o = splitTeam(old[i]);
    const wasSorted = o.names.every((x, j) => j === 0 || o.names[j - 1] <= x);
    const names = wasSorted ? [...n.names].sort() : [n.names[0], ...n.names.slice(1).sort()];
    return n.head + names.join("|") + n.tail;
  }).join("::");
}

// apply=false: solo conteggio. Riprende da `cursor` (SCAN) se il tempo finisce.
export async function runIdCleanup({ apply = false, cursor = "0", undoId = null, budgetMs = 240000 } = {}) {
  const t0 = Date.now();
  const pairs = await replacementPairs();
  if (!pairs.length) return { done: true, cursor: "0", noPairs: true, scanned: 0, changed: 0, renamed: 0, conflicts: [], examples: [] };
  const finds = pairs.map((p) => p[0]);
  const has = (s) => finds.some((f) => s.includes(f));
  const id = undoId || String(Date.now());
  const res = { scanned: 0, changed: 0, renamed: 0, conflicts: [], examples: [], undoId: apply ? id : null };
  let cur = String(cursor);
  do {
    const [next, keys] = await redis.scan(cur, { count: 500 });
    cur = String(next);
    const todo = keys.filter((k) => !SKIP.test(k));
    res.scanned += keys.length;
    if (todo.length) {
      const tp = redis.pipeline();
      for (const k of todo) tp.type(k);
      const types = await tp.exec();
      const vp = redis.pipeline();
      const read = [];
      todo.forEach((k, i) => {
        const ty = types[i];
        if (ty === "string") { vp.get(k); read.push([k, ty]); }
        else if (ty === "hash") { vp.hgetall(k); read.push([k, ty]); }
        else if (ty === "set") { vp.smembers(k); read.push([k, ty]); }
        else if (ty === "list") { vp.lrange(k, 0, -1); read.push([k, ty]); }
      });
      const vals = read.length ? await vp.exec() : [];
      for (let i = 0; i < read.length; i++) {
        const [k, ty] = read[i];
        const v = vals[i];
        const raw = typeof v === "string" ? v : JSON.stringify(v ?? null);
        const keyHit = has(k);
        const valHit = has(raw);
        if (!keyHit && !valHit) continue;
        const nk = keyHit ? fixKeyName(k, pairs) : k;
        let nv = v;
        if (valHit) {
          if (typeof v === "string") nv = replaceAll(v, pairs);
          else nv = JSON.parse(replaceAll(raw, pairs));
        }
        res.changed++;
        if (nk !== k) res.renamed++;
        if (res.examples.length < 12) res.examples.push({ key: k, newKey: nk !== k ? nk : undefined, type: ty });
        if (!apply) continue;
        // Chiave rinominata che esiste già: non si sovrascrive, si segnala.
        if (nk !== k && (await redis.exists(nk))) {
          // Stessa partita/statistica divisa in due nomi: si uniscono.
          const tgtType = ty === "hash" ? "hash" : ty === "set" ? "set" : "string";
          const tv = tgtType === "hash" ? await redis.hgetall(nk) : tgtType === "set" ? await redis.smembers(nk) : await redis.get(nk);
          let merged = null;
          if (ty === "set") merged = [...new Set([...(tv || []), ...(nv || [])])];
          else if (/^siege_(?:agg|variant):/.test(k) && nv && tv && typeof nv === "object" && typeof tv === "object" && !Array.isArray(nv)) {
            merged = { ...tv };
            for (const f of ["wins", "total", "losses"]) if (typeof nv[f] === "number" || typeof tv[f] === "number") merged[f] = (Number(tv[f]) || 0) + (Number(nv[f]) || 0);
          }
          if (!merged) { res.conflicts.push(k); continue; }
          await redis.hset(UNDO_PREFIX + id, { [nk]: JSON.stringify({ t: tgtType, v: tv }) });
          await redis.hset(UNDO_PREFIX + id, { [k]: JSON.stringify({ t: ty, v, to: nk, merged: true }) });
          await redis.del(nk);
          if (tgtType === "hash") await redis.hset(nk, merged);
          else if (tgtType === "set") { if (merged.length) await redis.sadd(nk, ...merged); }
          else await redis.set(nk, merged);
          await redis.del(k);
          res.merged = (res.merged || 0) + 1;
          continue;
        }
        await redis.hset(UNDO_PREFIX + id, { [k]: JSON.stringify({ t: ty, v, to: nk !== k ? nk : undefined }) });
        if (ty === "string") {
          await redis.set(k, nv, { keepTtl: true });
        } else if (ty === "hash") {
          await redis.del(k);
          if (nv && Object.keys(nv).length) await redis.hset(k, nv);
        } else if (ty === "set") {
          await redis.del(k);
          if (nv?.length) await redis.sadd(k, ...nv);
        } else if (ty === "list") {
          await redis.del(k);
          if (nv?.length) await redis.rpush(k, ...nv);
        }
        if (nk !== k) await redis.rename(k, nk);
      }
    }
    if (Date.now() - t0 > budgetMs) break;
  } while (cur !== "0");
  res.done = cur === "0";
  res.cursor = cur;
  if (apply && res.done) await redis.set(LAST_KEY, { id, at: Date.now() });
  return res;
}

// Annulla l'ultima pulizia: rimette ogni chiave com'era.
export async function undoIdCleanup() {
  const last = await redis.get(LAST_KEY);
  if (!last?.id) return { ok: false, error: "Nessuna pulizia da annullare." };
  const all = (await redis.hgetall(UNDO_PREFIX + last.id)) || {};
  let restored = 0;
  // Prima le chiavi rinominate (tolgono la nuova), poi quelle rimesse com'erano.
  const recs = Object.entries(all).map(([k, r]) => [k, typeof r === "string" ? JSON.parse(r) : r]).sort((a, b) => (b[1].to ? 1 : 0) - (a[1].to ? 1 : 0));
  for (const [k, rec] of recs) {
    if (rec.to) await redis.del(rec.to);
    await redis.del(k);
    if (rec.t === "string") await redis.set(k, rec.v);
    else if (rec.t === "hash") { if (rec.v && Object.keys(rec.v).length) await redis.hset(k, rec.v); }
    else if (rec.t === "set") { if (rec.v?.length) await redis.sadd(k, ...rec.v); }
    else if (rec.t === "list") { if (rec.v?.length) await redis.rpush(k, ...rec.v); }
    restored++;
  }
  await redis.del(LAST_KEY);
  return { ok: true, restored };
}
