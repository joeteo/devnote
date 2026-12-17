// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { noteToMarkdown, withMarkdownToc } from "../../src/renderer/export/markdown-file.js";
import { resolveHeadingLinks, type HeadingLinkTable } from "../../src/renderer/editor/markdown-export.js";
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

  it("세로·가로 병합은 첫 칸에만 값을 두고 나머지 칸은 비운다(칸이 밀리지 않는다)", () => {
    const merged = noteToMarkdown(
      '<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>표</h1><table><tbody><tr><th>가</th><th>나</th><th>다</th></tr><tr><td rowspan="2">세로</td><td colspan="2">가로</td></tr><tr><td>b</td><td>c</td></tr></tbody></table></article>\n',
      "x.assets",
      "",
    );
    expect(merged.markdown).toContain("| 가 | 나 | 다 |\n| --- | --- | --- |\n| 세로 | 가로 |  |\n|  | b | c |");
    expect(merged.losses).toEqual(["병합한 셀"]);
  });

  it("각주 안의 굵게·코드·링크는 마크다운으로 살린다", () => {
    const noted = noteToMarkdown(
      '<!-- devnote v1 -->\n<article data-id="n_0123456789ab"><h1>각주</h1><p>본문<sup data-fn="1">1</sup></p><section data-footnotes><ol><li id="fn-1"><strong>굵게</strong> <code>a*b</code> <a href="https://example.com">링크</a></li></ol></section></article>\n',
      "x.assets",
      "",
    );
    expect(noted.markdown).toContain("[^1]: **굵게** `a*b` [링크](https://example.com)");
  });

  it("각주 이름에 앞머리를 붙여 여러 노트를 이어도 겹치지 않는다", () => {
    expect(file.markdown).toContain("구한다[^2-1].");
    expect(file.markdown).toContain("[^2-1]: TW8819 데이터시트 9.3절");
  });
});

describe("제목 링크 (파일 내보내기)", () => {
  it("같은 파일에 든 제목이면 GitHub 앵커로(같은 제목은 -1), 파일 밖 제목이면 글자로 남기고 손실로 알린다", () => {
    const links: HeadingLinkTable["links"] = [];
    const first = noteToMarkdown(
      '<!-- devnote v1 -->\n<article data-id="n_aaaaaaaaaaaa"><h1>가</h1><h2>설치</h2><p><a href="note://n_bbbbbbbbbbbb#h_222222222222">나의 설치</a> <a href="note://n_cccccccccccc#h_333333333333">밖</a></p></article>\n',
      "x.assets",
      "1-",
      { links, noteId: "n_aaaaaaaaaaaa" },
    );
    const second = noteToMarkdown(
      '<!-- devnote v1 -->\n<article data-id="n_bbbbbbbbbbbb"><h1>나</h1><h2 data-id="h_222222222222">설치</h2></article>\n',
      "x.assets",
      "2-",
      { links, noteId: "n_bbbbbbbbbbbb" },
    );
    const resolved = resolveHeadingLinks(`${first.markdown}\n\n${second.markdown}`, { links, noteId: "" });
    expect(resolved.markdown).toBe("# 가\n\n## 설치\n\n[나의 설치](#설치-1) 밖\n\n# 나\n\n## 설치");
    expect(resolved.lost).toBe(true);
  });
});

describe("withMarkdownToc", () => {
  it("노트 하나: 제목 줄 아래에 그 노트의 제목들을 GitHub 앵커로 단다. 코드블록 안 # 은 제목이 아니다", () => {
    const markdown = "# 노트\n\n## 1. 설치 *방법*\n\n```bash\n# 주석\n```\n\n### 세부\n\n## 1. 설치 *방법*";
    expect(withMarkdownToc(markdown, false)).toBe(
      "# 노트\n\n**목차**\n\n- [1. 설치 *방법*](#1-설치-방법)\n  - [세부](#세부)\n- [1. 설치 *방법*](#1-설치-방법-1)" + markdown.slice("# 노트".length),
    );
  });

  it("여러 노트: 맨 위에 노트 제목과 그 아래 한 단계", () => {
    const toc = withMarkdownToc("# 가\n\n## 가-1\n\n### 깊음\n\n# 나", true);
    expect(toc.startsWith("**목차**\n\n- [가](#가)\n  - [가-1](#가-1)\n- [나](#나)\n\n# 가")).toBe(true);
  });

  it("제목이 없으면 그대로", () => {
    expect(withMarkdownToc("# 노트\n\n본문", false)).toBe("# 노트\n\n본문");
  });
});
