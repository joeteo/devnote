import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable.css";
import "@fontsource/noto-serif-kr/400.css";
import "@fontsource/noto-serif-kr/700.css";
import { App } from "./shell/App.js";
import { registerBundledFonts } from "./styles/fonts.js";
import "./styles/theme.css";

registerBundledFonts();

const container = document.getElementById("root");
if (container === null) throw new Error("#root 가 없다");

// 창 없는 내보내기(MCP 가 맡긴 일)면 앱 화면 없이 그 일만 한다
if (new URLSearchParams(window.location.search).get("job") === "export") {
  void import("./export/export-job.js").then((job) => job.runExportJob());
} else {
  createRoot(container).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
}
