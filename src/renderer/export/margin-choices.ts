import type { PdfMargin } from "@shared/export.js";
import type { SelectOption } from "../ui/SelectMenu.js";
import { exportText } from "./messages/index.js";

/** 페이지 여백 선택지. 내보내기 창과 설정 > 보기가 같은 값(AppSettings.pdfMargin)을 고친다 */
export function marginChoices(): readonly SelectOption<PdfMargin>[] {
  const text = exportText();
  return [
    { value: "normal", label: text.marginNormal },
    { value: "narrow", label: text.marginNarrow },
    { value: "wide", label: text.marginWide },
  ];
}
