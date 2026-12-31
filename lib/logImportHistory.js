import { redis } from "./redis";

// Cronologia dei log caricati a mano (Admin → Counter → Importa log): serve solo a
// ricordare cosa è già stato caricato. I doppi conteggi li evita comunque
// lib/siegeStats.js, battaglia per battaglia.
const KEY = "siege_log_import_history";
const MAX = 200;

export async function listLogImports() {
  return (await redis.get(KEY)) || [];
}

// `fingerprint` = impronta del contenuto, calcolata nel browser: un file rinominato
// o riscaricato risulta lo stesso log e aggiorna la sua voce invece di farne un'altra.
export async function recordLogImport({ fingerprint, size, stats, nickname }) {
  const history = await listLogImports();
  const now = Date.now();
  const known = history.find((h) => h.fingerprint === fingerprint);
  if (known) {
    known.ultimoCaricamento = now;
    known.ultimoCaricatoDa = nickname || known.ultimoCaricatoDa;
    known.volteRicaricato = (known.volteRicaricato || 1) + 1;
  } else {
    history.unshift({
      fingerprint, caricatoDa: nickname || null, caricatoIl: now, ultimoCaricamento: now, ultimoCaricatoDa: nickname || null,
      volteRicaricato: 1, dimensioneChar: size ?? null, battaglieTotali: stats?.entriesFound ?? null, battaglieNuove: stats?.crossPlayerNewBattles ?? null,
    });
  }
  await redis.set(KEY, history.slice(0, MAX));
}
