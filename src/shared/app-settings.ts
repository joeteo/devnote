/** 이 PC 에서만 쓰는 보기 설정. 노트 파일에는 적지 않는다(설계서 9.2). */

export type ThemeChoice = "system" | "light" | "dark";

export interface AppSettings {
  readonly theme: ThemeChoice;
  /** 본문 글꼴 이름. null 이면 번들 Pretendard. */
  readonly bodyFont: string | null;
  /** 본문 글자 크기(px). 제목도 같은 비율로 따라간다. */
  readonly bodyFontSize: number;
}

export const BODY_FONT_SIZES = [14, 15, 16, 17, 18] as const;

export const DEFAULT_APP_SETTINGS: AppSettings = { theme: "system", bodyFont: null, bodyFontSize: 15 };

/** 파일에서 읽은 값이 틀렸으면 그 항목만 기본값으로 둔다. */
export function normalizeAppSettings(value: unknown): AppSettings {
  const record = typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {};
  const theme = record["theme"] === "light" || record["theme"] === "dark" ? record["theme"] : "system";
  const font = record["bodyFont"];
  const bodyFont = typeof font === "string" && font.trim() !== "" && font.length <= 120 ? font : null;
  const size = record["bodyFontSize"];
  const bodyFontSize = (BODY_FONT_SIZES as readonly unknown[]).includes(size) ? (size as number) : DEFAULT_APP_SETTINGS.bodyFontSize;
  return { theme, bodyFont, bodyFontSize };
}
