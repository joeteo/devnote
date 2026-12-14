import type { Editor } from "@tiptap/core";
import { useEffect, useState, type RefObject } from "react";
import { A4_INCHES, PDF_MARGINS, type PdfMargin } from "@shared/export.js";
import { useSettingsStore } from "../shell/settings-store.js";
import type { PageOrientation } from "./page-orientation.js";

/**
 * 페이지 구분 표시(설계서 9.1). 본문을 화면 밖에서 PDF 본문 폭으로 다시 배치해 쪽이 시작되는 블록을 찾고,
 * 편집기의 같은 블록 앞에 점선과 쪽 번호를 겹쳐 그린다. 본문 위치를 바꾸지 않는 겹침이라 편집에 끼지 않는다.
 */

const CSS_PX_PER_INCH = 96;

/** PDF 에서 쪽 경계에 걸리면 통째로 다음 쪽으로 넘어가는 블록(export-page.css 의 break-inside: avoid) */
const UNBREAKABLE = ".code-block, .table-block, .tableWrapper, table, figure, [data-figgroup], .callout, .math-block, [data-math], blockquote, hr, pre";
const HEADING = /^H[2-4]$/;

interface Unit {
  /** 화면 밖 배치의 요소 */
  readonly measured: HTMLElement;
  /** 편집기의 같은 요소 */
  readonly shown: HTMLElement;
}

export interface PageMark {
  /** 시트 안 세로 위치 */
  readonly top: number;
  readonly page: number;
}

function isUnbreakable(element: HTMLElement): boolean {
  if (element.matches(UNBREAKABLE)) return true;
  const first = element.firstElementChild;
  return first instanceof HTMLElement && element.children.length === 1 && first.matches(UNBREAKABLE);
}

/** 쪽 경계를 찾을 단위. 목록·접기 글처럼 쪼개지는 덩어리는 안의 블록까지 내려간다 */
function unitsOf(measured: HTMLElement, shown: HTMLElement, pageHeight: number, out: Unit[]): void {
  const count = Math.min(measured.children.length, shown.children.length);
  for (let index = 0; index < count; index += 1) {
    const a = measured.children[index];
    const b = shown.children[index];
    if (!(a instanceof HTMLElement) || !(b instanceof HTMLElement) || a.offsetHeight === 0 && !a.hasAttribute("data-page-break")) continue;
    const splittable = !isUnbreakable(a) && !/^(P|H[2-4]|LI)$/.test(a.tagName) && a.children.length > 0 && a.offsetHeight > pageHeight / 4;
    if (splittable) unitsOf(a, b, pageHeight, out);
    else out.push({ measured: a, shown: b });
  }
}

function topIn(container: HTMLElement, element: HTMLElement): number {
  return element.getBoundingClientRect().top - container.getBoundingClientRect().top;
}

/** 쪽이 시작되는 단위와 그 쪽 번호 */
function pageStarts(container: HTMLElement, units: readonly Unit[], pageHeight: number): { readonly unit: Unit; readonly page: number; readonly after: boolean }[] {
  const starts: { unit: Unit; page: number; after: boolean }[] = [];
  let pageTop = 0;
  let page = 1;
  let breakPending = false;
  units.forEach((unit, index) => {
    const element = unit.measured;
    if (element.hasAttribute("data-page-break")) {
      breakPending = true;
      return;
    }
    const top = topIn(container, element);
    const bottom = top + element.offsetHeight;
    if (breakPending) {
      breakPending = false;
      page += 1;
      starts.push({ unit, page, after: false });
      pageTop = top;
    } else if (bottom - pageTop > pageHeight) {
      if (isUnbreakable(element) || top - pageTop >= pageHeight) {
        // 통째로 다음 쪽. 바로 앞이 제목이면 제목도 따라간다(break-after: avoid)
        const previous = units[index - 1];
        const lead = previous !== undefined && HEADING.test(previous.measured.tagName) && !starts.some((start) => start.unit === previous) ? previous : unit;
        page += 1;
        starts.push({ unit: lead, page, after: false });
        pageTop = topIn(container, lead.measured);
      } else {
        // 글 블록 안에서 쪽이 넘어간다. 경계가 블록 앞쪽 절반이면 블록 앞에, 뒤쪽이면 블록 뒤에 표시한다
        const boundary = pageTop + pageHeight;
        page += 1;
        starts.push({ unit, page, after: boundary - top > (bottom - top) / 2 });
        pageTop = boundary;
      }
    }
    // 한 쪽보다 긴 블록은 안에서 쪽이 더 넘어간다. 번호만 센다
    while (bottom - pageTop > pageHeight) {
      pageTop += pageHeight;
      page += 1;
    }
  });
  return starts;
}

