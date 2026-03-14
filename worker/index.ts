/**
 * BS-BBS Cloudflare Worker
 *
 * Routes:
 * - /ws?world=$slug  → WebSocket upgrade, routed to WorldDO
 * - /api/health      → Health check
 * - /api/auth/*      → Auth routes (auth.ljs.app integration)
 * - /*               → Static assets (web/dist)
 */

export { WorldDO } from "./world-do.js";
import { verifySessionToken, getCookie, getOrigin } from "./auth.js";

export interface Env {
  ASSETS: Fetcher;
  WORLD: DurableObjectNamespace;
  JWT_SECRET: string;
  DEV_ORIGIN?: string;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket upgrade → route to WorldDO
    if (url.pathname === "/ws" && request.headers.get("Upgrade") === "websocket") {
      const worldSlug = url.searchParams.get("world") ?? "lobby";
      const safeSlug = worldSlug.replace(/[^a-z0-9-]/g, "").slice(0, 32) || "lobby";
      const doId = env.WORLD.idFromName(safeSlug);
      const stub = env.WORLD.get(doId);
      return stub.fetch(request);
    }

    // API routes
    if (url.pathname.startsWith("/api/")) {
      return handleApi(request, url, env);
    }

    // SPA fallback: /w/* and /play* serve play/index.html
    if (url.pathname.startsWith("/w/") || (url.pathname.startsWith("/play") && !url.pathname.includes("."))) {
      url.pathname = "/play/index.html";
      return env.ASSETS.fetch(new Request(url.toString(), { headers: request.headers }));
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;

async function handleApi(request: Request, url: URL, env: Env): Promise<Response> {
  // Health check
  if (url.pathname === "/api/health") {
    return Response.json({ status: "ok", game: "bs-bbs" });
  }

  // Auth callback: receives token from auth.ljs.app, sets session cookie
  if (url.pathname === "/api/auth/callback" && request.method === "GET") {
    const token = url.searchParams.get("token");
    const returnTo = url.searchParams.get("returnTo") || "/";

    if (!token) {
      return Response.json({ error: "missing_token" }, { status: 400 });
    }

    const user = await verifySessionToken(token, env.JWT_SECRET);
    if (!user) {
      return Response.json({ error: "invalid_token" }, { status: 401 });
    }

    const host = request.headers.get("host") || "";
    const isLocalhost = host.startsWith("localhost") || host.startsWith("127.0.0.1");

    const cookieFlags = [
      `session=${encodeURIComponent(token)}`,
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      `Max-Age=${30 * 24 * 60 * 60}`,
    ];
    if (!isLocalhost) cookieFlags.push("Secure");

    return new Response(null, {
      status: 302,
      headers: {
        Location: returnTo,
        "Set-Cookie": cookieFlags.join("; "),
      },
    });
  }

  // Auth me: returns current user info from session cookie
  if (url.pathname === "/api/auth/me" && request.method === "GET") {
    const token = getCookie(request, "session");
    if (!token) {
      return Response.json({ authenticated: false });
    }

    const user = await verifySessionToken(token, env.JWT_SECRET);
    if (!user) {
      return Response.json({ authenticated: false });
    }

    return Response.json({
      authenticated: true,
      email: user.email,
      userId: user.userId,
    });
  }

  // Auth login: redirect to auth.ljs.app
  if (url.pathname === "/api/auth/login" && request.method === "GET") {
    const returnTo = url.searchParams.get("returnTo") || "/";
    const origin = getOrigin(request, env.DEV_ORIGIN);

    const callbackUrl = new URL("/api/auth/callback", origin);
    callbackUrl.searchParams.set("returnTo", returnTo);

    const authUrl = new URL("/login", "https://auth.ljs.app");
    authUrl.searchParams.set("returnTo", callbackUrl.toString());

    return new Response(null, {
      status: 302,
      headers: { Location: authUrl.toString() },
    });
  }

  // Auth logout: clear session cookie
  if (url.pathname === "/api/auth/logout" && request.method === "POST") {
    const host = request.headers.get("host") || "";
    const isLocalhost = host.startsWith("localhost") || host.startsWith("127.0.0.1");

    const cookieFlags = [
      "session=",
      "Path=/",
      "HttpOnly",
      "SameSite=Lax",
      "Max-Age=0",
    ];
    if (!isLocalhost) cookieFlags.push("Secure");

    return Response.json(
      { ok: true },
      { headers: { "Set-Cookie": cookieFlags.join("; ") } },
    );
  }

  return Response.json({ error: "not found" }, { status: 404 });
}
