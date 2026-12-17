import { beforeEach, describe, expect, it } from "vitest";
import { rememberNoteView } from "../../src/renderer/shell/note-view-memory.js";
import { useWorkspaceStore } from "../../src/renderer/shell/workspace-store.js";

const store = useWorkspaceStore.getState;
const layout = () => ({ panes: store().panes, split: store().split, active: store().openNoteId });

describe("본문 나눠 열기", () => {
  beforeEach(() => {
    useWorkspaceStore.setState({ panes: [], split: null, openNoteId: null, untitledNoteId: null, history: [], historyIndex: -1, historyViews: [], reveal: null, overlayNotes: [], overlayOpen: false });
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

  it("뒤로·앞으로 가면 그 노트를 떠날 때 보던 자리로 간다", () => {
    store().open("a");
    rememberNoteView("a", { scrollTop: 300, anchor: 5, head: 5 });
    store().open("b");
    rememberNoteView("b", { scrollTop: 80, anchor: 2, head: 2 });
    store().step(-1, () => true);
    expect(store().takeReveal("a")).toEqual({ kind: "view", view: { scrollTop: 300, anchor: 5, head: 5 } });
    store().step(1, () => true);
    expect(store().takeReveal("b")).toEqual({ kind: "view", view: { scrollTop: 80, anchor: 2, head: 2 } });
  });

  it("편집 화면은 칸마다 따로 센다", () => {
    store().setOverlayOpen("a", true);
    store().setOverlayOpen("b", true);
    store().setOverlayOpen("a", false);
    expect(store().overlayOpen).toBe(true);
    store().setOverlayOpen("b", false);
    expect(store().overlayOpen).toBe(false);
  });
  it("분할 버튼은 빈 칸을 만들고 그 칸에 다음 노트를 연다", () => {
    store().open("a");
    store().toggleSplit("right");
    expect(layout()).toEqual({ panes: ["a", null], split: "right", active: null });
    store().open("b");
    expect(layout()).toEqual({ panes: ["a", "b"], split: "right", active: "b" });
    store().open("c");
    expect(layout()).toEqual({ panes: ["a", "c"], split: "right", active: "c" });
  });

  it("빈 칸이 작업 중일 때 다른 칸에 열린 노트를 고르면 그 칸으로 옮겨 가기만 한다", () => {
    store().open("a");
    store().toggleSplit("below");
    store().open("a");
    expect(layout()).toEqual({ panes: ["a", null], split: "below", active: "a" });
    store().activateEmptyPane();
    expect(layout()).toEqual({ panes: ["a", null], split: "below", active: null });
  });

  it("다른 방향 분할 버튼은 방향만 바꾸고 같은 방향은 닫는다", () => {
    store().open("a");
    store().toggleSplit("right");
    store().toggleSplit("below");
    expect(layout()).toEqual({ panes: ["a", null], split: "below", active: null });
    store().toggleSplit("below");
    expect(layout()).toEqual({ panes: ["a"], split: null, active: "a" });
  });

  it("두 칸에 노트가 있으면 분할을 닫을 때 작업 중인 칸을 남긴다", () => {
    store().open("a");
    store().toggleSplit("right");
    store().open("b");
    store().activate("a");
    store().toggleSplit("right");
    expect(layout()).toEqual({ panes: ["a"], split: null, active: "a" });
  });

  it("노트 칸을 닫아 빈 칸만 남으면 다 닫고, 빈 칸을 닫으면 노트 칸이 남는다", () => {
    store().open("a");
    store().toggleSplit("right");
    store().closeEmptyPane();
    expect(layout()).toEqual({ panes: ["a"], split: null, active: "a" });
    store().toggleSplit("right");
    store().closeNotes(new Set(["a"]));
    expect(layout()).toEqual({ panes: [], split: null, active: null });
  });

  it("노트가 없으면 분할 버튼은 아무것도 하지 않는다", () => {
    store().toggleSplit("right");
    expect(layout()).toEqual({ panes: [], split: null, active: null });
  });
});
