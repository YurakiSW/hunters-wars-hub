import { redis } from "./redis";
import { listDefs } from "./defs";

const BACKUP_VERSION = 2;

// Backup di SOLO Difese e Counter (con gli stessi ID, così i link non si
// rompono). Roster e utenti restano fuori apposta: il roster si ricarica
// dal gioco quando serve, e un backup con dentro password cifrate/email
// non deve girare in un file scaricabile senza un vero bisogno.
export async function exportAll() {
  const defs = await listDefs();
  return {
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    defs,
  };
}

// Manda i comandi a gruppi: pochi viaggi, senza mai superare il limite di
// Upstash sulla dimensione di una richiesta (1 MB).
const MAX_BATCH_CHARS = 400_000;
const MAX_BATCH_COMMANDS = 200;
function batchWriter() {
  let pipe = redis.pipeline(), n = 0, size = 0;
  const flush = async () => {
    if (!n) return;
    await pipe.exec();
    pipe = redis.pipeline(); n = 0; size = 0;
  };
  return {
    flush,
    async add(command, key, value) {
      const len = JSON.stringify(value ?? "").length;
      if (n && (n >= MAX_BATCH_COMMANDS || size + len > MAX_BATCH_CHARS)) await flush();
      if (value === undefined) pipe[command](key); else pipe[command](key, value);
      n++; size += len;
    },
  };
}

// Ripristina un backup: Difese e Counter tornano quelli del file, con gli stessi
// ID. Non tocca utenti, roster o mostri.
// PRIMA si scrive tutto quello che c'è nel file e SOLO ALLA FINE si toglie quello
// che nel file non c'è: se si interrompe a metà (rete, tempo scaduto) non si perde
// niente, basta rilanciarlo.
export async function restoreAll(data) {
  const valid = data && typeof data === "object" && Array.isArray(data.defs) && data.defs.length > 0 &&
    data.defs.every((d) => d?.id && Array.isArray(d.monsters) && (d.counters || []).every((c) => c?.id));
  if (!valid) throw new Error("File di backup non valido.");

  const write = batchWriter();
  const keepDefs = new Set(), keepCounters = new Set();
  for (const { counters = [], ...def } of data.defs) {
    keepDefs.add(def.id);
    await write.add("set", `def:${def.id}`, def);
    await write.add("sadd", "def:ids", def.id);
    for (const c of counters) {
      keepCounters.add(c.id);
      await write.add("set", `counter:${c.id}`, c);
      await write.add("sadd", `def:${def.id}:counters`, c.id);
    }
  }
  await write.flush();

  for (const id of await redis.smembers("def:ids")) {
    const inFile = new Set((data.defs.find((d) => d.id === id)?.counters || []).map((c) => c.id));
    for (const cid of await redis.smembers(`def:${id}:counters`)) {
      if (inFile.has(cid)) continue;
      await write.add("srem", `def:${id}:counters`, cid);
      if (!keepCounters.has(cid)) await write.add("del", `counter:${cid}`);
    }
    if (keepDefs.has(id)) continue;
    await write.add("del", `def:${id}:counters`);
    await write.add("del", `def:${id}`);
    await write.add("srem", "def:ids", id);
  }
  await write.flush();

  return { restoredDefs: keepDefs.size, restoredCounters: keepCounters.size };
}
