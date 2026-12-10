import { beforeEach, describe, expect, it, vi } from "vitest";

const notices: { level: string; text: string }[] = [];
vi.mock("../../src/renderer/shell/notice-store.js", () => ({
  reportNotice: (notice: { level: string; text: string }) => notices.push(notice),
}));

const { clearTreeUndo, recordTreeUndo, undoLastTreeStep, undoTreeStep } = await import("../../src/renderer/tree/tree-undo.js");

/** 되돌리기 큐가 다 돌 때까지 기다린다 */
const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

describe("트리 되돌리기", () => {
  beforeEach(() => {
    clearTreeUndo();
    notices.length = 0;
  });

  it("마지막 작업부터 하나씩 되돌리고, 쌓인 것이 없으면 false", async () => {
    const done: string[] = [];
    recordTreeUndo({ kind: "move", undo: async () => (done.push("옮기기"), true) });
    recordTreeUndo({ kind: "rename", undo: async () => (done.push("이름"), true) });
    expect(undoLastTreeStep()).toBe(true);
    expect(undoLastTreeStep()).toBe(true);
    expect(undoLastTreeStep()).toBe(false);
    await settle();
    expect(done).toEqual(["이름", "옮기기"]);
    expect(notices.map((notice) => notice.text)).toEqual(["이름 바꾸기를 되돌렸습니다.", "옮기기를 되돌렸습니다."]);
  });

  it("앞의 되돌리기가 끝난 뒤에 다음 것을 한다", async () => {
    const order: string[] = [];
    let release = (): void => undefined;
    recordTreeUndo({ kind: "sort", undo: async () => (order.push("둘째"), true) });
    recordTreeUndo({
      kind: "move",
      undo: () =>
        new Promise((resolve) => {
          release = () => (order.push("첫째"), resolve(true));
        }),
    });
    undoLastTreeStep();
    undoLastTreeStep();
    await settle();
    expect(order).toEqual([]);
    release();
    await settle();
    await settle();
    expect(order).toEqual(["첫째", "둘째"]);
  });

  it("되돌릴 수 없으면(false·오류) 경고하고 그 단계는 버린다", async () => {
    recordTreeUndo({ kind: "move", undo: async () => false });
    recordTreeUndo({ kind: "rename", undo: async () => Promise.reject(new Error("없음")) });
    undoLastTreeStep();
    undoLastTreeStep();
    await settle();
    await settle();
    expect(notices.map((notice) => notice.level)).toEqual(["warn", "warn"]);
    expect(undoLastTreeStep()).toBe(false);
  });

  it("휴지통 되돌리기는 되살리기가 알리므로 따로 알리지 않는다", async () => {
    recordTreeUndo({ kind: "trash", undo: async () => true });
    undoLastTreeStep();
    await settle();
    expect(notices).toEqual([]);
  });

  it("알림 단추로 되돌린 단계는 목록에서 빠져 Ctrl+Z 로 두 번 되돌리지 않는다", async () => {
    let count = 0;
    const step = { kind: "trash" as const, undo: async () => (count += 1, true) };
    recordTreeUndo(step);
    undoTreeStep(step);
    undoTreeStep(step);
    expect(undoLastTreeStep()).toBe(false);
    await settle();
    expect(count).toBe(1);
  });

  it("오래된 것부터 버려 50개까지만 둔다", async () => {
    const done: number[] = [];
    for (let at = 0; at < 60; at += 1) recordTreeUndo({ kind: "sort", undo: async () => (done.push(at), true) });
    while (undoLastTreeStep());
    for (let round = 0; round < 60; round += 1) await settle();
    expect(done).toHaveLength(50);
    expect(done[done.length - 1]).toBe(10);
  });
});
