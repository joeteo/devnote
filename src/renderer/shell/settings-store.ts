import { create } from "zustand";
import { DEFAULT_APP_SETTINGS, DEFAULT_APPEARANCE, HEADING_GAPS, LINE_HEIGHTS, type AppSettings, type VaultAppearance } from "@shared/app-settings.js";
import { setDrawingFont } from "../styles/fonts.js";
import { shellText } from "./messages/index.js";
import { reportError } from "./notice-store.js";
import { reloadIfLanguageChanged } from "./language.js";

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

/**
 * 본문 글꼴·크기·줄 간격과 본문 확대를 문서 전체 CSS 변수로. 고른 글꼴이 없는 PC 에서는 뒤의 Pretendard 가 받는다.
 * 본문 확대는 글자 크기(--body-size)와 노트 폭(--body-zoom)을 함께 키운다. CSS zoom 은 편집기 좌표를 어긋나게 해서 쓰지 않는다
 */
function applyReading(appearance: VaultAppearance, bodyZoom: number): void {
  const root = document.documentElement.style;
  if (appearance.bodyFont === null) root.removeProperty("--font-reading");
  else root.setProperty("--font-reading", `${quoteFamily(appearance.bodyFont)}, var(--font-body)`);
  root.setProperty("--body-size", `${(appearance.bodyFontSize * bodyZoom) / 100}px`);
  root.setProperty("--body-zoom", String(bodyZoom / 100));
  root.setProperty("--line-height", String(LINE_HEIGHTS[appearance.lineSpacing]));
  root.setProperty("--heading-gap", String(HEADING_GAPS[appearance.headingSpacing]));
  setDrawingFont(appearance.bodyFont);
}

/** 다른 창(설정 창·노트 창)이 설정을 바꾸면 다시 읽어 이 창에 적용한다. 언어가 바뀌었으면 저장을 거쳐 창을 다시 읽는다 */
export function followSettingsChanges(): () => void {
  return window.devnote.app.onSettingsChanged(() => {
    void useSettingsStore
      .getState()
      .load()
      .then(() => reloadIfLanguageChanged(useSettingsStore.getState().app.language));
  });
}

/** 테마는 main 이 nativeTheme 로 바꾸고 CSS 가 prefers-color-scheme 으로 따른다. */
export const useSettingsStore = create<SettingsState>()((set, get) => ({
  app: DEFAULT_APP_SETTINGS,
  appearance: DEFAULT_APPEARANCE,
  loaded: false,
  async load() {
    const [app, appearance] = await Promise.all([window.devnote.app.settings(), window.devnote.vault.appearance()]);
    applyReading(appearance, app.bodyZoom);
    set({ app, appearance, loaded: true });
  },
  async updateApp(patch) {
    const previous = get().app;
    const optimistic = { ...previous, ...patch };
    applyReading(get().appearance, optimistic.bodyZoom);
    set({ app: optimistic });
    try {
      const saved = await window.devnote.app.updateSettings(patch);
      applyReading(get().appearance, saved.bodyZoom);
      set({ app: saved });
    } catch (cause) {
      applyReading(get().appearance, previous.bodyZoom);
      set({ app: previous });
      reportError(shellText().couldNotSaveSettings, cause);
    }
  },
  async updateAppearance(patch) {
    const previous = get().appearance;
    const optimistic = { ...previous, ...patch };
    applyReading(optimistic, get().app.bodyZoom);
    set({ appearance: optimistic });
    try {
      const saved = await window.devnote.vault.updateAppearance(patch);
      applyReading(saved, get().app.bodyZoom);
      set({ appearance: saved });
    } catch (cause) {
      applyReading(previous, get().app.bodyZoom);
      set({ appearance: previous });
      reportError(shellText().couldNotSaveSettings, cause);
    }
  },
}));
