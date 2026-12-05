// End-to-end: the demo in every kit, driven through a real browser. `npm run e2e` starts the dev server itself;
// `npm run e2e:pages` builds the docs site's in-page demo and tests that instead.
import { defineConfig } from "@playwright/test";

const PORT = 5199;

export default defineConfig({
  testDir: "e2e",
  fullyParallel: true,
  reporter: process.env.CI ? "github" : "list",
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: "off",
    // A preinstalled Chromium can be named instead of the one `playwright install` downloads.
    launchOptions: process.env.PLAYWRIGHT_CHROMIUM ? { executablePath: process.env.PLAYWRIGHT_CHROMIUM } : {},
  },
  webServer:
    process.env.E2E_PAGES === "1"
      ? {
          command: `npx vite build --mode pages && npx vite preview --mode pages --port ${PORT} --strictPort`,
          port: PORT,
          reuseExistingServer: false,
        }
      : {
          command: `npx vite --port ${PORT} --strictPort --bypass-lock`,
          port: PORT,
          reuseExistingServer: !process.env.CI,
        },
});
