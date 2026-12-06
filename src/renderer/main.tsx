import "./locale.js";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable.css";
import { App } from "./shell/App.js";
import { WelcomeScreen } from "./shell/WelcomeScreen.js";
import { registerBundledFonts } from "./styles/fonts.js";
import { IS_MAC } from "./ui/platform.js";
import "./styles/theme.css";

registerBundledFonts();
// OS 마다 다른 창 모양(macOS 신호등 자리 등)을 CSS 가 고른다
document.documentElement.dataset["platform"] = IS_MAC ? "mac" : "pc";

const container = document.getElementById("root");
if (container === null) throw new Error("Missing #root element");

// 창 없는 내보내기(MCP 가 맡긴 일)면 앱 화면 없이 그 일만 한다
if (new URLSearchParams(window.location.search).get("job") === "export") {
  void import("./export/export-job.js").then((job) => job.runExportJob());
} else {
  // 열 Vault 가 없으면(첫 실행, 지난번 Vault 를 찾지 못함) 첫 화면에서 고른다
  void window.devnote.app.startup().then((state) => {
    createRoot(container).render(<StrictMode>{state.kind === "ready" ? <App /> : <WelcomeScreen state={state} />}</StrictMode>);
  });
}
