// 화면 코드가 읽히기 전의 앱 뼈대(index.html)를 화면이 저장한 패널 폭에 맞춘다(설계서 12.2절).
// 키와 기본 폭은 shell/panel-layout.ts, 접은 오른쪽 패널 폭은 shell/App.tsx 와 같다
(() => {
  const root = document.documentElement;
  if (new URLSearchParams(location.search).get("screen") === "welcome") {
    root.dataset["screen"] = "welcome";
    return;
  }
  const savedWidth = (key, initial) => {
    const saved = Number(localStorage.getItem(key));
    return Number.isFinite(saved) && saved > 0 ? saved : initial;
  };
  const rightOpen = localStorage.getItem("devnote.rightPanelOpen") !== "false";
  root.style.setProperty("--skeleton-left", `${savedWidth("devnote.leftPanelWidth", 260)}px`);
  root.style.setProperty("--skeleton-right", `${rightOpen ? savedWidth("devnote.rightPanelWidth", 248) : 40}px`);
})();
