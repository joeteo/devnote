// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { noteToMarkdown } from "../../src/renderer/export/markdown-file.js";
import { referenceNoteHtml } from "../fixtures/reference-note.js";

const IMAGE = "img_0123456789ab";

describe("noteToMarkdown (파일 내보내기)", () => {
  const file = noteToMarkdown(referenceNoteHtml(IMAGE, ["img_aaaaaaaaaaaa", "img_bbbbbbbbbbbb"]), "기준 노트.assets", "2-");

  it("노트 제목이 # 이고 제목 1·2·3 은 한 단계 내려간다", () => {
    expect(file.markdown.startsWith("# 내보내기 기준 노트\n\n")).toBe(true);
    expect(file.markdown).toContain("\n## 1. 목록\n");
    expect(file.markdown).toContain("\n### 1.1 인용과 구분선\n");
    expect(file.markdown).toContain("\n#### 2.1 세 번째 단계 제목\n");
  });

  it("이미지는 옆 폴더를 가리키고(공백이 있으면 <>) 함께 복사할 ID 를 모은다. 이미지는 손실이 아니다", () => {
    expect(file.markdown).toContain(`![이미지 캡션](<기준 노트.assets/${IMAGE}.png>)`);
    expect(file.imageIds).toEqual([IMAGE, "img_aaaaaaaaaaaa", "img_bbbbbbbbbbbb"]);
    expect(file.losses).not.toContain("이미지");
    expect(file.losses).toContain("이미지 나란히 배치");
  });

  it("각주 이름에 앞머리를 붙여 여러 노트를 이어도 겹치지 않는다", () => {
    expect(file.markdown).toContain("구한다[^2-1].");
    expect(file.markdown).toContain("[^2-1]: TW8819 데이터시트 9.3절");
  });
});
