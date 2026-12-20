import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig, type Plugin } from "vite";

/** Cloudflare runs the timer on the live site. This does the same job while developing. */
function localTimer(): Plugin {
  return {
    name: "local-timer",
    configureServer(server) {
      const timer = setInterval(() => {
        const address = server.resolvedUrls?.local[0];
        if (address) fetch(new URL("/cdn-cgi/handler/scheduled", address)).catch(() => undefined);
      }, 120_000);
      server.httpServer?.on("close", () => clearInterval(timer));
    },
  };
}

export default defineConfig({
  // Unit tests cover plain functions, so they run without the Workers runtime.
  plugins: process.env.VITEST ? [] : [react(), cloudflare(), localTimer()],
  environments: {
    client: {
      build: {
        rolldownOptions: {
          input: { studio: "index.html", backdrop: "src/release/backdrop.ts" },
          // Release pages are built on the server, so they need a file name that never changes.
          output: { entryFileNames: ({ name }) => (name === "backdrop" ? "assets/backdrop.js" : "assets/[name]-[hash].js") },
        },
      },
    },
  },
});
