import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    // Prototype only: the round-trip test reads a2ui-surface-schema from a sibling checkout until it is on npm.
    alias: {
      "@jwcarman/a2ui-surface-schema": fileURLToPath(new URL("../a2ui-surface-schema/src/index.ts", import.meta.url)),
    },
  },
  test: {
    include: ["test/**/*.test.ts"],
    coverage: { provider: "v8", reporter: ["lcov", "text-summary"], include: ["src/**/*.ts"] },
  },
});
