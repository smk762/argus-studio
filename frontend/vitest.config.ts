import { fileURLToPath } from "node:url";
import { defineConfig } from "vitest/config";

// Unit tests for the pure logic in src/lib (wire seams, capability gates, config
// resolution) run in node: nothing there renders, and the clients read config
// through runtimeConfig(), which takes its server path when there is no
// `window`. A component test (`*.test.tsx`, #358) opts into a DOM with
// `// @vitest-environment jsdom` on its first line and renders with
// @testing-library/react, so the rest of the suite stays on node.
export default defineConfig({
  resolve: {
    alias: { "@": fileURLToPath(new URL("./src", import.meta.url)) },
  },
  test: {
    include: ["src/**/*.test.{ts,tsx}"],
    environment: "node",
  },
});
