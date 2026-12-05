import { describe, expect, it, vi } from "vitest";

/** 그려지는 중인 메뉴를 흉내 낸다. ref 는 시험이 정한다(아직 없으면 null) */
const rendered: { ref: unknown } = { ref: null };
vi.mock("@tiptap/react", () => ({
  ReactRenderer: class {
    element = {};
    get ref(): unknown {
      return rendered.ref;
    }
    updateProps(): void {}
    destroy(): void {}
  },
}));

const { renderSuggestionMenu } = await import("../../src/renderer/editor/suggestion-menu.js");

type Item = { readonly id: string };

function startMenu(items: readonly Item[], picked: Item[]) {
  const render = renderSuggestionMenu<Item, { items: readonly Item[]; command: (item: Item) => void }>(() => null, ["Enter"])();
  const props = { items, command: (item: Item) => picked.push(item), editor: {}, mount: () => () => undefined } as never;
  render.onStart?.(props);
  return (key: string): boolean => render.onKeyDown?.({ event: { key } } as never) ?? false;
}

describe("제안 메뉴 고르기 키", () => {
  const items: readonly Item[] = [{ id: "표" }, { id: "코드" }];

  it("메뉴가 그려지기 전에 Enter 가 오면 최신 목록의 첫 항목을 고른다", () => {
    rendered.ref = null;
    const picked: Item[] = [];
    expect(startMenu(items, picked)("Enter")).toBe(true);
    expect(picked).toEqual([{ id: "표" }]);
  });

  it("앞 글자 기준 목록이 그려져 있으면 그 목록이 아니라 최신 목록의 첫 항목을 고른다", () => {
    const stale: readonly Item[] = [{ id: "문단" }];
    const menuKeys: string[] = [];
    rendered.ref = { items: stale, onKeyDown: (event: KeyboardEvent) => menuKeys.push(event.key) > 0 };
    const picked: Item[] = [];
    expect(startMenu(items, picked)("Enter")).toBe(true);
    expect(picked).toEqual([{ id: "표" }]);
    expect(menuKeys).toEqual([]);
  });

  it("최신 목록이 그려졌으면 메뉴가 고른다(고른 줄 그대로)", () => {
    const menuKeys: string[] = [];
    const picked: Item[] = [];
    // 메뉴가 편집기가 보낸 바로 그 목록을 그렸다
    rendered.ref = { items, onKeyDown: (event: KeyboardEvent) => menuKeys.push(event.key) > 0 };
    const press = startMenu(items, picked);
    expect(press("Enter")).toBe(true);
    expect(menuKeys).toEqual(["Enter"]);
    expect(picked).toEqual([]);
  });

  it("고르기 키가 아니면 메뉴에 맡기고, 메뉴가 없으면 편집기가 처리한다", () => {
    rendered.ref = null;
    expect(startMenu(items, [])("ArrowDown")).toBe(false);
  });
});
