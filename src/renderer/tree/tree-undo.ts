import { reportNotice } from "../shell/notice-store.js";
import { treeText, type TreeUndoKind } from "./messages/index.js";

/**
 * 트리 작업 되돌리기(트리에 초점이 있을 때 Ctrl+Z). 사람이 트리에서 한 작업만 쌓고, 다시 하기는 없다.
 * 무엇을 거꾸로 할지는 작업 쪽(tree-actions)이 정하고, 여기는 쌓고 꺼내 차례로 돌리기만 한다
 */
export interface TreeUndoStep {
  readonly kind: TreeUndoKind;
  /** 되돌린다. 그사이 항목이 바뀌어(지워짐·옮겨짐 등) 되돌릴 수 없으면 false */
  readonly undo: () => Promise<boolean>;
}

/** 오래된 것부터 버린다 */
const MAX_STEPS = 50;

let steps: TreeUndoStep[] = [];
/** 되돌리기를 차례로 돌린다. 빠르게 여러 번 눌러도 앞의 것이 끝난 뒤에 다음 것을 한다 */
let queue: Promise<void> = Promise.resolve();

export function recordTreeUndo(step: TreeUndoStep): void {
  steps.push(step);
  if (steps.length > MAX_STEPS) steps = steps.slice(-MAX_STEPS);
}

/** 마지막 작업을 되돌린다. 쌓인 것이 없으면 false(Ctrl+Z 를 다른 곳에 넘긴다) */
export function undoLastTreeStep(): boolean {
  const step = steps.pop();
  if (step === undefined) return false;
  enqueue(step);
  return true;
}

/** 그 작업을 되돌린다(알림의 [되돌리기]). 목록에 있으면 빼서 Ctrl+Z 로 두 번 되돌리지 않게 한다 */
export function undoTreeStep(step: TreeUndoStep): void {
  const at = steps.lastIndexOf(step);
  if (at < 0) return;
  steps.splice(at, 1);
  enqueue(step);
}

/** 시험용: 쌓인 것을 비운다 */
export function clearTreeUndo(): void {
  steps = [];
}

function enqueue(step: TreeUndoStep): void {
  queue = queue.then(() => run(step));
}

async function run(step: TreeUndoStep): Promise<void> {
  const text = treeText();
  let undone: boolean;
  try {
    undone = await step.undo();
  } catch {
    undone = false;
  }
  if (!undone) {
    reportNotice({ level: "warn", text: text.cannotUndo });
    return;
  }
  // 휴지통에서 되살린 것은 되살리기가 알린다
  if (step.kind !== "trash") reportNotice({ level: "info", text: text.undone(step.kind) });
}
