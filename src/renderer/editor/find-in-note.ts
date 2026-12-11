import { Extension } from "@tiptap/core";
import type { Node as ProseMirrorNode } from "@tiptap/pm/model";
import { Plugin, PluginKey, TextSelection, type EditorState } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { revealDetails } from "./details.js";

/** 노트 안 찾기(Ctrl+F). 문서를 바꾸지 않고 장식(decoration)으로만 칠한다. */
export interface FindState {
  readonly query: string;
  readonly matches: readonly { readonly from: number; readonly to: number }[];
  /** 지금 가리키는 결과. 결과가 없으면 -1 */
  readonly current: number;
  /** 검색 결과로 연 노트의 일시 표시. 편집기를 누르거나 글을 고치면 사라진다(찾기 줄 없음) */
  readonly transient: boolean;
}

export const findInNoteKey = new PluginKey<FindState>("findInNote");

const EMPTY: FindState = { query: "", matches: [], current: -1, transient: false };

/** 각주·수식처럼 글자가 아닌 인라인 요소 자리. 앞뒤 글자가 붙어 없는 낱말이 생기지 않게 막는다 */
const NOT_TEXT = String.fromCharCode(0xfffc);

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    findInNote: {
      /** 찾을 말을 바꾼다. 빈 문자열이면 칠한 것을 지운다 */
      setFindQuery: (query: string) => ReturnType;
      /** 다음(1)·이전(-1) 결과로 옮긴다. 끝에서 처음으로 돈다 */
      moveFindResult: (delta: 1 | -1) => ReturnType;
      /** 찾기를 닫으며 지금 결과를 고른다 */
      closeFind: () => ReturnType;
      /** 지금 결과를 바꾸고 다음 결과를 가리킨다 */
      replaceFindResult: (replacement: string) => ReturnType;
      /** 맞는 곳을 모두 바꾼다. 되돌리기 한 번으로 모두 돌아온다 */
      replaceAllFindResults: (replacement: string) => ReturnType;
      /**
       * 모든 노트 검색 결과로 열었다. 낱말들을 칠하고, line 이 든 블록의 결과를 가리킨다(찾기 줄 없이).
       * 같은 내용의 블록이 여럿이면 occurrence 번째(0부터) 블록이다
       */
      revealMatches: (needles: readonly string[], line: string | null, occurrence: number) => ReturnType;
    };
  }
}

/**
 * 글 블록마다 글자를 이어 붙여 찾는다. 서식(굵게 등)으로 나뉜 글자도 한 낱말로 찾고,
 * 블록을 넘어서는 찾지 않는다. 대소문자를 가리지 않는다.
 */
export function findMatches(doc: ProseMirrorNode, query: string): FindState["matches"] {
  const needle = query.toLowerCase();
  if (needle === "") return [];
  const matches: { from: number; to: number }[] = [];
  doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    const positions: number[] = [];
    node.forEach((child, offset) => {
      const start = pos + 1 + offset;
      if (child.isText) {
        for (let i = 0; i < (child.text ?? "").length; i += 1) positions.push(start + i);
        text += child.text ?? "";
      } else {
        positions.push(start);
        text += NOT_TEXT;
      }
    });
    const lower = text.toLowerCase();
    for (let at = lower.indexOf(needle); at >= 0; at = lower.indexOf(needle, at + needle.length)) {
      const from = positions[at];
      const last = positions[at + needle.length - 1];
      if (from !== undefined && last !== undefined) matches.push({ from, to: last + 1 });
    }
    return false;
  });
  return matches;
}

/** 뒤에서부터 바꿔 앞 위치가 밀리지 않게 한다. 바꾼 글은 그 자리 첫 글자의 서식을 따른다 */
function replaced(state: EditorState, matches: FindState["matches"], replacement: string) {
  const tr = state.tr;
  for (const match of [...matches].reverse()) {
    if (replacement === "") tr.delete(match.from, match.to);
    else tr.insertText(replacement, match.from, match.to);
  }
  return tr;
}

/** 여러 낱말의 결과를 문서 순서로 합친다. 겹치면 앞의 것을 남긴다 */
function findAllMatches(doc: ProseMirrorNode, needles: readonly string[]): FindState["matches"] {
  const all = needles.flatMap((needle) => findMatches(doc, needle)).sort((a, b) => a.from - b.from || b.to - a.to);
  const merged: { from: number; to: number }[] = [];
  for (const match of all) {
    const last = merged[merged.length - 1];
    if (last !== undefined && match.from < last.to) continue;
    merged.push(match);
  }
  return merged;
}

const squeeze = (text: string): string => text.replace(/\s+/g, " ").trim().toLowerCase();

/** 커서 뒤에서 가장 가까운 결과부터 가리킨다 */
function nearest(state: EditorState, matches: FindState["matches"]): number {
  if (matches.length === 0) return -1;
  const head = state.selection.from;
  const after = matches.findIndex((match) => match.from >= head);
  return after < 0 ? 0 : after;
}

