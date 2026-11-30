import { Extension, InputRule } from "@tiptap/core";
import { Fragment, type Node as ProseMirrorNode } from "@tiptap/pm/model";
import { TextSelection, type Transaction } from "@tiptap/pm/state";
import { canJoin } from "@tiptap/pm/transform";

/** 이웃한 두 할 일 목록을 하나로 잇는다 */
function joinTaskLists(tr: Transaction, at: number): void {
  const $at = tr.doc.resolve(at);
  if ($at.nodeBefore?.type.name === "taskList" && $at.nodeAfter?.type.name === "taskList" && canJoin(tr.doc, at)) tr.join(at);
}

/**
 * 글머리 목록 항목 맨 앞에서 "[ ] "·"[x] " 를 치면 그 항목만 할 일 항목이 된다.
 * 깃허브처럼 "- [ ] " 로 치면 "- " 에서 먼저 글머리 목록이 되므로, 그 안에서 한 번 더 받는다.
 */
export const TaskShortcut = Extension.create({
  name: "taskShortcut",

  addInputRules() {
    return [
      new InputRule({
        find: /^\[( |x|X)?\]\s$/,
        handler: ({ state, range, match }) => {
          const { $from } = state.selection;
          if ($from.node(-1)?.type.name !== "listItem" || $from.node(-2)?.type.name !== "bulletList" || $from.index(-1) !== 0) return null;
          const { taskList, taskItem } = state.schema.nodes;
          if (taskList === undefined || taskItem === undefined) return null;
          const tr = state.tr.delete(range.from, range.to);
          const $pos = tr.doc.resolve(tr.mapping.map(range.from));
          const listDepth = $pos.depth - 2;
          const list = $pos.node(listDepth);
          const index = $pos.index(listDepth);
          const children: ProseMirrorNode[] = [];
          list.forEach((child) => children.push(child));
          const item = children[index];
          if (item === undefined) return null;
          const checked = (match[1] ?? " ").toLowerCase() === "x";
          const before = children.slice(0, index);
          const after = children.slice(index + 1);
          const parts = [
            ...(before.length > 0 ? [list.copy(Fragment.from(before))] : []),
            taskList.create(null, taskItem.create({ checked }, item.content)),
            ...(after.length > 0 ? [list.copy(Fragment.from(after))] : []),
          ];
          const start = $pos.before(listDepth);
          tr.replaceWith(start, $pos.after(listDepth), parts);
          const taskStart = start + (before.length > 0 ? (parts[0]?.nodeSize ?? 0) : 0);
          const taskEnd = taskStart + (parts[before.length > 0 ? 1 : 0]?.nodeSize ?? 0);
          // 할 일 항목 문단의 맨 앞(목록·항목·문단 여는 자리 다음)
          const caretAfterReplace = taskStart + 3;
          const stepsAfterReplace = tr.steps.length;
          // 앞뒤가 이미 할 일 목록이면 하나로 잇는다(뒤부터 이어야 앞 위치가 그대로다)
          joinTaskLists(tr, taskEnd);
          joinTaskLists(tr, taskStart);
          const caret = tr.mapping.slice(stepsAfterReplace).map(caretAfterReplace);
          tr.setSelection(TextSelection.near(tr.doc.resolve(caret)));
        },
      }),
    ];
  },
});
