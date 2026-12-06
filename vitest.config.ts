import { resolve } from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@shared": resolve(__dirname, "src/shared"),
      "@main": resolve(__dirname, "src/main"),
    },
  },
  test: {
    include: ["tests/**/*.test.ts"],
    environment: "node",
    setupFiles: ["tests/setup-locale.ts"],
    // 내보내기가 CSS 를 글자(?raw)로 읽는다. 기본값은 CSS 를 빈 것으로 바꾼다
    css: { include: [/\.css\?raw$/] },
  },
});
