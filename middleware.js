import { NextResponse } from "next/server";
import { verifySessionToken, SESSION_COOKIE } from "./lib/session";
import { redis } from "./lib/redis";

// Rank "Accademia" (21/12/2026, Flora): vede SOLO lo Speed Tuner. Il blocco
// sta qui, in un punto solo, e vale per ogni pagina e ogni chiamata ai dati:
// non dipende dai controlli sparsi nelle singole route.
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
];

export async function middleware(request) {
  const { pathname } = request.nextUrl;
  if (PUBLIC_PATHS.some((p) => pathname.startsWith(p)) || pathname.startsWith("/api/monsters/sync") || pathname.startsWith("/api/ingest/")) {
    return NextResponse.next();
  }

  const token = request.cookies.get(SESSION_COOKIE.name)?.value;
  const userId = token ? await verifySessionToken(token) : null;

  if (!userId) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    return NextResponse.redirect(url);
  }

  let role = null;
  try { role = (await redis.get(`user:${userId}`))?.role || null; } catch { role = null; }
  if (role === "academy" && !academyAllowed(pathname)) {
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
