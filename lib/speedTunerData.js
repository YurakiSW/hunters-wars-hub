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
