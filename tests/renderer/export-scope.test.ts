import { describe, expect, it } from "vitest";
import type { TreeCategoryNode, TreeNode, TreeNoteNode } from "../../src/shared/ipc/contract.js";
import { exportScope } from "../../src/renderer/export/export-scope.js";

function note(categoryPath: string, title: string): TreeNoteNode {
  return { kind: "note", id: `n_${title}`, title, categoryPath, fileName: `${title}.html`, created: null, updated: null };
}

function folder(path: string, title: string, children: readonly TreeNode[], introNoteId: string | null = null): TreeCategoryNode {
  return { kind: "category", path, title, depth: path.split("/").length, noteCount: 0, introNoteId, children };
}

// 개발환경(폴더 노트 있음) > [소개, 설치, WSL2 > [GPU], 빈 폴더 > []] · 펌웨어 > [I2C]
const intro = note("개발환경", "개발환경");
const install = note("개발환경", "설치");
const gpu = note("개발환경/WSL2", "GPU");
const wsl = folder("개발환경/WSL2", "WSL2", [gpu]);
const empty = folder("개발환경/빈", "빈", []);
const dev = folder("개발환경", "개발환경", [intro, install, wsl, empty], intro.id);
const i2c = note("펌웨어", "I2C");
const firmware = folder("펌웨어", "펌웨어", [i2c]);
const root = folder("", "전체", [dev, firmware]);

const ids = (scope: ReturnType<typeof exportScope>) => scope.notes.map((item) => item.title);

describe("exportScope", () => {
  it("노트 하나는 그 노트만", () => {
    const scope = exportScope(root, { notes: [i2c], categories: [] }, true);
    expect(scope.title).toBe("I2C");
    expect(scope.entries).toEqual([{ kind: "note", note: { id: "n_I2C", categoryPath: "펌웨어", fileName: "I2C.html" }, depth: 0, folderNote: false, trail: [] }]);
  });

  it("폴더 하나: 폴더 노트가 첫 장, 하위 폴더는 이름 줄 뒤에 한 단계 깊게, 빈 폴더는 뺀다", () => {
    const scope = exportScope(root, { notes: [], categories: [dev] }, true);
    expect(scope.title).toBe("개발환경");
    expect(ids(scope)).toEqual(["개발환경", "설치", "GPU"]);
    expect(scope.entries.map((entry) => (entry.kind === "folder" ? `[${entry.title}]${entry.depth}` : `${entry.note.id}${entry.depth}`))).toEqual([
      "n_개발환경0",
      "n_설치0",
      "[WSL2]0",
      "n_GPU1",
    ]);
    expect(scope.hasSubfolders).toBe(true);
  });

  it("하위 폴더를 빼면 바로 아래 노트만", () => {
    expect(ids(exportScope(root, { notes: [], categories: [dev] }, false))).toEqual(["개발환경", "설치"]);
  });

  it("여럿을 고르면 트리 순서대로, 폴더는 이름(또는 폴더 노트) 줄이 앞에 선다", () => {
    const scope = exportScope(root, { notes: [i2c], categories: [wsl] }, true);
    expect(scope.summary).toBe("선택한 항목 2개");
    expect(scope.title).toBe("WSL2 외 1개");
    expect(ids(scope)).toEqual(["GPU", "I2C"]);
    expect(scope.entries[0]).toEqual({ kind: "folder", title: "WSL2", depth: 0 });
  });
});
