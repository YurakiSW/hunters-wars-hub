// Account del giocatore (mostri + rune dal JSON di SWEX) salvato sul sito,
// per la sezione "Dal mio account" di ATK Deck (Flora, 29/12/2026).
// Si carica una volta e resta finché non lo aggiorni; con il plugin personale
// di SWEX si aggiorna da solo a ogni login. Salvato compresso (gzip).
import zlib from "zlib";
import { randomBytes } from "crypto";
import { redis } from "./redis";

const DATA = (uid) => `acct:data:${uid}`;
const META = (uid) => `acct:meta:${uid}`;
const KEY = (k) => `acct:key:${k}`;
const KEY_OF = (uid) => `acct:keyof:${uid}`;
const MAX_BYTES = 900 * 1024; // sotto il limite di un valore Upstash

function validCompact(c) {
  return c && c.v === 1 && Array.isArray(c.units) && c.runes && typeof c.runes === "object";
}

export async function saveAccount(userId, compact, source) {
  if (!validCompact(compact)) throw new Error("Dati account non validi.");
  // Un plugin vecchio non manda artefatti o team salvati: restano quelli di prima.
  if (!compact.arts || !compact.decks) {
    const old = (await loadAccount(userId).catch(() => null))?.compact;
    if (!compact.decks && old?.decks) compact.decks = old.decks;
    if (!compact.arts && old?.arts) {
      compact.arts = old.arts; compact.siegeArt = old.siegeArt || {};
      const by = new Map(old.units.map((u) => [u.id, u]));
      for (const u of compact.units) { const o = by.get(u.id); if (o) { u.el = o.el; u.arts = o.arts; } }
    }
  }
  const gz = zlib.gzipSync(Buffer.from(JSON.stringify(compact))).toString("base64");
  if (gz.length > MAX_BYTES) throw new Error("Account troppo grande da salvare.");
  const meta = {
    at: Date.now(), source, wizard: compact.wizard || null,
    runes: Object.keys(compact.runes).length, units: compact.units.length, arts: compact.arts ? Object.keys(compact.arts).length : 0,
  };
  await redis.set(DATA(userId), gz);
  await redis.set(META(userId), meta);
  return meta;
}

export async function loadAccount(userId) {
  const [gz, meta] = await Promise.all([redis.get(DATA(userId)), redis.get(META(userId))]);
  if (!gz) return null;
  const compact = JSON.parse(zlib.gunzipSync(Buffer.from(gz, "base64")).toString("utf-8"));
  return { compact, meta };
}

export async function getAccountMeta(userId) {
  return (await redis.get(META(userId))) || null;
}

export async function deleteAccount(userId) {
  await redis.del(DATA(userId), META(userId));
}

// Chiave personale per il plugin: vale SOLO per aggiornare il proprio account.
export async function getOrCreateKey(userId, { renew = false } = {}) {
  let key = await redis.get(KEY_OF(userId));
  if (key && !renew) return key;
  if (key) await redis.del(KEY(key));
  key = randomBytes(18).toString("hex");
  await redis.set(KEY(key), userId);
  await redis.set(KEY_OF(userId), key);
  return key;
}

export async function userIdForKey(key) {
  if (!key || typeof key !== "string" || key.length < 20) return null;
  return (await redis.get(KEY(key))) || null;
}
