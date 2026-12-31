import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { listSieges, listSeasonArchives, getPendingSeasonState, resumePendingSeasonWork, archiveStaleSieges, getGuildName } from "../../../../lib/guildDefenses";
import { getCurrentSeasonInfo, getRankingStatus, archiveStaleRanking } from "../../../../lib/siegeForecast";

export const maxDuration = 60;

// Cambio stagione di Difese Gilda e Previsione: di norma lo fa da solo il plugin
// SWEX. Qui l'Admin vede se è tutto a posto (GET) e, se qualcosa è rimasto
// indietro, lo fa partire a mano (POST).
async function seasonState() {
  const [season, sieges, archives, pending, ranking, guildName] = await Promise.all([
    getCurrentSeasonInfo(), listSieges(), listSeasonArchives(), getPendingSeasonState(), getRankingStatus(), getGuildName(),
  ]);
  const stale = season?.begin ? sieges.filter((s) => s.dateTo && s.dateTo < season.begin).length : 0;
  return {
    guildName,
    season: season ? { number: season.seasonNumber ?? null, begin: season.begin, end: season.end } : null,
    liveSieges: sieges.length - stale,
    staleSieges: stale,
    unfinished: !!(pending.archive || pending.wipe),
    staleRanking: ranking.daArchiviare,
    archives: archives.length,
  };
}

export async function GET() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  return NextResponse.json({ ok: true, ...(await seasonState()) });
}

export async function POST() {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  const errors = [];
  const season = await getCurrentSeasonInfo();
  for (const job of [() => resumePendingSeasonWork(), () => archiveStaleSieges(season?.begin), () => archiveStaleRanking()]) {
    try {
      const r = await job();
      for (const k of ["archiveError", "wipeError"]) if (r?.[k]) errors.push(r[k]);
    } catch (e) { errors.push(String(e.message || e)); }
  }
  return NextResponse.json({ ok: !errors.length, errors, ...(await seasonState()) }, { status: errors.length ? 500 : 200 });
}
