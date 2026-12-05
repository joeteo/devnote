import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable.css";
import "@fontsource/noto-serif-kr/400.css";
import "@fontsource/noto-serif-kr/700.css";
import { App } from "./shell/App.js";
import { WelcomeScreen } from "./shell/WelcomeScreen.js";
import { registerBundledFonts } from "./styles/fonts.js";
import "./styles/theme.css";

registerBundledFonts();

const container = document.getElementById("root");
if (container === null) throw new Error("#root 가 없다");

// 창 없는 내보내기(MCP 가 맡긴 일)면 앱 화면 없이 그 일만 한다
if (new URLSearchParams(window.location.search).get("job") === "export") {
  void import("./export/export-job.js").then((job) => job.runExportJob());
} else {
  // 열 Vault 가 없으면(첫 실행, 지난번 Vault 를 찾지 못함) 첫 화면에서 고른다
  void window.devnote.app.startup().then((state) => {
    createRoot(container).render(<StrictMode>{state.kind === "ready" ? <App /> : <WelcomeScreen state={state} />}</StrictMode>);
  });
}
