import { redis } from "./redis";

// Utilizzo dello Speed Tuner (Flora, 24/12/2026): per l'Admin, membri
// loggati (con nome) ed esterni (solo numeri: un codice casuale anonimo del
// browser serve a contarli una volta sola, niente IP né altri dati).
// Chiavi per giorno (ora di Londra), tenute 100 giorni:
//   st:d:<giorno>     hash  in / ext = aperture, m_siege / m_arena / m_dungeon
//   st:v:in:<giorno>  HLL   visitatori unici loggati   (st:v:ext: esterni)
//   st:who:<giorno>   hash  nickname -> aperture del giorno
//   st:who:all        hash  nickname -> aperture totali
//   st:last           hash  nickname -> ultima apertura (ms)
const KEEP = 100 * 24 * 3600;
const MODES = ["siege", "arena", "dungeon"];

export function dayOf(ts = Date.now()) {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London", year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(ts));
}

export async function trackOpen({ nickname, vid }) {
  const d = dayOf();
  const kind = nickname ? "in" : "ext";
  const p = redis.pipeline();
  p.hincrby(`st:d:${d}`, kind, 1);
  p.expire(`st:d:${d}`, KEEP);
  p.pfadd(`st:v:${kind}:${d}`, nickname ? `u:${nickname}` : `v:${vid}`);
  p.expire(`st:v:${kind}:${d}`, KEEP);
  if (nickname) {
    p.hincrby(`st:who:${d}`, nickname, 1);
    p.expire(`st:who:${d}`, KEEP);
    p.hincrby("st:who:all", nickname, 1);
    p.hset("st:last", { [nickname]: Date.now() });
  }
  await p.exec();
}

export async function trackMode(mode) {
  if (!MODES.includes(mode)) return;
  const d = dayOf();
  const p = redis.pipeline();
  p.hincrby(`st:d:${d}`, `m_${mode}`, 1);
  p.expire(`st:d:${d}`, KEEP);
  await p.exec();
}

export async function getStats(days = 30) {
  const list = [];
  for (let i = 0; i < days; i++) list.push(dayOf(Date.now() - i * 86400000));
  const uniq = [...new Set(list)];
  const p = redis.pipeline();
  for (const d of uniq) { p.hgetall(`st:d:${d}`); p.pfcount(`st:v:in:${d}`); p.pfcount(`st:v:ext:${d}`); p.hgetall(`st:who:${d}`); }
  p.hgetall("st:who:all");
  p.hgetall("st:last");
  const r = await p.exec();
  const n = (v) => Number(v) || 0;
  const rows = uniq.map((d, i) => {
    const h = r[i * 4] || {};
    return {
      day: d,
      opensIn: n(h.in), opensExt: n(h.ext),
      uniqIn: n(r[i * 4 + 1]), uniqExt: n(r[i * 4 + 2]),
      modes: { siege: n(h.m_siege), arena: n(h.m_arena), dungeon: n(h.m_dungeon) },
      who: Object.fromEntries(Object.entries(r[i * 4 + 3] || {}).map(([k, v]) => [k, n(v)])),
    };
  });
  const all = r[uniq.length * 4] || {};
  const last = r[uniq.length * 4 + 1] || {};
  const members = Object.entries(all).map(([nick, c]) => ({ nickname: nick, total: n(c), lastAt: n(last[nick]) }))
    .sort((a, b) => b.total - a.total);
  return { rows, members };
}
