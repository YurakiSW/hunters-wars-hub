import { NextResponse } from "next/server";
import { readSessionToken, SESSION_COOKIE } from "./lib/session";

// Rank "Accademia" (21/12/2026, Flora): vede SOLO lo Speed Tuner. Due blocchi,
// nessuna lettura in più su Redis:
//  - qui: il flag firmato nel token di login rimanda ogni pagina allo Speed Tuner;
//  - in getCurrentUser (lib/auth.js): ogni API risponde "non autorizzato",
//    con il ruolo letto fresco (vale anche se cambia a sessione aperta).
const ACADEMY_PAGES = ["/speed-tuner"];
const ACADEMY_API = ["/api/speed-tuner/", "/api/auth/"];
function academyAllowed(pathname) {
  if (pathname === "/api/me") return true;
  if (ACADEMY_API.some((p) => pathname.startsWith(p))) return true;
  return ACADEMY_PAGES.some((p) => pathname === p || pathname.startsWith(`${p}/`));
}

const PUBLIC_PATHS = [
  "/login", "/register",
  "/forgot-password", "/reset-password",
  "/api/auth/login", "/api/auth/register",
  "/api/auth/forgot-password", "/api/auth/reset-password",
  // Speed Tuner pubblico (21/12/2026, Flora): si apre col link, senza account.
  "/speed-tuner", "/api/speed-tuner/",
];

export async function middleware(request) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p)) || pathname.startsWith("/api/monsters/sync") || pathname.startsWith("/api/ingest/")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE.name)?.value;
  const session = token ? await readSessionToken(token) : null;
  const userId = session?.userId || null;

  if (!userId) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = /^\/miei-team\/[\w-]+$/.test(pathname) ? `?next=${pathname}` : url.search; // team condiviso: dopo il login si torna lì
    return NextResponse.redirect(url);
  }

  if (session.academy && !academyAllowed(pathname)) {
    if (pathname.startsWith("/api/")) {
      return NextResponse.json({ error: "Il rank Accademia ha accesso solo allo Speed Tuner." }, { status: 403 });
    }
    const url = request.nextUrl.clone();
    url.pathname = "/speed-tuner";
    url.search = "";
    return NextResponse.redirect(url);
  }

  return NextResponse.next();
}

export const config = {
  // Esclude anche i file statici dentro /public (logo.jpg e futuri): senza
  // questo, il middleware li trattava come pagine protette e rimandava al
  // login chi provava a caricarli — compresa la pagina di login stessa,
  // che ci mette dentro il logo!
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\.(?:jpg|jpeg|png|gif|svg|webp|ico|woff2?)$).*)"],
};
