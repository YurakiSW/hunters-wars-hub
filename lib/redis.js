import { Redis } from "@upstash/redis";

// Client unico riusato in tutte le API route. Le credenziali vengono
// prese dalle variabili d'ambiente configurate su Vercel (stesse impostate
// per SW Auto Redeemer, ma puntate a un database Upstash diverso).
export const redis = new Redis({
  url: process.env.UPSTASH_REDIS_REST_URL,
  token: process.env.UPSTASH_REDIS_REST_TOKEN,
});

// KEYS su Upstash fallisce con "too many keys to fetch" appena le chiavi
// sono migliaia: si usa SCAN a cursore (3/12/2026).
export async function scanKeys(pattern, { count = 1000, maxIterations = 20000 } = {}) {
  const found = new Set();
  let cursor = "0";
  for (let i = 0; i < maxIterations; i++) {
    const [next, keys] = await redis.scan(cursor, { match: pattern, count });
    for (const k of keys) found.add(k);
    cursor = String(next);
    if (cursor === "0") break;
  }
  return [...found];
}

// Cancella a blocchi (un DEL con migliaia di chiavi supera i limiti di Upstash).
export async function deleteKeys(keys, chunk = 500) {
  for (let i = 0; i < keys.length; i += chunk) {
    await redis.del(...keys.slice(i, i + chunk));
  }
  return keys.length;
}
