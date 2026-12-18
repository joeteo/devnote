/**
 * 설정. 이 PC 에만 해당하는 것(테마, 연 Vault)은 앱 설정 파일에,
 * 노트의 모습에 해당하는 것(본문 글꼴·크기)은 Vault 의 vault.json 에 둔다 — Vault 를 옮기면 따라간다.
 */

import { isLocale, type Locale } from "./i18n/locales.js";
import { PDF_MARGINS_LIST, type PdfMargin } from "./export.js";

export type ThemeChoice = "system" | "light" | "dark";

/** 이 PC 의 설정. 사용자 프로필 폴더의 settings.json. */
export interface AppSettings {
  readonly theme: ThemeChoice;
  /** 연 Vault 폴더. null 이면 기본 위치. */
  readonly vaultPath: string | null;
  /** Vault 폴더 → 마지막으로 열려 있던 노트 ID. 앱을 열면 그 노트를 다시 연다. */
  readonly lastNoteByVault: Readonly<Record<string, string>>;
  /** 마지막으로 내보낸 폴더. 다음 내보내기의 저장 창이 여기서 열린다. null 이면 바탕화면 */
  readonly exportFolder: string | null;
  /** 노트 하나를 지울 때도 묻는다. 여러 항목·노트가 든 폴더는 이것과 관계없이 늘 묻는다(설계서 7.3절) */
  readonly confirmSingleDelete: boolean;
  /** 새 판을 스스로 확인해 받아 둔다. 끄면 정보 화면의 [업데이트 확인] 으로만 확인한다(설계서 13절) */
  readonly autoUpdate: boolean;
  /** 화면 언어. null 이면 아직 고르지 않았다 — 설치 창에서 고른 언어나 OS 언어를 쓴다(main/locale.ts) */
  readonly language: Locale | null;
  /** 지난번에 실행한 버전. 업데이트 뒤 첫 실행을 알아본다(설계서 13.1절). 0.2.2 까지는 적지 않았다 */
  readonly lastRunVersion: string | null;
  /** 업데이트 뒤 첫 실행에 오른쪽 패널에 새 기능을 보인다 */
  readonly showWhatsNew: boolean;
  /** AI 도구가 DevNote 를 써서 끌 때 설치를 미룬 판(Windows, 설계서 13절). 그 판 이상이 깔리면 지운다 */
  readonly updateDeferredVersion: string | null;
  /** 앱 전체 확대 배율(%). Ctrl+= / Ctrl+- */
  readonly appZoom: number;
  /** 노트 본문 확대 배율(%). 본문 위 Ctrl+휠 */
  readonly bodyZoom: number;
  /** 페이지 여백. PDF 내보내기와 페이지 구분 표시가 함께 쓴다 */
  readonly pdfMargin: PdfMargin;
  /** 툴바 기호 창의 내 기호(보이는 순서) */
  readonly symbols: readonly string[];
  /** 설정 창을 마지막으로 닫을 때의 자리와 크기. null 이면 노트 창 가운데 */
  readonly settingsWindowBounds: WindowBounds | null;
}

