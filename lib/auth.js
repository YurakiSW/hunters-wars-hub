import bcrypt from "bcryptjs";
import { cookies } from "next/headers";
import { redis } from "./redis";
import { SESSION_COOKIE, verifySessionToken } from "./session";

export async function hashPassword(plain) {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain, hash) {
  return bcrypt.compare(plain, hash);
}

// Legge la sessione dal cookie e restituisce l'utente completo da Redis
// (o null se non loggato / cookie non valido). Da usare in Server
// Components e API route — mai fidarsi di dati mandati dal client.
//
// Rank Accademia (21/12/2026): per lui getCurrentUser restituisce null (cioè
// "non autorizzato") in TUTTE le route, tranne quelle che lo ammettono
// esplicitamente con { allowAcademy: true } (/api/me e lo Speed Tuner).
// Il ruolo si legge fresco da Redis — lettura che qui si faceva già — quindi
// vale subito anche se l'Admin cambia il ruolo a sessione aperta.
export async function getCurrentUser({ allowAcademy = false } = {}) {
  const cookieStore = cookies();
  const token = cookieStore.get(SESSION_COOKIE.name)?.value;
  if (!token) return null;
  const userId = await verifySessionToken(token);
  if (!userId) return null;
  const user = await redis.get(`user:${userId}`);
  if (!user) return null;
  if (user.role === "academy" && !allowAcademy) return null;
  return user;
}

// Ruoli: "pending" | "member" | "reviewer" | "siege_leader" | "admin" | "academy"
// "academy" (Accademia, 21/12/2026): vede SOLO lo Speed Tuner, blocco in middleware.js.
// Chi gestisce contenuti (approvare/modificare/eliminare Difese e Counter,
// vedere il Pannello Gestione): admin e reviewer.
export function canManage(user) {
  return user?.role === "admin" || user?.role === "reviewer";
}

export function isAdmin(user) {
  return user?.role === "admin";
}

// Pagina Previsione Siege: visibile a tutti i membri approvati della gilda
// (decisione del 27/10/2026). Il ruolo "siege_leader" resta disponibile ma
// per questa pagina non serve più.
export function canSeeSiegeForecast(user) {
  return user?.status === "approved";
}

// Deck Builder è un permesso orizzontale, non un ruolo che sostituisce gli
// altri: si somma a qualsiasi role (membro, reviewer...). Admin ha accesso
// pieno a Deck Build di suo, senza bisogno del flag.
export function canManageDecks(user) {
  return user?.role === "admin" || user?.isDeckBuilder === true;
}

// Grado in game -> ruolo di partenza sul sito, secondo la mappatura
// decisa con la gilda: 1 = Capogilda -> admin; 3 = Vice -> member (ma con
// permesso di caricare il roster); 2 e 4 = player normali -> member.
export function defaultRoleForGrade(grade) {
  if (grade === 1) return "admin";
  return "member";
}
export function defaultCanUploadRosterForGrade(grade) {
  return grade === 3;
}
