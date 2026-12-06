import { defineConfig } from "@playwright/test";

/** 문서용 산출물(샘플 노트, README 화면)을 실제 앱으로 만든다. 시험이 아니라 시험 묶음(npm run test:e2e)에 들지 않는다 */
export default defineConfig({
  testDir: "scripts",
  testMatch: "**/*.spec.ts",
  timeout: 120_000,
  expect: { timeout: 10_000 },
  workers: 1,
  reporter: [["list"]],
  outputDir: "test-results/docs",
});
