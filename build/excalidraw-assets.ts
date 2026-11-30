import { cpSync, existsSync, readdirSync } from "node:fs";
import { join } from "node:path";
import type { Plugin } from "vite";

/**
 * 이미지 편집 엔진(Excalidraw)의 글꼴을 앱에 넣는다. 엔진은 기본으로 CDN 에서 글꼴을 받으려 하는데,
 * 앱은 네트워크를 쓰지 않으므로(설계서 2절) 같은 파일을 renderer/public/excalidraw-assets/ 에 복사해 앱과 함께 둔다.
 * 개발 서버와 빌드가 public 을 그대로 내보낸다. 복사본은 git 에 넣지 않는다(.gitignore).
 * 중국어 글꼴(Xiaolai, 13MB)은 넣지 않는다. 한글은 시스템 고딕으로 그린다.
 */
const ROOT = process.cwd();
const SOURCE = join(ROOT, "node_modules", "@excalidraw", "excalidraw", "dist", "prod", "fonts");
const TARGET = join(ROOT, "src", "renderer", "public", "excalidraw-assets", "fonts");
const SKIP = new Set(["Xiaolai"]);

export function excalidrawAssets(): Plugin {
  return {
    name: "devnote-excalidraw-assets",
    buildStart() {
      for (const family of readdirSync(SOURCE)) {
        if (SKIP.has(family) || existsSync(join(TARGET, family))) continue;
        cpSync(join(SOURCE, family), join(TARGET, family), { recursive: true });
      }
    },
  };
}
