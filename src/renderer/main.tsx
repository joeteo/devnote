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

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
