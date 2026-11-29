import { create } from "zustand";
import { DEFAULT_APP_SETTINGS, type AppSettings } from "@shared/app-settings.js";
import { reportError } from "./notice-store.js";

interface SettingsState {
  readonly settings: AppSettings;
  load(): Promise<void>;
  update(patch: Partial<AppSettings>): Promise<void>;
}

/** CSS 글꼴 이름. 따옴표를 막아 다른 선언으로 새지 않게 한다. */
function quoteFamily(name: string): string {
  return `"${name.replace(/["\\]/g, "")}"`;
}

/** 본문 글꼴·크기를 문서 전체 CSS 변수로. 테마는 main 이 nativeTheme 로 바꾸고 CSS 가 prefers-color-scheme 으로 따른다. */
function apply(settings: AppSettings): void {
  const root = document.documentElement.style;
  if (settings.bodyFont === null) root.removeProperty("--font-reading");
  else root.setProperty("--font-reading", `${quoteFamily(settings.bodyFont)}, var(--font-body)`);
  root.setProperty("--body-size", `${settings.bodyFontSize}px`);
}

export const useSettingsStore = create<SettingsState>()((set, get) => ({
  settings: DEFAULT_APP_SETTINGS,
  async load() {
    const settings = await window.devnote.app.settings();
    apply(settings);
    set({ settings });
  },
  async update(patch) {
    const previous = get().settings;
    const optimistic = { ...previous, ...patch };
    apply(optimistic);
    set({ settings: optimistic });
    try {
      const saved = await window.devnote.app.updateSettings(patch);
      apply(saved);
      set({ settings: saved });
    } catch (cause) {
      apply(previous);
      set({ settings: previous });
      reportError("설정을 저장하지 못했습니다", cause);
    }
  },
}));
