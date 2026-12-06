import { existsSync } from "node:fs";
import { readdir, readFile } from "node:fs/promises";
import { join, resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { documentProblem, readDocumentMeta, validateDocument } from "@shared/schema/index.js";
import { LOCALES } from "@shared/i18n/index.js";

/** 새 Vault 에 복사하는 샘플(resources/sample-vault/<언어>). 앱이 그대로 읽을 수 있어야 한다 */
const SAMPLES = resolve(__dirname, "../../resources/sample-vault");

async function noteFiles(directory: string): Promise<string[]> {
  const found: string[] = [];
  for (const entry of await readdir(directory, { withFileTypes: true })) {
    const path = join(directory, entry.name);
    if (entry.isDirectory()) found.push(...(await noteFiles(path)));
    else if (entry.name.endsWith(".html") && !entry.name.startsWith("_")) found.push(path);
  }
  return found;
}

describe.each(LOCALES)("샘플 노트 (%s)", (language) => {
  const ROOT = join(SAMPLES, language);

  it("모든 노트가 저장 형식에 맞고, 링크·그림·다이어그램이 샘플 안에서 이어진다", async () => {
    const files = await noteFiles(join(ROOT, "notes"));
    expect(files.length).toBeGreaterThanOrEqual(2);
    const notes = await Promise.all(files.map((path) => readFile(path, "utf8")));
    const ids = new Set(notes.map((html) => readDocumentMeta(html)?.id));
    for (const html of notes) {
      expect(validateDocument(html)).toEqual({ ok: true });
      expect(documentProblem(html)).toBeNull();
      for (const [, target] of html.matchAll(/href="note:\/\/(n_[^"]+)"/g)) expect(ids.has(target)).toBe(true);
      for (const [, image] of html.matchAll(/data-img="(img_[^"]+)"/g)) {
        for (const file of ["original.png", "composite.png", "scene.json"]) expect(existsSync(join(ROOT, "assets", image ?? "", file))).toBe(true);
      }
      for (const [diagram] of html.matchAll(/<figure data-diagram="mermaid"[^>]*>/g)) expect(diagram).toMatch(/data-id="dg_/);
    }
  });

  it("앱이 만드는 파일(설정·버전·색인)은 담지 않는다", async () => {
    expect((await readdir(ROOT)).sort()).toEqual(["assets", "notes"]);
  });
});