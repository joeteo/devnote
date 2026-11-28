import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "pretendard/dist/web/variable/pretendardvariable.css";
import { App } from "./shell/App.js";
import "./styles/theme.css";

const container = document.getElementById("root");
if (container === null) throw new Error("#root 가 없다");

createRoot(container).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
