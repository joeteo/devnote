import { BrowserWindow, Menu, app, nativeTheme, type BrowserWindowConstructorOptions } from "electron";
import { activeLocale } from "@shared/i18n/index.js";
import { appSettings, onAppSettingsChanged } from "@main/app-settings.js";
import { appText } from "@main/messages/index.js";

/** 상단 바 높이. renderer 의 .top-bar 높이와 같다. */
export const TITLE_BAR_HEIGHT = 38;
/** 창 버튼 높이. 상단 바 아래 1px 구분선을 덮지 않게 한 줄 짧다. */
const WINDOW_BUTTONS_HEIGHT = TITLE_BAR_HEIGHT - 1;

/** 앱 전체 배율(설정의 appZoom) */
const appZoomFactor = (): number => appSettings().appZoom / 100;

/** 창 버튼 높이. 상단 바가 앱 배율로 커지므로 따라 키운다 */
const windowButtonsHeight = (): number => Math.round(WINDOW_BUTTONS_HEIGHT * appZoomFactor());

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
    // 신호등을 상단 바 세로 가운데에 둔다(macOS 26 에서 원 가운데가 상단 바 가운데 18.5px 에 오는 값을 캡처로 쟀다).
    // 상단 바는 그 자리만큼 왼쪽을 비운다(shell.css 의 [data-platform="mac"])
    return { titleBarStyle: "hiddenInset", trafficLightPosition: { x: 14, y: 12 }, backgroundColor: colors.surface };
  }
  return {
    titleBarStyle: "hidden",
    titleBarOverlay: { color: colors.panel, symbolColor: colors.symbol, height: windowButtonsHeight() },
    backgroundColor: colors.surface,
  };
}

/** 시스템 테마가 바뀌면 창 버튼 색을 따라 바꾼다. */
export function followSystemTheme(window: BrowserWindow): void {
  if (process.platform === "darwin") return;
  const update = (): void => {
    if (window.isDestroyed()) return;
    const colors = chromeColors();
    window.setTitleBarOverlay({ color: colors.panel, symbolColor: colors.symbol, height: windowButtonsHeight() });
  };
  nativeTheme.on("updated", update);
  window.on("closed", () => nativeTheme.off("updated", update));
}

/** 앱 전체 확대(설계서 9절). 창 배율을 설정값에 맞추고, OS 가 그리는 창 버튼·신호등을 커진 상단 바에 맞춘다 */
export function followAppZoom(window: BrowserWindow): void {
  let applied = 0;
  const apply = (): void => {
    if (window.isDestroyed()) return;
    const factor = appZoomFactor();
    window.webContents.setZoomFactor(factor);
    if (factor === applied) return;
    applied = factor;
    if (process.platform === "darwin") {
      window.setWindowButtonPosition({ x: 14, y: Math.round(12 + (TITLE_BAR_HEIGHT * (factor - 1)) / 2) });
    } else {
      const colors = chromeColors();
      window.setTitleBarOverlay({ color: colors.panel, symbolColor: colors.symbol, height: windowButtonsHeight() });
    }
  };
  window.webContents.on("did-finish-load", apply);
  const stop = onAppSettingsChanged(apply);
  window.on("closed", stop);
  apply();
}

/**
 * macOS 메뉴. 복사·붙여넣기 같은 편집 단축키가 메뉴에 달려 있어(메뉴가 없으면 키가 듣지 않는다) 앱·편집·창 메뉴만 둔다.
 * 서식 없이 붙여넣기는 다른 OS 의 Ctrl+Shift+V 와 같은 Cmd+Shift+V 로 단다(macOS 기본은 Cmd+Option+Shift+V)
 */
function macMenu(): Menu {
  const text = appText();
  return Menu.buildFromTemplate([
    { role: "appMenu" },
    {
      label: text.editMenu,
      submenu: [
        { role: "undo", label: text.undo },
        { role: "redo", label: text.redo },
        { type: "separator" },
        { role: "cut", label: text.cut },
        { role: "copy", label: text.copy },
        { role: "paste", label: text.paste },
        { role: "pasteAndMatchStyle", label: text.pasteAsPlainText, accelerator: "Cmd+Shift+V" },
        { role: "selectAll", label: text.selectAll },
      ],
    },
    { role: "windowMenu" },
  ]);
}

/** 메뉴 막대를 두지 않는다. 명령은 앱 안(명령 팔레트, 메뉴)에서 찾는다. macOS 는 편집 메뉴만 둔다(macMenu) */
function setAppMenu(): void {
  Menu.setApplicationMenu(process.platform === "darwin" ? macMenu() : null);
}

let stopFollowingLocale: (() => void) | null = null;

/** macOS 메뉴는 main 이 글자를 그리므로 화면 언어가 바뀌면 다시 만든다. 창을 다시 만들어도 한 번만 듣는다 */
function followLocaleInMenu(): void {
  stopFollowingLocale?.();
  let builtFor = activeLocale();
  stopFollowingLocale = onAppSettingsChanged(() => {
    if (activeLocale() === builtFor) return;
    builtFor = activeLocale();
    setAppMenu();
  });
}

/** 앱 메뉴를 단다. 개발 빌드에서만 F12(개발자 도구)와 Ctrl+R(새로 고침)을 둔다 */
export function installAppMenu(window: BrowserWindow): void {
  setAppMenu();
  followLocaleInMenu();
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
