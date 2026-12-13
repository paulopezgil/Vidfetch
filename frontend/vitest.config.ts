import { defineConfig } from "vitest/config";

/**
 * Unit-test runner, kept apart from `vite.config.ts` on purpose: that config
 * imports `node:fs` and installs the service-worker precache plugin, which a
 * unit run must never execute. The modules under test are pure, so the Node
 * environment is enough — no DOM shim. Component wiring is checked by rendering
 * to static markup with `react-dom/server`, which needs no DOM either.
 */
export default defineConfig({
  test: {
    environment: "node",
    include: ["src/**/*.test.ts", "src/**/*.test.tsx"],
  },
});
