import { beforeEach, describe, expect, it } from "vitest";
import { useWorkspaceStore } from "../../src/renderer/shell/workspace-store.js";

const store = useWorkspaceStore.getState;
const layout = () => ({ panes: store().panes, split: store().split, active: store().openNoteId });

describe("본문 나눠 열기", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ panes: [], split: null, openNoteId: null, untitledNoteId: null, history: [], historyIndex: -1, overlayNotes: [], overlayOpen: false });
  });

  it("한 화면에서는 작업 중인 칸의 노트를 바꾼다", () => {
    store().open("a");
    store().open("b");
    expect(layout()).toEqual({ panes: ["b"], split: null, active: "b" });
  });

  it("우측 분할로 열면 반대쪽 칸에 열고 그 칸이 작업 중인 칸이 된다. 작업 중인 칸의 노트면 그대로다", () => {
    store().open("a");
    store().openBeside("a", "right");
    expect(layout()).toEqual({ panes: ["a"], split: null, active: "a" });
    store().openBeside("b", "right");
    expect(layout()).toEqual({ panes: ["a", "b"], split: "right", active: "b" });
  });

  it("나뉜 상태에서 분할로 열면 반대쪽 칸의 노트와 방향을 바꾼다", () => {
    store().openPair("a", "b", "right");
    store().activate("a");
    store().openBeside("c", "below");
    expect(layout()).toEqual({ panes: ["a", "c"], split: "below", active: "c" });
    // 반대쪽에 이미 있는 노트는 방향만 바꾸고 그 칸으로 간다
    store().activate("a");
    store().openBeside("c", "right");
    expect(layout()).toEqual({ panes: ["a", "c"], split: "right", active: "c" });
  });

  it("반대쪽 칸에 열린 노트를 열면 그 칸으로 옮겨 가기만 한다", () => {
    store().openPair("a", "b", "right");
    store().activate("a");
    store().open("b");
    expect(layout()).toEqual({ panes: ["a", "b"], split: "right", active: "b" });
    store().open("c");
    expect(layout()).toEqual({ panes: ["a", "c"], split: "right", active: "c" });
  });

  it("한 칸을 닫거나 그 노트가 지워지면 남은 노트로 한 화면이 된다", () => {
    store().openPair("a", "b", "below");
    store().closeNotes(new Set(["b"]));
    expect(layout()).toEqual({ panes: ["a"], split: null, active: "a" });
    store().openPair("a", "b", "right");
    store().activate("a");
    store().closeSplit();
    expect(layout()).toEqual({ panes: ["a"], split: null, active: "a" });
  });

  it("방향 바꾸기는 나뉘었을 때만", () => {
    store().open("a");
    store().toggleSplitDirection();
    expect(store().split).toBeNull();
    store().openBeside("b", "right");
    store().toggleSplitDirection();
    expect(store().split).toBe("below");
  });

  it("뒤로 가기도 작업 중인 칸을 바꾸고, 반대쪽 칸의 노트면 그 칸으로 간다", () => {
    store().open("a");
    store().open("b");
    store().openBeside("c", "right");
    expect(layout()).toEqual({ panes: ["b", "c"], split: "right", active: "c" });
    store().step(-1, () => true);
    expect(layout()).toEqual({ panes: ["b", "c"], split: "right", active: "b" });
    store().step(-1, () => true);
    expect(layout()).toEqual({ panes: ["a", "c"], split: "right", active: "a" });
  });

  it("편집 화면은 칸마다 따로 센다", () => {
    store().setOverlayOpen("a", true);
    store().setOverlayOpen("b", true);
    store().setOverlayOpen("a", false);
    expect(store().overlayOpen).toBe(true);
    store().setOverlayOpen("b", false);
    expect(store().overlayOpen).toBe(false);
  });
});
