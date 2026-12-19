import { NextResponse, type NextRequest } from "next/server";

/**
 * Stamp every incoming request with an `X-Request-Id` so logs, downstream
 * calls and client errors can be correlated. If the caller supplied one we
 * reuse it (useful behind a load balancer or when a frontend wants to tie a
 * UI session to a back-end log line).
 *
 * The middleware runtime is an edge runtime — don't import node-only code
 * here (logger uses AsyncLocalStorage and stays in route handlers).
 */
export function middleware(req: NextRequest) {
  const incoming = req.headers.get("x-request-id");
  const rid = incoming && /^[-\w]{6,64}$/.test(incoming) ? incoming : crypto.randomUUID();

  const forwarded = new Headers(req.headers);
  forwarded.set("x-request-id", rid);

  const res = NextResponse.next({ request: { headers: forwarded } });
  res.headers.set("x-request-id", rid);
  return res;
}

export const config = {
  // Skip static assets and the Next.js internal routes.
  matcher: ["/((?!_next/static|_next/image|favicon.ico|widget.js).*)"],
};
