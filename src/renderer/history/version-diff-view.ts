import { Extension, getTextBetween, getTextSerializersFromSchema } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import type { DiffGap, DiffMark, NoteDiff } from "./note-diff.js";

/** 버전 기록 미리보기에만 붙는다: 바뀐 줄 칠하기, 바뀐 곳에서 먼 줄 숨기기, 복사에서 옛 줄 빼기(설계서 7.1절) */

interface DiffViewState {
  readonly marks: readonly DiffMark[];
  readonly decorations: DecorationSet;
}

const versionDiffKey = new PluginKey<DiffViewState>("versionDiffView");

/** 미리보기에 문서를 놓는다. diff 가 있으면 그 합친 문서를 git diff 처럼 그리고, 없으면 content 를 그대로 그린다 */
export function showVersionDiff(view: EditorView, content: PmNode, diff: NoteDiff | null): void {
  const { state } = view;
  view.dispatch(
    state.tr
      .replaceWith(0, state.doc.content.size, (diff?.doc ?? content).content)
      .setMeta(versionDiffKey, diff)
      .setMeta("addToHistory", false),
  );
}

export const VersionDiffView = Extension.create({
  name: "versionDiffView",
  // 복사 글 만들기가 Tiptap 기본(지금 선택에서 다시 뽑는다)보다 먼저 불리게 한다
  priority: 1000,
  addProseMirrorPlugins() {
    return [diffViewPlugin()];
  },
});

function diffViewPlugin(): Plugin<DiffViewState> {
  return new Plugin<DiffViewState>({
    key: versionDiffKey,
    state: {
      init: () => ({ marks: [], decorations: DecorationSet.empty }),
      apply(tr, value) {
        const diff = tr.getMeta(versionDiffKey) as NoteDiff | null | undefined;
        if (diff === undefined) return value;
        return diff === null ? { marks: [], decorations: DecorationSet.empty } : { marks: diff.marks, decorations: diffDecorations(tr.doc, diff) };
      },
    },
    props: {
      decorations: (state) => versionDiffKey.getState(state)?.decorations,
      transformCopied: (slice, view) => {
        const copy = copyWithoutDeleted(view);
        return copy === null ? slice : copy.doc.slice(copy.from, copy.to);
      },
      clipboardTextSerializer: (_slice, view) => {
        const copy = copyWithoutDeleted(view);
        if (copy === null) return "";
        return getTextBetween(copy.doc, copy, { textSerializers: getTextSerializersFromSchema(view.state.schema) });
      },
      handleDOMEvents: {
        // 읽기 전용 화면은 끌어 고른 범위가 편집기 선택으로 넘어오지 않는다. 복사 전에 맞춰 transformCopied 가 그 범위를 보게 한다
        copy: (view) => {
          selectFromDom(view);
          return false;
        },
      },
    },
  });
}

function diffDecorations(doc: PmNode, diff: NoteDiff): DecorationSet {
  const decorations: Decoration[] = [];
  const codeBlocks = new Set<number>();
  for (const mark of diff.marks) {
    if (mark.scope === "block") decorations.push(Decoration.node(mark.from, mark.to, { class: "diff-block-" + mark.kind }));
    else if (mark.scope === "word") decorations.push(Decoration.inline(mark.from, mark.to, { class: "diff-" + mark.kind }));
    else {
      // 코드 줄 바탕은 줄 맨 앞에 둔 띠가 칠한다. 글자에 칠하면 글자 폭에서 끊긴다
      decorations.push(Decoration.widget(mark.from, () => lineBand(mark.kind), { side: -1, ignoreSelection: true, key: "line-" + mark.kind }));
      const $line = doc.resolve(mark.from);
      codeBlocks.add($line.before($line.depth));
    }
  }
  for (const pos of codeBlocks) {
    const node = doc.nodeAt(pos);
    if (node !== null) decorations.push(Decoration.node(pos, pos + node.nodeSize, { class: "diff-code" }));
  }
  // 앞 항목을 숨겨도 번호가 그대로 보이게 번호를 박는다. 옛 항목은 새 항목과 같은 번호다
  doc.descendants((node, pos) => {
    if (node.type.name !== "orderedList") return true;
    let number = Number(node.attrs["start"] ?? 1);
    node.forEach((item, offset) => {
      const at = pos + 1 + offset;
      decorations.push(Decoration.node(at, at + item.nodeSize, { value: String(number) }));
      if (!diff.marks.some((mark) => mark.scope === "block" && mark.kind === "deleted" && mark.from === at)) number++;
    });
    return true;
  });
  for (const range of diff.hidden) {
    decorations.push(range.node ? Decoration.node(range.from, range.to, { class: "diff-hidden" }) : Decoration.inline(range.from, range.to, { class: "diff-hidden" }));
  }
  diff.gaps.forEach((gap, index) => {
    decorations.push(Decoration.widget(gap.pos, () => gapLine(gap), { side: -1, ignoreSelection: true, key: "gap-" + index + "-" + gap.label }));
  });
  return DecorationSet.create(doc, decorations);
}

