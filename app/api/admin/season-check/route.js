import { NextResponse } from "next/server";
import { getCurrentUser, isAdmin } from "../../../../lib/auth";
import { listSieges, listSeasonArchives, getPendingSeasonState, resumePendingSeasonWork, archiveStaleSieges } from "../../../../lib/guildDefenses";
import { getCurrentSeasonInfo, getRankingStatus, archiveStaleRanking } from "../../../../lib/siegeForecast";

export const maxDuration = 60;

// Pagina di controllo del fine stagione, solo Admin, da aprire nel browser:
//   /api/admin/season-check              -> mostra lo stato e COSA verrebbe archiviato (non tocca niente)
//   /api/admin/season-check?run=si       -> esegue davvero (archivia le siege di stagioni chiuse e svuota)
const iso = (sec) => (sec ? new Date(sec * 1000).toISOString().slice(0, 16).replace("T", " ") + " UTC" : null);

export async function GET(request) {
  const user = await getCurrentUser();
  if (!user || !isAdmin(user)) return NextResponse.json({ error: "Solo Admin." }, { status: 403 });
  const run = new URL(request.url).searchParams.get("run") === "si";

  const [season, sieges, archives, pending, ranking] = await Promise.all([
    getCurrentSeasonInfo(), listSieges(), listSeasonArchives(), getPendingSeasonState(), getRankingStatus(),
  ]);
  const begin = season?.begin ?? null;
  const stale = begin ? sieges.filter((s) => s.dateTo && s.dateTo < begin) : [];

  const report = {
    stagioneCorrente: season
      ? { numero: season.seasonNumber, inizio: iso(season.begin), fine: iso(season.end), ricevutaDalPlugin: iso(season.t) }
      : "NESSUNA: il plugin non ha ancora mandato le date della stagione (azione siegeSeason). Senza, l'archiviazione automatica non può partire.",
    siegeNelLive: sieges.length,
    siegeDiStagioniChiuse: stale.length,
    chiVerrebbeArchiviato: stale.length
      ? { dal: iso(Math.min(...stale.map((s) => s.dateFrom).filter(Boolean))), al: iso(Math.max(...stale.map((s) => s.dateTo).filter(Boolean))), siege: stale.length }
      : null,
    siegeDellaStagioneCorrente: sieges.length - stale.length,
    inSospeso: pending,
    paginaPrevisione: {
      classificheSalvate: ranking.classificheSalvate,
      ultimaClassifica: ranking.ultimaClassifica ? { data: iso(ranking.ultimaClassifica.t), stagioneNumero: ranking.ultimaClassifica.stagioneNumero, stagioneId: ranking.ultimaClassifica.stagioneId } : null,
      stagioneCorrenteId: ranking.stagioneCorrenteId,
      verrebbeAzzeratoSeRun: ranking.daArchiviare,
    },
    archiviEsistenti: archives.map((a) => ({ nome: a.label, dal: iso(a.dateFrom), al: iso(a.dateTo), siege: a.siegeCount, difese: a.defenseCount })),
  };

  if (run) {
    const out = {};
    try { out.ripresa = await resumePendingSeasonWork(); } catch (e) { out.ripresaErrore = String(e.message || e); }
    try { out.archiviazione = await archiveStaleSieges(begin); } catch (e) { out.archiviazioneErrore = String(e.message || e); }
    try { out.previsioneArchiviata = await archiveStaleRanking(); } catch (e) { out.previsioneErrore = String(e.message || e); }
    report.ESEGUITO = out;
  } else {
    report.nota = "Solo anteprima: non è stato toccato niente. Per eseguire aggiungi ?run=si alla fine dell'indirizzo.";
  }
  return new NextResponse(JSON.stringify(report, null, 2), { headers: { "content-type": "application/json; charset=utf-8" } });
}
