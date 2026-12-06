import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createDelayedOpen, KEYBOARD_PREVIEW_MS } from "../../src/renderer/tree/keyboard-preview.js";

describe("트리 방향키 미리보기", () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it("키를 멈추고 잠시 뒤에 마지막 노트만 연다. 빠르게 지나간 노트는 열지 않는다(뒤로 가기 기록에 남지 않는다)", () => {
    const opened: string[] = [];
    const preview = createDelayedOpen<string>((note) => opened.push(note), KEYBOARD_PREVIEW_MS);
    preview.schedule("나");
    vi.advanceTimersByTime(30);
    preview.schedule("다");
    vi.advanceTimersByTime(30);
    preview.schedule("라");
    vi.advanceTimersByTime(KEYBOARD_PREVIEW_MS - 1);
    expect(opened).toEqual([]);
    vi.advanceTimersByTime(1);
    expect(opened).toEqual(["라"]);
  });

  it("폴더 줄로 옮기거나 트리를 떠나면 기다리던 노트를 열지 않는다", () => {
    const opened: string[] = [];
    const preview = createDelayedOpen<string>((note) => opened.push(note), KEYBOARD_PREVIEW_MS);
    preview.schedule("나");
    preview.schedule(null);
    preview.schedule("다");
    preview.cancel();
    vi.advanceTimersByTime(KEYBOARD_PREVIEW_MS * 2);
    expect(opened).toEqual([]);
  });
});
