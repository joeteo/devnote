import { describe, expect, it } from "vitest";
import { treeText } from "../../src/renderer/tree/messages/index.js";

describe("트리 지우기 문구", () => {
  it("폴더와 노트를 나눠 세고 폴더 안 노트 수는 괄호로 붙인다. 조사는 괄호 앞 말에 맞춘다", () => {
    const ko = treeText.in("ko");
    expect(ko.trashQuestion({ kind: "note", title: "부팅 순서" })).toBe("'부팅 순서'를 휴지통으로 옮길까요?");
    expect(ko.trashQuestion({ kind: "folder", title: "펌웨어", notesInside: 5 })).toBe("'펌웨어' 폴더(노트 5개 포함)를 휴지통으로 옮길까요?");
    expect(ko.trashQuestion({ kind: "folder", title: "빈 곳", notesInside: 0 })).toBe("'빈 곳' 폴더를 휴지통으로 옮길까요?");
    expect(ko.trashQuestion({ kind: "many", folders: 0, notesInFolders: 0, notes: 3 })).toBe("노트 3개를 휴지통으로 옮길까요?");
    expect(ko.trashQuestion({ kind: "many", folders: 2, notesInFolders: 5, notes: 0 })).toBe("폴더 2개(노트 5개 포함)를 휴지통으로 옮길까요?");
    expect(ko.trashQuestion({ kind: "many", folders: 2, notesInFolders: 0, notes: 0 })).toBe("폴더 2개를 휴지통으로 옮길까요?");
    expect(ko.trashQuestion({ kind: "many", folders: 2, notesInFolders: 5, notes: 3 })).toBe("폴더 2개(노트 5개 포함)와 노트 3개를 휴지통으로 옮길까요?");
    expect(ko.trashed({ kind: "many", folders: 1, notesInFolders: 1, notes: 1 })).toBe("폴더 1개(노트 1개 포함)와 노트 1개를 휴지통으로 옮겼습니다");
    expect(ko.moved({ kind: "folder", title: "펌웨어", notesInside: 2 })).toBe("'펌웨어' 폴더(노트 2개 포함)를 옮겼습니다");
  });

  it("영어도 같은 구조다", () => {
    const en = treeText.in("en");
    expect(en.trashQuestion({ kind: "many", folders: 2, notesInFolders: 5, notes: 3 })).toBe("Move 2 folders (5 notes) and 3 notes to Trash?");
    expect(en.trashQuestion({ kind: "folder", title: "Firmware", notesInside: 1 })).toBe('Move the folder "Firmware" (1 note) to Trash?');
    expect(en.trashed({ kind: "many", folders: 1, notesInFolders: 0, notes: 2 })).toBe("Moved 1 folder and 2 notes to Trash.");
  });
});