interface Layout {
  readonly title: string;
  readonly fontSize: number;
  readonly margin: PdfMargin;
  readonly orientation: PageOrientation;
}

/** 편집기 본문을 PDF 본문 폭으로 배치해 쪽 표시 위치를 구한다 */
async function measure(editor: Editor, sheet: HTMLElement, layout: Layout): Promise<readonly PageMark[]> {
  const { side, edge } = PDF_MARGINS[layout.margin];
  const landscape = layout.orientation === "landscape";
  const paperWidth = landscape ? A4_INCHES.height : A4_INCHES.width;
  const paperHeight = landscape ? A4_INCHES.width : A4_INCHES.height;
  const width = (paperWidth - side * 2) * CSS_PX_PER_INCH;
  const pageHeight = (paperHeight - edge * 2) * CSS_PX_PER_INCH;

  const container = document.createElement("div");
  container.className = "note-sheet page-measure";
  container.style.cssText = `position: fixed; left: -100000px; top: 0; width: ${width}px; max-width: none; visibility: hidden; pointer-events: none; --body-size: ${layout.fontSize}px; --body-zoom: 1;`;
  const title = document.createElement("h1");
  title.className = "note-title";
  title.textContent = layout.title;
  const body = document.createElement("div");
  body.className = "note-body";
  const content = editor.view.dom.cloneNode(true) as HTMLElement;
  content.removeAttribute("contenteditable");
  for (const details of content.querySelectorAll("details")) details.open = true;
  body.append(content);
  container.append(title, body);
  document.body.append(container);
  try {
    await Promise.all([...content.querySelectorAll("img")].map((image) => (image.complete ? null : image.decode().catch(() => null))));
    const units: Unit[] = [];
    unitsOf(content, editor.view.dom, pageHeight, units);
    const sheetTop = sheet.getBoundingClientRect().top;
    return pageStarts(container, units, pageHeight).map(({ unit, page, after }) => {
      const rect = unit.shown.getBoundingClientRect();
      const style = getComputedStyle(unit.shown);
      const top = after ? rect.bottom + parseFloat(style.marginBottom) / 2 : rect.top - parseFloat(style.marginTop) / 2;
      return { top: top - sheetTop, page };
    });
  } finally {
    container.remove();
  }
}

/** 설정 > 보기의 페이지 구분 표시가 켜져 있으면 편집기 본문에 쪽 경계를 겹쳐 그린다 */
export function PageBoundaries({
  editor,
  sheetRef,
  title,
  orientation,
}: {
  readonly editor: Editor;
  readonly sheetRef: RefObject<HTMLElement | null>;
  readonly title: string;
  readonly orientation: PageOrientation;
}) {
  const enabled = useSettingsStore((state) => state.app.pageView);
  const margin = useSettingsStore((state) => state.app.pdfMargin);
  const fontSize = useSettingsStore((state) => state.appearance.bodyFontSize);
  const bodyFont = useSettingsStore((state) => state.appearance.bodyFont);
  const lineSpacing = useSettingsStore((state) => state.appearance.lineSpacing);
  const headingSpacing = useSettingsStore((state) => state.appearance.headingSpacing);
  const [marks, setMarks] = useState<readonly PageMark[]>([]);

  useEffect(() => {
    const sheet = sheetRef.current;
    if (!enabled || sheet === null) {
      setMarks([]);
      return;
    }
    let disposed = false;
    let timer: number | undefined;
    let running = false;
    let again = false;
    const run = async (): Promise<void> => {
      if (running) {
        again = true;
        return;
      }
      running = true;
      try {
        const next = await measure(editor, sheet, { title, fontSize, margin, orientation });
        if (!disposed) setMarks(next);
      } finally {
        running = false;
        if (again && !disposed) {
          again = false;
          void run();
        }
      }
    };
    const schedule = (): void => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => void run(), 300);
    };
    void run();
    editor.on("update", schedule);
    const resize = new ResizeObserver(schedule);
    resize.observe(editor.view.dom);
    return () => {
      disposed = true;
      window.clearTimeout(timer);
      editor.off("update", schedule);
      resize.disconnect();
    };
  }, [editor, sheetRef, enabled, title, fontSize, bodyFont, lineSpacing, headingSpacing, margin, orientation]);

  if (!enabled) return null;
  return (
    <>
      {marks.map((mark) => (
        <div key={mark.page} className="page-boundary" style={{ top: mark.top }} aria-hidden>
          {/* 선 위에서 끝나는 쪽의 번호(꼬리말처럼) */}
          <span className="page-boundary-number">{mark.page - 1}</span>
        </div>
      ))}
    </>
  );
}
