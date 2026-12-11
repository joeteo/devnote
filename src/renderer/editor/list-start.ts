import { Extension } from "@tiptap/core";
import type { ResolvedPos } from "@tiptap/pm/model";
import type { EditorState } from "@tiptap/pm/state";

/** 시작 번호 칸이 받는 가장 큰 값. 저장 관문의 양의 정수(다섯 자리)와 같다 */
export const LIST_START_MAX = 99999;

declare module "@tiptap/core" {
  interface Commands<ReturnType> {
    listStart: {
      /** 커서가 든 번호 목록의 시작 번호를 바꾼다 */
      setListStart: (start: number) => ReturnType;
      /** 커서가 든 번호 목록을 같은 단계의 앞 번호 목록 끝 번호 다음부터 매긴다 */
      continuePreviousList: () => ReturnType;
    };
  }
}

interface OrderedListPlace {
  readonly pos: number;
  readonly start: number;
  /** 같은 단계의 앞 번호 목록에 이어 매길 때의 시작 번호. 앞 목록이 없으면 null */
  readonly continued: number | null;
}

/** 커서가 든 가장 안쪽 번호 목록. 번호 목록 밖이면 null */
export function orderedListAt(state: EditorState): OrderedListPlace | null {
  return orderedListAround(state.selection.$from);
}

/** 그 자리를 감싼 가장 안쪽 번호 목록 */
export function orderedListAround($from: ResolvedPos): OrderedListPlace | null {
  for (let depth = $from.depth; depth > 0; depth -= 1) {
    const list = $from.node(depth);
    if (list.type.name !== "orderedList") continue;
    const parent = $from.node(depth - 1);
    let continued: number | null = null;
    for (let index = $from.index(depth - 1) - 1; index >= 0; index -= 1) {
      const before = parent.child(index);
      if (before.type.name !== "orderedList") continue;
      continued = (before.attrs["start"] as number) + before.childCount;
      break;
    }
    return { pos: $from.before(depth), start: list.attrs["start"] as number, continued };
  }
  return null;
}

/** 번호 목록의 시작 번호(설계서 9절). 저장 형식은 ol 의 start */
export const ListStart = Extension.create({
  name: "listStart",
  addCommands() {
    return {
      setListStart:
        (start) =>
        ({ state, tr, dispatch }) => {
          const place = orderedListAt(state);
          if (place === null || !Number.isInteger(start) || start < 1 || start > LIST_START_MAX) return false;
          if (dispatch !== undefined) tr.setNodeAttribute(place.pos, "start", start);
          return true;
        },
      continuePreviousList:
        () =>
        ({ state, commands }) => {
          const continued = orderedListAt(state)?.continued ?? null;
          return continued !== null && commands.setListStart(continued);
        },
    };
  },
});