export interface WindowBounds {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

function normalizeBounds(value: unknown): WindowBounds | null {
  const record = asRecord(value);
  const [x, y, width, height] = [record["x"], record["y"], record["width"], record["height"]];
  if (![x, y, width, height].every((part) => typeof part === "number" && Number.isFinite(part))) return null;
  if ((width as number) < 200 || (height as number) < 200) return null;
  return { x: Math.round(x as number), y: Math.round(y as number), width: Math.round(width as number), height: Math.round(height as number) };
}

/** Vault 의 보기 설정. vault.json 의 appearance. */
export interface VaultAppearance {
  /** 본문 글꼴 이름. null 이면 Pretendard. 그 글꼴이 없는 PC 에서는 Pretendard 로 보인다. */
  readonly bodyFont: string | null;
  /** 본문 글자 크기(px). 제목도 같은 비율로 따라간다. */
  readonly bodyFontSize: number;
  /** 본문 줄 간격 단계 */
  readonly lineSpacing: SpacingStep;
  /** 제목 1·2·3 위 여백 단계 */
  readonly headingSpacing: SpacingStep;
}

export const BODY_FONT_SIZES = [14, 15, 16, 17, 18] as const;

export type SpacingStep = "extraNarrow" | "narrow" | "normal" | "wide" | "extraWide";
export const SPACING_STEPS: readonly SpacingStep[] = ["extraNarrow", "narrow", "normal", "wide", "extraWide"];
/** 줄 높이(본문 크기의 배수) */
export const LINE_HEIGHTS: Readonly<Record<SpacingStep, number>> = { extraNarrow: 1.4, narrow: 1.55, normal: 1.75, wide: 1.95, extraWide: 2.2 };
/** 제목 위 여백에 곱하는 배율 */
export const HEADING_GAPS: Readonly<Record<SpacingStep, number>> = { extraNarrow: 0.5, narrow: 0.75, normal: 1, wide: 1.3, extraWide: 1.6 };


/** 처음에 넣어 두는 내 기호. 사용자가 지우고 더한다 */
export const DEFAULT_SYMBOLS: readonly string[] = ["→", "←", "↔", "↑", "↓", "±", "≈", "°", "≤", "≥", "≠", "Ω", "µ", "Δ", "✓", "🔗", "📄", "📁", "📌", "⚠️", "💡", "⚙️", "😊"];
/** 기호 하나의 글자 수와 기호 수의 한도. kΩ 같은 짧은 묶음까지 받는다 */
export const SYMBOL_MAX_LENGTH = 12;
const SYMBOL_LIMIT = 200;

/** 붙여 넣은 글을 기호로 나눈다. 띄어 쓴 것은 따로, 붙여 쓴 것은 하나다 */
export function symbolsFromInput(input: string): string[] {
  return [...new Set(input.split(/\s+/).filter((symbol) => symbol !== "" && [...symbol].length <= SYMBOL_MAX_LENGTH))];
}

function normalizeSymbols(value: unknown): readonly string[] {
  if (!Array.isArray(value)) return DEFAULT_SYMBOLS;
  return symbolsFromInput(value.filter((symbol) => typeof symbol === "string").join(" ")).slice(0, SYMBOL_LIMIT);
}

export const DEFAULT_APP_SETTINGS: AppSettings = { theme: "system", vaultPath: null, lastNoteByVault: {}, exportFolder: null, confirmSingleDelete: false, autoUpdate: true, language: null, lastRunVersion: null, showWhatsNew: true, updateDeferredVersion: null, appZoom: 100, bodyZoom: 100, pdfMargin: "normal", symbols: DEFAULT_SYMBOLS, settingsWindowBounds: null };

/** 확대 배율(%) 범위와 단계. 앱 전체와 노트 본문이 같이 쓴다 */
export const ZOOM_RANGE = { min: 50, max: 200, step: 10 } as const;

/** 한 단계 키우거나 줄인 배율. 범위 끝에서 멈춘다 */
export function steppedZoom(current: number, direction: 1 | -1): number {
  return Math.min(ZOOM_RANGE.max, Math.max(ZOOM_RANGE.min, current + direction * ZOOM_RANGE.step));
}

function normalizeZoom(value: unknown): number {
  const valid = typeof value === "number" && Number.isInteger(value) && value % ZOOM_RANGE.step === 0 && value >= ZOOM_RANGE.min && value <= ZOOM_RANGE.max;
  return valid ? value : 100;
}

/** 기억하는 Vault 수. 넘치면 오래된 것부터 잊는다. */
const LAST_NOTE_VAULTS = 20;
export const DEFAULT_APPEARANCE: VaultAppearance = { bodyFont: null, bodyFontSize: 15, lineSpacing: "normal", headingSpacing: "normal" };

const asRecord = (value: unknown): Record<string, unknown> => (typeof value === "object" && value !== null ? (value as Record<string, unknown>) : {});

/** language 항목이 없는 저장 파일은 언어 고르기가 생기기 전 판(0.1)이 쓴 것이다 */
export function writtenBeforeLanguages(saved: unknown): boolean {
  return !("language" in asRecord(saved));
}

/** 파일에서 읽은 값이 틀렸으면 그 항목만 기본값으로 둔다. */
export function normalizeAppSettings(value: unknown): AppSettings {
  const record = asRecord(value);
  const theme = record["theme"] === "light" || record["theme"] === "dark" ? record["theme"] : "system";
  const path = record["vaultPath"];
  const lastNotes = Object.entries(asRecord(record["lastNoteByVault"]))
    .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1] !== "")
    .slice(-LAST_NOTE_VAULTS);
  const exportFolder = record["exportFolder"];
  const lastRunVersion = record["lastRunVersion"];
  const deferred = record["updateDeferredVersion"];
  return {
    theme,
    vaultPath: typeof path === "string" && path.trim() !== "" ? path : null,
    lastNoteByVault: Object.fromEntries(lastNotes),
    exportFolder: typeof exportFolder === "string" && exportFolder.trim() !== "" ? exportFolder : null,
    confirmSingleDelete: record["confirmSingleDelete"] === true,
    autoUpdate: record["autoUpdate"] !== false,
    language: isLocale(record["language"]) ? record["language"] : null,
    lastRunVersion: typeof lastRunVersion === "string" && /^\d+\.\d+\.\d+/.test(lastRunVersion) ? lastRunVersion : null,
    showWhatsNew: record["showWhatsNew"] !== false,
    updateDeferredVersion: typeof deferred === "string" && /^\d+\.\d+\.\d+/.test(deferred) ? deferred : null,
    appZoom: normalizeZoom(record["appZoom"]),
    bodyZoom: normalizeZoom(record["bodyZoom"]),
    pdfMargin: PDF_MARGINS_LIST.find((margin) => margin === record["pdfMargin"]) ?? "normal",
    symbols: normalizeSymbols(record["symbols"]),
    settingsWindowBounds: normalizeBounds(record["settingsWindowBounds"]),
  };
}

export function normalizeAppearance(value: unknown): VaultAppearance {
  const record = asRecord(value);
  const font = record["bodyFont"];
  const bodyFont = typeof font === "string" && font.trim() !== "" && font.length <= 120 ? font : null;
  const size = record["bodyFontSize"];
  const bodyFontSize = (BODY_FONT_SIZES as readonly unknown[]).includes(size) ? (size as number) : DEFAULT_APPEARANCE.bodyFontSize;
  const spacingOf = (key: string): SpacingStep => SPACING_STEPS.find((step) => step === record[key]) ?? "normal";
  return { bodyFont, bodyFontSize, lineSpacing: spacingOf("lineSpacing"), headingSpacing: spacingOf("headingSpacing") };
}
