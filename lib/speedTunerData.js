import { redis } from "./redis";

// Nemici fissi dei dungeon per lo Speed Tuner (scritti dalla sync dei mostri).
// Formato compatto: { list: [{ id, n: nome, c: categoria, l: [{ f: piano,
// d: difficoltà, w: [ondata: [[com2usId, speed], ...]] }] }],
//   extra: { com2usId: [nome, iconUrl] } } per i boss non giocabili.
const KEY = "speedtuner:dungeons";
export async function setDungeonsForSpeedTuner(list) { await redis.set(KEY, list); }
export async function getDungeonsForSpeedTuner() {
  const v = await redis.get(KEY);
  if (Array.isArray(v)) return { list: v, extra: {} };
  return { list: v?.list || [], extra: v?.extra || {} };
}
