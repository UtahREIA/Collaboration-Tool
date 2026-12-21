import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

const PUBLIC_PATHS = ["/login", "/signup", "/reset"];

/**
 * Refreshes the Supabase session cookie and redirects signed-out users to /login.
 * Fails closed: on any error (missing env, Supabase outage) the visitor is treated as
 * signed-out, so public pages render and protected pages redirect. Never throws.
 */
export async function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isPublic = PUBLIC_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

  // Public pages (login / signup / reset) need no session, so skip Supabase
  // entirely — don't pay an auth round-trip to render them. This is a big
  // latency win: these pages no longer wait on the auth server at all.
  if (isPublic) return NextResponse.next({ request });

  let response = NextResponse.next({ request });
  let authed = false;
  try {
    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const supabaseKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
    if (!supabaseUrl || !supabaseKey) throw new Error("Supabase env not configured");

    const supabase = createServerClient(supabaseUrl, supabaseKey, {
      cookies: {
        getAll: () => request.cookies.getAll(),
        setAll: (toSet) => {
          toSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          toSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    });

    // getClaims() cryptographically verifies the JWT locally against the
    // project's asymmetric signing key (cached JWKS) — no per-request round-trip
    // to the auth server, unlike getUser(). It still refreshes an about-to-expire
    // session first (writing refreshed cookies via setAll above). This is the
    // main per-click latency win.
    const { data } = await supabase.auth.getClaims();
    authed = !!data?.claims?.sub;
  } catch {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    return NextResponse.redirect(url);
  }

  if (!authed) {
    const url = request.nextUrl.clone();
    url.pathname = "/login";
    url.search = "";
    const redirect = NextResponse.redirect(url);
    response.cookies.getAll().forEach((c) => redirect.cookies.set(c));
    return redirect;
  }
  return response;
}

// Must stay an inline literal (Next statically analyzes it). `\\.` = literal dot before the extension.
// `api` is excluded: API routes authenticate themselves (bearer / shared-secret, constant-time) and are
// called by machines with no session cookie — they must NOT be redirected to /login by this middleware.
export const config = {
  matcher: ["/((?!api|_next/static|_next/image|favicon.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp|ico)$).*)"],
};