export const FindInNote = Extension.create({
  name: "findInNote",

  addCommands() {
    return {
      setFindQuery:
        (query) =>
        ({ state, dispatch }) => {
          const matches = findMatches(state.doc, query);
          dispatch?.(state.tr.setMeta(findInNoteKey, { query, matches, current: nearest(state, matches), transient: false }));
          return true;
        },
      revealMatches:
        (needles, line, occurrence) =>
        ({ state, dispatch }) => {
          const matches = findAllMatches(state.doc, needles);
          const target = line === null ? "" : squeeze(line);
          // 그 줄을 담은 블록들(문서 순서)의 첫 결과. 같은 내용 블록이 여럿이면 occurrence 번째
          const firsts: number[] = [];
          let lastBlock = -1;
          matches.forEach((match, index) => {
            const $pos = state.doc.resolve(match.from);
            const block = $pos.before();
            if (block === lastBlock || target === "" || !squeeze($pos.parent.textContent).includes(target)) return;
            lastBlock = block;
            firsts.push(index);
          });
          const chosen = firsts[Math.min(occurrence, firsts.length - 1)];
          const current = matches.length === 0 ? -1 : (chosen ?? 0);
          dispatch?.(state.tr.setMeta(findInNoteKey, { query: needles.join(" "), matches, current, transient: true }));
          return true;
        },
      moveFindResult:
        (delta) =>
        ({ state, dispatch }) => {
          const find = findInNoteKey.getState(state) ?? EMPTY;
          if (find.matches.length === 0) return false;
          const current = (find.current + delta + find.matches.length) % find.matches.length;
          dispatch?.(state.tr.setMeta(findInNoteKey, { ...find, current }));
          return true;
        },
      replaceFindResult:
        (replacement) =>
        ({ state, dispatch }) => {
          const find = findInNoteKey.getState(state) ?? EMPTY;
          const match = find.matches[find.current];
          if (match === undefined) return false;
          // 바뀐 글에서 다시 찾으면 같은 순번이 곧 다음 결과다
          dispatch?.(replaced(state, [match], replacement));
          return true;
        },
      replaceAllFindResults:
        (replacement) =>
        ({ state, dispatch }) => {
          const find = findInNoteKey.getState(state) ?? EMPTY;
          if (find.matches.length === 0) return false;
          dispatch?.(replaced(state, find.matches, replacement));
          return true;
        },
      closeFind:
        () =>
        ({ state, dispatch }) => {
          const find = findInNoteKey.getState(state) ?? EMPTY;
          const match = find.matches[find.current];
          const tr = state.tr.setMeta(findInNoteKey, EMPTY);
          if (match !== undefined) tr.setSelection(TextSelection.create(state.doc, match.from, match.to)).scrollIntoView();
          dispatch?.(tr);
          return true;
        },
    };
  },

  addProseMirrorPlugins() {
    return [
      new Plugin<FindState>({
        key: findInNoteKey,
        // 가리키는 결과가 접힌 접기 글 안이면 펼쳐 보이게 한다
        view: () => ({
          update(view, previous) {
            const find = findInNoteKey.getState(view.state);
            if (find === undefined || find === findInNoteKey.getState(previous)) return;
            const match = find.matches[find.current];
            if (match !== undefined) revealDetails(view, match.from);
          },
        }),
        state: {
          init: () => EMPTY,
          apply(tr, value, _old, state) {
            const meta = tr.getMeta(findInNoteKey) as FindState | undefined;
            if (meta !== undefined) return meta;
            if (!tr.docChanged || value.query === "") return value;
            // 검색 결과 표시는 글을 고치면 사라진다
            if (value.transient) return EMPTY;
            // 찾는 중에 글을 고치면 결과를 다시 찾되 가리키던 순번은 되도록 지킨다
            const matches = findMatches(state.doc, value.query);
            return { query: value.query, matches, current: matches.length === 0 ? -1 : Math.min(Math.max(value.current, 0), matches.length - 1), transient: false };
          },
        },
        props: {
          // 검색 결과 표시는 편집기를 누르면 사라진다
          handleDOMEvents: {
            mousedown(view) {
              if (findInNoteKey.getState(view.state)?.transient === true) view.dispatch(view.state.tr.setMeta(findInNoteKey, EMPTY));
              return false;
            },
          },
          decorations(state) {
            const find = findInNoteKey.getState(state);
            if (find === undefined || find.matches.length === 0) return DecorationSet.empty;
            return DecorationSet.create(
              state.doc,
              find.matches.map((match, index) =>
                Decoration.inline(match.from, match.to, { class: index === find.current ? "find-match current" : "find-match" }),
              ),
            );
          },
        },
      }),
    ];
  },
});
