import { defineConfig } from "@playwright/test";

/** 실제 Electron 앱을 띄워 사용자 조작대로 확인한다. 먼저 electron-vite build 가 필요하다(npm run test:e2e). */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  workers: 1,
  reporter: [["list"]],
  use: { trace: "retain-on-failure" },
  outputDir: "test-results",
});
