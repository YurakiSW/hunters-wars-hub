import { redis } from "./redis";

// Tutti gli account del sito, in due sole letture (elenco chiavi + mget).
// KEYS qui va bene: gli account sono poche decine (vedi MAX_USERS in register).
export async function listUsers() {
  const keys = await redis.keys("user:user_*");
  return keys.length ? (await redis.mget(...keys)).filter(Boolean) : [];
}
