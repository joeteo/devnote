// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { markdownToEditorHtml } from "../../src/renderer/editor/markdown-import.js";
import { resolveCodeLanguage } from "../../src/shared/render/code-languages.js";

describe("언어 없는 마크다운 펜스", () => {
  it("감지되면 그 언어로 넣는다", () => {
    expect(markdownToEditorHtml("```\nHAL_Delay(100);\n```")).toContain('<code data-lang="c">HAL_Delay(100);</code>');
  });

  it("감지되지 않으면 일반 텍스트", () => {
    expect(markdownToEditorHtml("```\n[00:01] boot ok\n```")).toContain('<code data-lang="text">');
  });

  it("언어가 적힌 펜스는 그 언어", () => {
    expect(markdownToEditorHtml("```bash\nHAL_Delay(100);\n```")).toContain('<code data-lang="bash">');
  });
});

describe("VS Code 언어 이름", () => {
  it("shellscript·jsonc 를 목록 언어로", () => {
    expect(resolveCodeLanguage("shellscript")).toBe("bash");
    expect(resolveCodeLanguage("jsonc")).toBe("json");
  });
});
