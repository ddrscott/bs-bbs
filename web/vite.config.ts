import { defineConfig, type Plugin } from "vite";
import { resolve } from "path";

/** Rewrite /play to /play/ and serve play/index.html for /w/* paths */
function routingPlugin(): Plugin {
  return {
    name: "bs-bbs-routing",
    configureServer(server) {
      server.middlewares.use((req, _res, next) => {
        if (req.url === "/play") {
          req.url = "/play/";
        }
        // Serve play/index.html for /w/$slug paths (dev server)
        if (req.url && /^\/w\/[a-z0-9][a-z0-9-]{1,30}[a-z0-9]\/?(\?.*)?$/.test(req.url)) {
          req.url = "/play/index.html";
        }
        next();
      });
    },
  };
}

export default defineConfig({
  root: resolve(__dirname),
  plugins: [routingPlugin()],
  build: {
    outDir: resolve(__dirname, "dist"),
    emptyOutDir: true,
    rollupOptions: {
      input: {
        main: resolve(__dirname, "index.html"),
        play: resolve(__dirname, "play/index.html"),
      },
    },
  },
  server: {
    proxy: {
      "/ws": {
        target: "ws://localhost:3001",
        ws: true,
      },
    },
  },
});
