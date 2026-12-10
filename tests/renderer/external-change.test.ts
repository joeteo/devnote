import { describe, expect, it } from "vitest";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { noteVaultPath } from "@shared/vault-model/index.js";
import { touchesNote } from "../../src/renderer/editor/external-change.js";

const note: TreeNoteNode = { kind: "note", id: "n1", title: "세팅", categoryPath: "dev/wsl", fileName: "setup.html", created: null, updated: null };

describe("touchesNote", () => {
  it("노트 경로는 워처가 알리는 Vault 상대 경로와 같다", () => {
    expect(noteVaultPath("dev/wsl", "setup.html")).toBe("notes/dev/wsl/setup.html");
    expect(noteVaultPath("", "memo.html")).toBe("notes/memo.html");
  });

  it("그 노트가 바뀌거나 새로 써지면 맞다", () => {
    expect(touchesNote([{ kind: "changed", path: "notes/dev/wsl/setup.html" }], note)).toBe(true);
    expect(touchesNote([{ kind: "added", path: "notes/dev/wsl/setup.html" }], note)).toBe(true);
  });

  it("지워진 것과 다른 파일은 아니다", () => {
    expect(touchesNote([{ kind: "removed", path: "notes/dev/wsl/setup.html" }], note)).toBe(false);
    expect(touchesNote([{ kind: "changed", path: "notes/dev/other.html" }], note)).toBe(false);
  });
});