function lineBand(kind: DiffMark["kind"]): HTMLElement {
  const band = document.createElement("span");
  band.className = "diff-line diff-line-" + kind;
  band.setAttribute("aria-hidden", "true");
  return band;
}

/** 숨긴 줄 자리. git diff 의 @@ 줄처럼 뒤에 오는 바뀐 곳이 속한 제목을 적는다 */
function gapLine(gap: DiffGap): HTMLElement {
  const line = document.createElement(gap.inCode ? "span" : "div");
  line.className = "diff-gap";
  line.setAttribute("contenteditable", "false");
  const dots = document.createElement("span");
  dots.className = "diff-gap-dots";
  dots.textContent = "\u{22EF}";
  line.append(dots);
  if (gap.label !== "") {
    const label = document.createElement("span");
    label.className = "diff-gap-label";
    label.textContent = gap.label;
    line.append(label);
  }
  return line;
}

function selectFromDom(view: EditorView): void {
  const selection = view.dom.ownerDocument.getSelection();
  if (selection === null || selection.isCollapsed || selection.anchorNode === null || selection.focusNode === null) return;
  let anchor: number;
  let head: number;
  try {
    anchor = view.posAtDOM(selection.anchorNode, selection.anchorOffset);
    head = view.posAtDOM(selection.focusNode, selection.focusOffset);
  } catch {
    return;
  }
  const { doc } = view.state;
  view.dispatch(view.state.tr.setSelection(TextSelection.between(doc.resolve(anchor), doc.resolve(head))));
}

/** 옛 블록·옛 코드 줄(줄바꿈 포함)의 범위 */
function deletedRanges(doc: PmNode, marks: readonly DiffMark[]): { from: number; to: number }[] {
  const ranges: { from: number; to: number }[] = [];
  for (const mark of marks) {
    if (mark.kind !== "deleted" || mark.scope === "word") continue;
    if (mark.scope === "block") {
      ranges.push({ from: mark.from, to: mark.to });
      continue;
    }
    const $line = doc.resolve(mark.from);
    if (mark.to < $line.end()) ranges.push({ from: mark.from, to: mark.to + 1 });
    else ranges.push({ from: Math.max($line.start(), mark.from - 1), to: mark.to });
  }
  return ranges.sort((left, right) => left.from - right.from);
}

/** 고른 범위에서 옛 줄을 뺀 문서와 그 안의 범위. 뺄 것이 없으면 null */
function copyWithoutDeleted(view: EditorView): { readonly doc: PmNode; readonly from: number; readonly to: number } | null {
  const marks = versionDiffKey.getState(view.state)?.marks ?? [];
  const { from, to } = view.state.selection;
  const merged: { from: number; to: number }[] = [];
  for (const range of deletedRanges(view.state.doc, marks)) {
    const start = Math.max(range.from, from);
    const end = Math.min(range.to, to);
    if (start >= end) continue;
    const last = merged[merged.length - 1];
    if (last !== undefined && start <= last.to) last.to = Math.max(last.to, end);
    else merged.push({ from: start, to: end });
  }
  if (merged.length === 0) return null;
  const tr = view.state.tr;
  for (const range of merged.reverse()) tr.delete(range.from, range.to);
  return { doc: tr.doc, from: tr.mapping.map(from, -1), to: tr.mapping.map(to, 1) };
}
