/**
 * BS-BBS Cloudflare Worker
 *
 * Routes:
 * - /ws?world=$slug  → WebSocket upgrade, routed to WorldDO
 * - /api/health      → Health check
 * - /*               → Static assets (web/dist)
 */

export { WorldDO } from "./world-do.js";

export interface Env {
  ASSETS: Fetcher;
  WORLD: DurableObjectNamespace;
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    // WebSocket upgrade → route to WorldDO
    if (url.pathname === "/ws" && request.headers.get("Upgrade") === "websocket") {
      const worldSlug = url.searchParams.get("world") ?? "lobby";
      // Sanitize slug
      const safeSlug = worldSlug.replace(/[^a-z0-9-]/g, "").slice(0, 32) || "lobby";
      const doId = env.WORLD.idFromName(safeSlug);
      const stub = env.WORLD.get(doId);
      return stub.fetch(request);
    }

    // API routes
    if (url.pathname === "/api/health") {
      return Response.json({ status: "ok", game: "bs-bbs" });
    }

    // Serve static assets (SPA fallback for /w/* and /play*)
    if (url.pathname.startsWith("/w/") || url.pathname.startsWith("/play")) {
      // Rewrite to serve play/index.html for SPA routes
      const playUrl = new URL("/play/index.html", url.origin);
      return env.ASSETS.fetch(new Request(playUrl, request));
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
