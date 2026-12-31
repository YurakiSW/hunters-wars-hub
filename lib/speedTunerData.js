import { redis } from "./redis";

// Nemici fissi dei dungeon per lo Speed Tuner (scritti dalla sync dei mostri).
// Formato compatto: { list: [{ id, n: nome, c: categoria, l: [{ f: piano,
// d: difficoltà, w: [ondata: [[com2usId, speed], ...]] }] }],
//   extra: { com2usId: [nome, iconUrl] } } per i boss non giocabili.
const KEY = "speedtuner:dungeons";
export async function setDungeonsForSpeedTuner(list) { await redis.set(KEY, list); }
// Icone degli effetti del gioco (Flora, 23/12/2026: al posto delle lettere
// W/S e del simbolo ⏩): { raw: [[nome, file, buff?]...], speed, immunity,
// shield } con i nomi file di SWARFARM. Scritte dalla sync dei mostri.
const FX_KEY = "speedtuner:effects";
export async function setEffectIcons(v) { await redis.set(FX_KEY, v); }
export async function getEffectIcons() { return (await redis.get(FX_KEY)) || null; }

export async function getDungeonsForSpeedTuner() {
  const v = await redis.get(KEY);
  if (Array.isArray(v)) return { list: v, extra: {} };
  return { list: v?.list || [], extra: v?.extra || {} };
}

// Controllo delle skill: { at, counts, list: [{ n, i, s: [frasi non capite] }], check: { checked, toFix } }.
const AUDIT_KEY = "speedtuner:skill-audit";
export async function setSkillAudit(v) { await redis.set(AUDIT_KEY, v); }
export async function getSkillAudit() { return (await redis.get(AUDIT_KEY)) || null; }
// Testi completi delle skill che parlano di barra/speed, di TUTTI i mostri
// (Flora, 29/12/2026: ricontrollo di tutti i mob). Compressi.
const RAW_KEY = "speedtuner:skill-raw";
export async function setSkillRaw(v) {
  const zlib = await import("zlib");
  await redis.set(RAW_KEY, zlib.gzipSync(Buffer.from(JSON.stringify(v))).toString("base64"));
}
export async function getSkillRaw() {
  const gz = await redis.get(RAW_KEY);
  if (!gz || typeof gz !== "string") return null;
  const zlib = await import("zlib");
  return JSON.parse(zlib.gunzipSync(Buffer.from(gz, "base64")).toString("utf-8"));
}
