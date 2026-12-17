import type { Editor } from "@tiptap/core";
import type { Transaction } from "@tiptap/pm/state";
import { useEffect, type RefObject } from "react";
import { revealDetails } from "./details.js";
import { useOutlineStore, type OutlineHeading } from "./outline-store.js";

/** 제목이 화면 위에서 이만큼 안에 들어오면 그 구간에 있다고 본다. */
const ACTIVE_OFFSET_PX = 80;
/** 제목으로 갈 때 화면 위에 남기는 틈 */
const HEADING_TOP_MARGIN_PX = 24;

function headingsOf(editor: Editor): readonly OutlineHeading[] {
  const headings: OutlineHeading[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (node.type.name !== "heading") return true;
    const text = node.textContent.trim();
    if (text !== "") headings.push({ pos, level: ((node.attrs["level"] as number) - 1) as 1 | 2 | 3, text });
    return false;
  });
  return headings;
}

function sameHeadings(a: readonly OutlineHeading[] | null, b: readonly OutlineHeading[]): boolean {
  return a !== null && a.length === b.length && a.every((heading, index) => {
    const other = b[index];
    return other !== undefined && heading.pos === other.pos && heading.level === other.level && heading.text === other.text;
  });
}

/** pos 의 제목이 화면 위쪽에 오게 스크롤한다. 접힌 접기 글 안이면 펼친다. 제목이 화면에 없으면 false */
export function scrollToHeading(editor: Editor, container: HTMLElement, pos: number, behavior: ScrollBehavior = "smooth"): boolean {
  if (editor.isDestroyed) return false;
  revealDetails(editor.view, pos);
  const element = editor.view.nodeDOM(pos);
  if (!(element instanceof HTMLElement) || element.offsetParent === null) return false;
  const offset = element.getBoundingClientRect().top - container.getBoundingClientRect().top - HEADING_TOP_MARGIN_PX;
  container.scrollTo({ top: container.scrollTop + offset, behavior });
  return true;
}

/** 편집기의 제목을 목차 스토어에 올리고, 스크롤 위치로 지금 구간을 따라간다. 작업 중인 칸(active)만 올린다 */
export function useOutline(editor: Editor, scrollRef: RefObject<HTMLDivElement | null>, active: boolean): void {
  useEffect(() => {
    if (!active) return;
    const store = useOutlineStore.getState();

    const headingElement = (index: number): HTMLElement | null => {
      const heading = useOutlineStore.getState().headings?.[index];
      if (heading === undefined || editor.isDestroyed) return null;
      const dom = editor.view.nodeDOM(heading.pos);
      // 접힌 접기 글 안의 제목은 화면에 없다
      return dom instanceof HTMLElement && dom.offsetParent !== null ? dom : null;
    };

    const trackActive = (): void => {
      const container = scrollRef.current;
      const headings = useOutlineStore.getState().headings;
      if (container === null || headings === null) return;
      const limit = container.getBoundingClientRect().top + ACTIVE_OFFSET_PX;
      let active = -1;
      headings.forEach((_, index) => {
        const element = headingElement(index);
        if (element !== null && element.getBoundingClientRect().top <= limit) active = index;
      });
      // 아직 어떤 제목도 지나지 않았어도 첫 제목이 화면 안에 보이면 그 구간으로 본다
      const first = headingElement(0);
      if (active === -1 && first !== null && first.getBoundingClientRect().top < container.getBoundingClientRect().bottom) active = 0;
      useOutlineStore.getState().setActive(active);
    };

    const jump = (index: number): void => {
      const heading = useOutlineStore.getState().headings?.[index];
      if (heading === undefined || scrollRef.current === null) return;
      if (scrollToHeading(editor, scrollRef.current, heading.pos)) useOutlineStore.getState().setActive(index);
    };

    const publish = (): void => {
      const next = headingsOf(editor);
      if (!sameHeadings(useOutlineStore.getState().headings, next)) store.publish(next, jump);
      trackActive();
    };

    // emitUpdate 없이 바꾼 내용(밖에서 고친 노트·버전 되돌리기)도 따라간다
    const publishOnChange = ({ transaction }: { transaction: Transaction }): void => {
      if (transaction.docChanged) publish();
    };

    publish();
    editor.on("transaction", publishOnChange);
    const container = scrollRef.current;
    container?.addEventListener("scroll", trackActive, { passive: true });
    return () => {
      editor.off("transaction", publishOnChange);
      container?.removeEventListener("scroll", trackActive);
      useOutlineStore.getState().publish(null, null);
      useOutlineStore.getState().setActive(-1);
    };
  }, [editor, scrollRef, active]);
}
