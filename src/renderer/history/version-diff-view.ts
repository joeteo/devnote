import { Extension, getTextBetween, getTextSerializersFromSchema } from "@tiptap/core";
import type { Node as PmNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection } from "@tiptap/pm/state";
import { Decoration, DecorationSet, type EditorView } from "@tiptap/pm/view";
import { historyText } from "./messages/index.js";
import type { DiffFold, DiffMark, NoteDiff } from "./note-diff.js";

/** 버전 기록 미리보기에만 붙는다: 바뀐 곳 칠하기, 변경 없는 블록 접기, 복사에서 지운 글 빼기(설계서 7.1절) */

interface DiffViewState {
  /** 칠한 범위. 복사할 때 지운 글을 찾는 데도 쓴다 */
  readonly marks: DecorationSet;
  readonly folds: readonly DiffFold[];
  readonly changesOnly: boolean;
  /** 펼친 접기 구간(시작 블록 번호) */
  readonly expanded: ReadonlySet<number>;
  readonly decorations: DecorationSet;
}

type DiffViewAction =
  | { readonly type: "show"; readonly diff: NoteDiff | null; readonly changesOnly: boolean }
  | { readonly type: "changesOnly"; readonly value: boolean }
  | { readonly type: "expand"; readonly start: number };

const versionDiffKey = new PluginKey<DiffViewState>("versionDiffView");

/** 미리보기에 문서를 놓는다. diff 가 있으면 그 합친 문서를 칠해 그리고, 없으면 content 를 그대로 그린다 */
export function showVersionDiff(view: EditorView, content: PmNode, diff: NoteDiff | null, changesOnly: boolean): void {
  const { state } = view;
  const action: DiffViewAction = { type: "show", diff, changesOnly };
  view.dispatch(
    state.tr
      .replaceWith(0, state.doc.content.size, (diff?.doc ?? content).content)
      .setMeta(versionDiffKey, action)
      .setMeta("addToHistory", false),
  );
}

export function setChangesOnly(view: EditorView, value: boolean): void {
  const action: DiffViewAction = { type: "changesOnly", value };
  view.dispatch(view.state.tr.setMeta(versionDiffKey, action));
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
      init: () => ({ marks: DecorationSet.empty, folds: [], changesOnly: true, expanded: new Set(), decorations: DecorationSet.empty }),
      apply(tr, value) {
        const action = tr.getMeta(versionDiffKey) as DiffViewAction | undefined;
        if (action === undefined && !tr.docChanged) return value;
        let next: Omit<DiffViewState, "decorations"> = { ...value, marks: value.marks.map(tr.mapping, tr.doc) };
        if (action?.type === "show") {
          next = { marks: markDecorations(tr.doc, action.diff?.marks ?? []), folds: action.diff?.folds ?? [], changesOnly: action.changesOnly, expanded: new Set() };
        } else if (action?.type === "changesOnly") {
          next = { ...next, changesOnly: action.value, expanded: new Set() };
        } else if (action?.type === "expand") {
          next = { ...next, expanded: new Set([...next.expanded, action.start]) };
        }
        const folded = next.changesOnly ? foldDecorations(tr.doc, next.folds.filter((fold) => !next.expanded.has(fold.start))) : [];
        return { ...next, decorations: next.marks.add(tr.doc, folded) };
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

function markDecorations(doc: PmNode, marks: readonly DiffMark[]): DecorationSet {
  return DecorationSet.create(
    doc,
    marks.map((mark) =>
      mark.block
        ? Decoration.node(mark.from, mark.to, { class: `diff-block diff-block-${mark.kind}` }, { kind: mark.kind })
        : Decoration.inline(mark.from, mark.to, { class: `diff-${mark.kind}` }, { kind: mark.kind }),
    ),
  );
}

function foldDecorations(doc: PmNode, folds: readonly DiffFold[]): Decoration[] {
  const starts: number[] = [];
  doc.forEach((_, offset) => starts.push(offset));
  const decorations: Decoration[] = [];
  for (const fold of folds) {
    const end = Math.min(fold.end, doc.childCount);
    const from = starts[fold.start];
    if (from === undefined || end <= fold.start) continue;
    decorations.push(
      Decoration.widget(from, (view) => foldButton(view, fold.start, end - fold.start), {
        side: -1,
        key: `fold-${fold.start}-${end}`,
        ignoreSelection: true,
        stopEvent: () => true,
      }),
    );
    for (let index = fold.start; index < end; index++) {
      decorations.push(Decoration.node(starts[index]!, starts[index]! + doc.child(index).nodeSize, { class: "diff-folded" }));
    }
  }
  return decorations;
}

function foldButton(view: EditorView, start: number, count: number): HTMLElement {
  const button = document.createElement("button");
  button.type = "button";
  button.className = "diff-fold";
  button.textContent = historyText().unchangedBlocks(count);
  button.addEventListener("mousedown", (event) => event.preventDefault());
  button.addEventListener("click", () => {
    const action: DiffViewAction = { type: "expand", start };
    view.dispatch(view.state.tr.setMeta(versionDiffKey, action));
  });
  return button;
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

/** 고른 범위에서 지운 글·블록을 뺀 문서와 그 안의 범위. 뺄 것이 없으면 null */
function copyWithoutDeleted(view: EditorView): { readonly doc: PmNode; readonly from: number; readonly to: number } | null {
  const marks = versionDiffKey.getState(view.state)?.marks;
  const { from, to } = view.state.selection;
  const deleted = marks?.find(from, to, (spec: { kind?: string }) => spec.kind === "deleted") ?? [];
  if (deleted.length === 0) return null;
  const tr = view.state.tr;
  for (const range of [...deleted].sort((left, right) => right.from - left.from)) {
    const start = Math.max(range.from, from);
    const end = Math.min(range.to, to);
    if (start < end) tr.delete(start, end);
  }
  return { doc: tr.doc, from: tr.mapping.map(from, -1), to: tr.mapping.map(to, 1) };
}
