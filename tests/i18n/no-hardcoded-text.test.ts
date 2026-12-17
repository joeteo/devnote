import { readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

/**
 * 화면 문구는 메시지 묶음(messages/)에만 둔다. 소스의 글자·JSX 글에 한글이 있으면 옮기지 않은 문구다.
 * 주석은 보지 않는다. 한글을 다루는 코드(입력기·조사·검색)는 ALLOWED 에 까닭과 함께 둔다
 */
const ROOT = join(__dirname, "../..");
const SOURCE = join(ROOT, "src");
const HANGUL = /[ᄀ-ᇿ㄰-㆏가-힣]/;

/** 한글을 글자로 다루는 코드. 파일 경로(src 기준) → 까닭 */
const ALLOWED: Readonly<Record<string, string>> = {
  "shared/i18n/locales.ts": "언어 고르기의 언어 이름은 그 언어로 적는다",
  "shared/i18n/korean.ts": "한국어 조사 규칙",
  "shared/i18n/hangul-keyboard.ts": "두벌식 자판 글쇠표",
  "renderer/image-editor/migrate-v1.ts": "버전 1 글상자 폭을 어림할 때 한글을 넓은 글자로 센다",
  "shared/vault-model/folder-reference.ts": "폴더 경로 꼬리표는 어느 언어로 붙여 넣어도 떼야 해서 모든 언어 것을 한곳에 둔다",
};

function isMessageFile(path: string): boolean {
  return path.split("/").includes("messages");
}

function sourceFiles(directory: string): string[] {
  return readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) return sourceFiles(path);
    return /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith(".d.ts") ? [path] : [];
  });
}

/** 한글이 든 글자·템플릿·JSX 글·정규식의 줄 번호와 내용 */
function hangulLiterals(path: string): string[] {
  const source = ts.createSourceFile(path, readFileSync(path, "utf8"), ts.ScriptTarget.Latest, true, path.endsWith("x") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const found: string[] = [];
  const visit = (node: ts.Node): void => {
    if (
      ts.isStringLiteral(node) ||
      ts.isNoSubstitutionTemplateLiteral(node) ||
      ts.isTemplateHead(node) ||
      ts.isTemplateMiddle(node) ||
      ts.isTemplateTail(node) ||
      ts.isJsxText(node) ||
      ts.isRegularExpressionLiteral(node)
    ) {
      if (HANGUL.test(node.getText(source))) {
        const line = source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1;
        found.push(`${line}: ${node.getText(source).trim().slice(0, 80)}`);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

describe("화면 문구", () => {
  it("메시지 묶음 밖의 소스에 한글 문구가 없다", () => {
    const problems: string[] = [];
    for (const path of sourceFiles(SOURCE)) {
      const name = relative(SOURCE, path).split(sep).join("/");
      if (isMessageFile(name) || name in ALLOWED) continue;
      for (const literal of hangulLiterals(path)) problems.push(`src/${name}:${literal}`);
    }
    expect(problems).toEqual([]);
  });
});
