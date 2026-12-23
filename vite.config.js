// currently unused

import { defineConfig } from "vite";

export default defineConfig({
  base: "/x-to-bluesky/",
  build: {
    outDir: "docs",
    emptyOutDir: true
  }
});