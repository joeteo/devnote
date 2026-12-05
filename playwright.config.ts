import { defineConfig } from "@playwright/test";

/** 실제 Electron 앱을 띄워 사용자 조작대로 확인한다. 먼저 electron-vite build 가 필요하다(npm run test:e2e). */
export default defineConfig({
  testDir: "tests/e2e",
  testMatch: "**/*.spec.ts",
  timeout: 30_000,
  expect: { timeout: 5_000 },
  workers: 1,
  // CI 에서는 한 번 다시 해 본다. 다시 해서 통과한 시험은 결과에 flaky 로 따로 남는다. 로컬은 다시 하지 않아 가끔 나는 실패도 그대로 보인다
  retries: process.env["CI"] === undefined ? 0 : 1,
  reporter: [["list"]],
  use: { trace: "retain-on-failure" },
  outputDir: "test-results",
});
