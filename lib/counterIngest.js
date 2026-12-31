import { getFullMonsterList, getCanonicalNameMap } from "./monsters";
import { canonicalMonsterName } from "./textUtils";
import { extractBattleEntries, entriesToMatchups, aggregateMatchups, extractRichReplayDetails, idsKey, orderedTeamKey, defenseKey } from "./siegeLogParser";
import { recordCrossPlayerBattles } from "./siegeStats";

// Import dei COUNTER dal plugin SWEX (13/12/2026, Flora) o da un log caricato a mano
// (Admin → Counter → Importa log): stessa strada per tutti e due. Il plugin manda
//   - la scheda ATTACCHI del Battle Log (tutte le battaglie: servono per il
//     win rate vero, vinte E perse);
//   - ogni replay completo che Flora apre (contiene le RUNE di entrambe le
//     squadre, quindi arricchisce il counter con la build).
// Alimenta SOLO il sistema cross-player (lib/siegeStats.js): le proposte di
// counter nascono lì e si approvano come sempre dal tab "Approvazioni Siege
// Log". Niente viene pubblicato da qui.
//
// `logText` ha lo stesso formato del full_log di SWEX: i parser esistenti
// cercano il nome del comando e poi "Response:" con il JSON.
export async function ingestCounterLogText(logText) {
  const monsterList = await getFullMonsterList();
  const monsterByComId = new Map();
  for (const m of monsterList) {
    if (m.com2usId) monsterByComId.set(m.com2usId, m.name);
  }
  if (monsterByComId.size === 0) {
    return { error: "Nessun mostro con com2usId trovato: rilancia la sincronizzazione mostri." };
  }

  // Lo stesso blocco viene trovato più volte (il nome del comando sta sia nella
  // richiesta sia nella risposta): ogni battaglia si tiene una volta sola.
  const seen = new Set();
  const entries = extractBattleEntries(logText).filter((e) => {
    if (!e.battleId) return true;
    if (seen.has(e.battleId)) return false;
    seen.add(e.battleId);
    return true;
  });
  const matchups = entriesToMatchups(entries, monsterByComId);

  const comIdByName = new Map();
  for (const [id, name] of monsterByComId) comIdByName.set(name, id);
  const richByIdsKey = extractRichReplayDetails(logText);

  const canonicalMap = await getCanonicalNameMap();
  const canon = (n) => canonicalMonsterName(n, canonicalMap);

  const richUnitsByOffenseDefenseKey = new Map();
  const seenCompositions = new Set();
  for (const m of matchups) {
    const offenseIds = m.offense.map((n) => comIdByName.get(n)).filter(Boolean);
    const defenseIds = m.defense.map((n) => comIdByName.get(n)).filter(Boolean);
    const rawKey = `${idsKey(offenseIds)}::${idsKey(defenseIds)}`;
    if (seenCompositions.has(rawKey)) continue;
    seenCompositions.add(rawKey);

    const richList = richByIdsKey.get(rawKey);
    if (!richList || !richList.length) continue;

    const canonKey = `${orderedTeamKey(m.offense.map(canon))}::${defenseKey(m.defense.map(canon))}`;
    const captures = [];
    for (const rich of richList) {
      // Abbinamento per unit_master_id, MAI per posizione: l'ordine dei mostri nel
      // replay può essere diverso da quello della squadra, e con l'indice
      // rune/artefatti/relic finivano sul mostro sbagliato (~1 caso su 8).
      const richIndexByUnitId = new Map();
      rich.offenseIds.forEach((id, idx) => { if (!richIndexByUnitId.has(id)) richIndexByUnitId.set(id, idx); });
      const units = m.offense.map((name, i) => {
        const richIdx = richIndexByUnitId.get(offenseIds[i]);
        const isLead = rich.offenseLeaderId != null && offenseIds[i] === rich.offenseLeaderId;
        if (richIdx == null) {
          return { name: canon(name), lead: isLead, rawRunes: null, rawArtifacts: null, rawRelics: null, rawSpd: null, rawCombatBase: null };
        }
        return {
          name: canon(name),
          lead: isLead,
          rawRunes: rich.offenseRunes[richIdx],
          rawArtifacts: rich.offenseArtifacts[richIdx],
          rawRelics: rich.offenseRelics?.[richIdx] ?? null,
          rawSpd: rich.offenseSpd?.[richIdx] ?? null,
          rawCombatBase: rich.offenseCombatBase?.[richIdx] ?? null,
        };
      });
      captures.push({ units, ownerNick: rich.offenseWizardName || null, captureId: rich.captureId || null });
    }
    if (captures.length) richUnitsByOffenseDefenseKey.set(canonKey, captures);
  }

  const canonicalMatchups = matchups.map((m) => ({
    ...m,
    offense: m.offense.map(canon),
    defense: m.defense.map(canon),
  }));
  const crossPlayerResult = await recordCrossPlayerBattles(canonicalMatchups, richUnitsByOffenseDefenseKey);
  const aggregated = aggregateMatchups(matchups);

  return {
    entriesFound: entries.length,
    matchupsFound: aggregated.length,
    replaysWithBuild: richByIdsKey.size,
    crossPlayerNewBattles: crossPlayerResult.newBattles,
    crossPlayerTouchedPairs: crossPlayerResult.touchedPairs,
  };
}
