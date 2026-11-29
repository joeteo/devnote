import { BrowserWindow, Menu, app, nativeTheme, type BrowserWindowConstructorOptions } from "electron";

/** 상단 바 높이. renderer 의 .top-bar 높이와 같다. */
export const TITLE_BAR_HEIGHT = 38;
/** 창 버튼 높이. 상단 바 아래 1px 구분선을 덮지 않게 한 줄 짧다. */
const WINDOW_BUTTONS_HEIGHT = TITLE_BAR_HEIGHT - 1;

/** theme.css 의 --panel · --text-soft · --surface 와 맞춘다. */
function chromeColors(): { readonly panel: string; readonly symbol: string; readonly surface: string } {
  return nativeTheme.shouldUseDarkColors
    ? { panel: "#1f1f23", symbol: "#d4d4d8", surface: "#18181b" }
    : { panel: "#fafafa", symbol: "#475569", surface: "#ffffff" };
}

/**
 * OS 기본 제목 표시줄과 메뉴 막대를 없애고 앱 상단 바가 제목 표시줄을 겸한다.
 * Windows·Linux 는 창 버튼만 OS 가 그 위에 덧그리고, macOS 는 신호등 버튼을 둔다.
 */
export function windowChromeOptions(): BrowserWindowConstructorOptions {
  const colors = chromeColors();
  if (process.platform === "darwin") {
    return { titleBarStyle: "hiddenInset", backgroundColor: colors.surface };
  }
  return {
    titleBarStyle: "hidden",
    titleBarOverlay: { color: colors.panel, symbolColor: colors.symbol, height: WINDOW_BUTTONS_HEIGHT },
    backgroundColor: colors.surface,
  };
}

/** 시스템 테마가 바뀌면 창 버튼 색을 따라 바꾼다. */
export function followSystemTheme(window: BrowserWindow): void {
  if (process.platform === "darwin") return;
  const update = (): void => {
    if (window.isDestroyed()) return;
    const colors = chromeColors();
    window.setTitleBarOverlay({ color: colors.panel, symbolColor: colors.symbol, height: WINDOW_BUTTONS_HEIGHT });
  };
  nativeTheme.on("updated", update);
  window.on("closed", () => nativeTheme.off("updated", update));
}

/**
 * 메뉴 막대를 두지 않는다. 명령은 앱 안(명령 팔레트, 메뉴)에서 찾는다.
 * macOS 는 복사·붙여넣기 단축키가 메뉴에 달려 있어 기본 메뉴를 남긴다.
 * 개발 빌드에서만 F12(개발자 도구)와 Ctrl+R(새로 고침)을 둔다.
 */
export function installAppMenu(window: BrowserWindow): void {
  if (process.platform !== "darwin") Menu.setApplicationMenu(null);
  if (app.isPackaged) return;

  window.webContents.on("before-input-event", (event, input) => {
    if (input.type !== "keyDown") return;
    const control = input.control || input.meta;
    if (input.key === "F12" || (control && input.shift && input.key.toLowerCase() === "i")) {
      window.webContents.toggleDevTools();
      event.preventDefault();
    } else if (control && !input.shift && input.key.toLowerCase() === "r") {
      window.webContents.reload();
      event.preventDefault();
    }
  });
}
