import { create } from "zustand";
import { DEFAULT_APP_SETTINGS, DEFAULT_APPEARANCE, type AppSettings, type VaultAppearance } from "@shared/app-settings.js";
import { setDrawingFont } from "../styles/fonts.js";
import { shellText } from "./messages/index.js";
import { reportError } from "./notice-store.js";

interface SettingsState {
  /** 이 PC 의 설정(테마·연 Vault) */
  readonly app: AppSettings;
  /** Vault 의 보기 설정(본문 글꼴·크기) */
  readonly appearance: VaultAppearance;
  /** 파일에서 읽어 왔다. 그 전에는 기본값이다. */
  readonly loaded: boolean;
  load(): Promise<void>;
  updateApp(patch: Partial<AppSettings>): Promise<void>;
  updateAppearance(patch: Partial<VaultAppearance>): Promise<void>;
}

/** CSS 글꼴 이름. 따옴표를 막아 다른 선언으로 새지 않게 한다. */
function quoteFamily(name: string): string {
  return `"${name.replace(/["\\]/g, "")}"`;
}

/** 본문 글꼴·크기·줄 간격을 문서 전체 CSS 변수로. 고른 글꼴이 없는 PC 에서는 뒤의 Pretendard 가 받는다. */
function applyAppearance(appearance: VaultAppearance): void {
  const root = document.documentElement.style;
  if (appearance.bodyFont === null) root.removeProperty("--font-reading");
  else root.setProperty("--font-reading", `${quoteFamily(appearance.bodyFont)}, var(--font-body)`);
  root.setProperty("--body-size", `${appearance.bodyFontSize}px`);
  root.setProperty("--line-spacing", String(appearance.lineSpacing / 100));
  setDrawingFont(appearance.bodyFont);
}

/** 테마는 main 이 nativeTheme 로 바꾸고 CSS 가 prefers-color-scheme 으로 따른다. */
export const useSettingsStore = create<SettingsState>()((set, get) => ({
  app: DEFAULT_APP_SETTINGS,
  appearance: DEFAULT_APPEARANCE,
  loaded: false,
  async load() {
    const [app, appearance] = await Promise.all([window.devnote.app.settings(), window.devnote.vault.appearance()]);
    applyAppearance(appearance);
    set({ app, appearance, loaded: true });
  },
  async updateApp(patch) {
    const previous = get().app;
    set({ app: { ...previous, ...patch } });
    try {
      set({ app: await window.devnote.app.updateSettings(patch) });
    } catch (cause) {
      set({ app: previous });
      reportError(shellText().couldNotSaveSettings, cause);
    }
  },
  async updateAppearance(patch) {
    const previous = get().appearance;
    const optimistic = { ...previous, ...patch };
    applyAppearance(optimistic);
    set({ appearance: optimistic });
    try {
      const saved = await window.devnote.vault.updateAppearance(patch);
      applyAppearance(saved);
      set({ appearance: saved });
    } catch (cause) {
      applyAppearance(previous);
      set({ appearance: previous });
      reportError(shellText().couldNotSaveSettings, cause);
    }
  },
}));
