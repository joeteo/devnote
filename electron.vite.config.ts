import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import { excalidrawAssets } from "./scripts/excalidraw-assets";
import { thirdPartyNotices } from "./scripts/third-party-notices";

const sharedAlias = {
  "@shared": resolve(__dirname, "src/shared"),
  "@main": resolve(__dirname, "src/main"),
};

export default defineConfig({
  main: {
    // dompurify 는 mermaid 의 의존성이다. MCP 의 다이어그램 검사가 mermaid 와 같은 것을 고치도록 묶지 않는다
    plugins: [externalizeDepsPlugin({ include: ["dompurify"] })],
    resolve: { alias: sharedAlias },
    // mcp: Claude Code 가 띄우는 MCP 서버(같은 실행 파일을 Node 모드로). 앱과 같은 main 코드(Vault·검색)를 쓴다
    // uninstall: Windows 제거 프로그램이 Node 모드로 부르는 Claude Code 정리
    build: {
      lib: {
        entry: {
          index: resolve(__dirname, "src/main/index.ts"),
          mcp: resolve(__dirname, "src/mcp/index.ts"),
          uninstall: resolve(__dirname, "src/main/claude-code/uninstall-cleanup.ts"),
        },
      },
    },
  },
  preload: {
    plugins: [externalizeDepsPlugin()],
    resolve: { alias: sharedAlias },
    build: { lib: { entry: resolve(__dirname, "src/preload/index.ts") } },
  },
  renderer: {
    root: resolve(__dirname, "src/renderer"),
    plugins: [react(), excalidrawAssets(), thirdPartyNotices()],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: { input: resolve(__dirname, "src/renderer/index.html") },
    },
  },
});
