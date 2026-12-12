import { describe, expect, it } from "vitest";
import { editsInImagePx, viewsInNotePx } from "../../src/shared/scene/mark-units.js";
import { NO_EDITS } from "../../src/shared/scene/marks.js";

describe("표시 단위", () => {
  it("굵기·글자 크기·세기는 노트 px 로 받아 그림 px 로 바꾸고, 자리·크기는 그대로 둔다", () => {
    const edits = editsInImagePx({ ...NO_EDITS, add: [{ type: "rect", x: 10, y: 20, w: 100, h: 50, width: 3, size: 16 }], update: [{ target: "a", strength: 10 }] }, { w: 1440, h: 900 }, 720);
    expect(edits.add[0]).toMatchObject({ x: 10, y: 20, w: 100, h: 50, width: 6, size: 32 });
    expect(edits.update[0]).toMatchObject({ target: "a", strength: 20 });
  });

  it("가로 노트(본문 1080)에서는 1080 을 기준으로 바꾼다", () => {
    const edits = editsInImagePx({ ...NO_EDITS, add: [{ type: "rect", x: 0, y: 0, w: 10, h: 10, width: 3 }], update: [] }, { w: 2160, h: 900 }, 1080);
    expect(edits.add[0]).toMatchObject({ width: 6 });
  });

  it("노트 폭 이하 그림은 바꾸지 않고, 읽을 때는 노트 px 로 돌려준다", () => {
    const edits = { ...NO_EDITS, add: [{ type: "rect" as const, x: 0, y: 0, w: 10, h: 10, width: 3 }] };
    expect(editsInImagePx(edits, { w: 600, h: 400 }, 720)).toBe(edits);
    expect(viewsInNotePx([{ id: "a", x: 1440, width: 6, size: 33 }], { w: 1440, h: 900 }, 720)).toEqual([{ id: "a", x: 1440, width: 3, size: 16.5 }]);
  });
});
