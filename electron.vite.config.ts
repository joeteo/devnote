import { resolve } from "node:path";
import react from "@vitejs/plugin-react";
import { defineConfig, externalizeDepsPlugin } from "electron-vite";
import { excalidrawAssets } from "./scripts/excalidraw-assets";
import { thirdPartyNotices } from "./scripts/third-party-notices";

const licenses = thirdPartyNotices();

const sharedAlias = {
  "@shared": resolve(__dirname, "src/shared"),
  "@main": resolve(__dirname, "src/main"),
};

export default defineConfig({
  main: {
    // dependencies(파일로 읽거나 wasm 을 쓰는 것: electron-updater·subset-font·katex·글꼴)만 node_modules 째 두고
    // 나머지(mermaid·shiki·lucide·parse5·pdf-lib, devDependencies)는 쓰는 코드만 묶는다(설계서 12.2절)
    plugins: [externalizeDepsPlugin(), licenses.main],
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
    plugins: [react(), excalidrawAssets(), licenses.renderer],
    resolve: { alias: sharedAlias },
    build: {
      rollupOptions: { input: resolve(__dirname, "src/renderer/index.html") },
    },
  },
});
