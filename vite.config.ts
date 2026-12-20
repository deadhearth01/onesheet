import { cloudflare } from "@cloudflare/vite-plugin";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

export default defineConfig({
  // Unit tests cover plain functions, so they run without the Workers runtime.
  plugins: process.env.VITEST ? [] : [react(), cloudflare()],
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
