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

    // SPA fallback: /w/* and /play* serve play/index.html
    if (url.pathname.startsWith("/w/") || (url.pathname.startsWith("/play") && !url.pathname.includes("."))) {
      url.pathname = "/play/index.html";
      return env.ASSETS.fetch(new Request(url.toString(), { headers: request.headers }));
    }

    return env.ASSETS.fetch(request);
  },
} satisfies ExportedHandler<Env>;
