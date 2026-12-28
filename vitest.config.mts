import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

const path = (relative: string) => fileURLToPath(new URL(relative, import.meta.url));

export default defineConfig({
  test: { include: ["{src,evals}/**/*.test.{ts,tsx}"] },
  resolve: {
    alias: {
      "@": path("./src"),
      "@tests": path("./tests"),
      // The real module throws outside a React Server Components bundle.
      "server-only": path("./tests/server-only.ts"),
    },
  },
});
