import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "path";

// Component tests only. tests/*.test.mjs stays on `node --test` — it is
// pure-logic, has no DOM and predates this runner, so `include` is
// pinned to tests-ui/ rather than left on vitest's default glob, which
// would swallow those .mjs files and run them twice.
export default defineConfig({
  resolve: {
    alias: [{ find: "@", replacement: path.resolve(__dirname, "./src") }],
  },
  define: { __DEV__: JSON.stringify(true) },
  plugins: [react()],
  test: {
    include: ["tests-ui/**/*.test.{js,jsx}"],
    environment: "jsdom",
    globals: false,
    setupFiles: ["./tests-ui/setup.js"],
    restoreMocks: true,
  },
});
