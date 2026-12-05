import { defineConfig } from "vitest/config";
import base from "./vitest.config.js";

/** 성능 측정(설계서 6.4절). 느려서 평소 시험과 따로 돈다: npm run bench */
export default defineConfig({
  ...base,
  test: { ...base.test, include: ["bench/**/*.test.ts"], testTimeout: 600_000, hookTimeout: 600_000 },
});
