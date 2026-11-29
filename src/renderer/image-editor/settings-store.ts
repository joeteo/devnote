import { DEFAULT_SETTINGS, type ToolId, type ToolSettings } from "./tools.js";

/** 도구별 설정을 앱을 다시 켜도 기억한다. 사각형의 빨강과 텍스트의 파랑이 서로를 덮지 않는다. */

const STORAGE_KEY = "devnote:image-tool-settings";

export type SettingsByTool = Readonly<Record<ToolId, ToolSettings>>;

export function loadToolSettings(): SettingsByTool {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Partial<Record<ToolId, Partial<ToolSettings>>>;
    return Object.fromEntries(
      Object.entries(DEFAULT_SETTINGS).map(([tool, defaults]) => [tool, { ...defaults, ...saved[tool as ToolId] }]),
    ) as SettingsByTool;
  } catch {
    return DEFAULT_SETTINGS;
  }
}

export function saveToolSettings(settings: SettingsByTool): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(settings));
}
