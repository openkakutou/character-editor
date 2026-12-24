import { defineConfig } from "vite";
import { configDefaults } from "vitest/config";

export default defineConfig({
  base: "./",
  test: {
    environment: "jsdom",
    // The tests of `src/main.test.ts` build the whole app and load a character
    // through the real WASM module: 5 s (the default) is passed on a machine
    // shared with other builds (load average over 20), and the suite fails on
    // a test that passes alone. A real hang still fails, 30 s later.
    testTimeout: 30_000,
    // tests/visual/**/*.visual.spec.ts are Playwright specs (npm run
    // test:visual), not Vitest ones -- excluded here so `npm test` doesn't
    // try to run them under jsdom, where their `@playwright/test` `page`
    // fixture doesn't exist. Mirrors `web-ui-kit`'s and every sibling app's
    // own identical exclusion.
    exclude: [...configDefaults.exclude, "tests/visual/**", "tests/e2e/**"],
  },
});
