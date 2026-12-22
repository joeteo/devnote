import { describe, expect, it } from "vitest";
import { followFolderPaths, recordFolderPathChange } from "../../src/renderer/tree/folder-path-changes.js";
import { mapSelection, selectMany } from "../../src/renderer/tree/selection.js";
import { categoryKey, noteKey, rebaseKey } from "../../src/renderer/tree/tree-model.js";

describe("폴더 경로 따라가기", () => {
  it("부른 뒤에 바뀐 이름만 따라가고, 되돌린 이름은 원래 경로로 돌아온다", () => {
    recordFolderPathChange("가", "먼저");
    const follow = followFolderPaths();
    expect(follow("가/안")).toBe("가/안");
    recordFolderPathChange("가", "나");
    recordFolderPathChange("나/안", "나/속");
    expect(follow("가/안")).toBe("나/속");
    expect(follow("가나")).toBe("가나");
    recordFolderPathChange("나/속", "나/안");
    recordFolderPathChange("나", "가");
    expect(follow("가/안")).toBe("가/안");
  });

  it("선택한 폴더와 안의 노트의 키를 새 경로로 옮긴다", () => {
    const selection = mapSelection(selectMany([noteKey("가/안", "a.html"), noteKey("", "가.html"), categoryKey("가")]), (key) => rebaseKey(key, "가", "나"));
    expect([...selection.keys]).toEqual([noteKey("나/안", "a.html"), noteKey("", "가.html"), categoryKey("나")]);
    expect(selection.focus).toBe(categoryKey("나"));
  });
});
