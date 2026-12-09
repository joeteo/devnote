import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { coreVersion, parseInline, parseReleaseNotes, shouldAnnounce, type VersionNotes } from "../../src/shared/release-notes.js";

describe("릴리스 노트 읽기", () => {
  it("굵은 제목 항목은 주요 변경, 굵은 글만 있는 항목 아래 목록은 작은 수정이다", () => {
    const notes = parseReleaseNotes(
      ["- **Copy images.** Right-click and choose **Copy image**.", "- **Run `npm` faster.**", "- **Smaller fixes**", "  - One fix.", "  - Two", "    continued."].join("\n"),
    );
    expect(notes.highlights).toEqual([
      {
        title: "Copy images.",
        body: [
          { text: "Right-click and choose ", style: "plain" },
          { text: "Copy image", style: "bold" },
          { text: ".", style: "plain" },
        ],
      },
      { title: "Run `npm` faster.", body: [] },
    ]);
    expect(notes.fixes).toEqual([[{ text: "One fix.", style: "plain" }], [{ text: "Two continued.", style: "plain" }]]);
  });

  it("작은 수정만 있으면 주요 변경이 없다", () => {
    const notes = parseReleaseNotes("- **작은 수정**\n  - 고친 것\n");
    expect(notes.highlights).toEqual([]);
    expect(notes.fixes).toHaveLength(1);
  });

  it("코드와 닫히지 않은 표시", () => {
    expect(parseInline("Use `edit_note` with **bold")).toEqual([
      { text: "Use ", style: "plain" },
      { text: "edit_note", style: "code" },
      { text: " with **bold", style: "plain" },
    ]);
  });

  it("앱에 묶는 노트는 이번 판(package.json 버전)의 것 하나이고, 영어·한국어 항목 수가 같다", () => {
    // 버전을 올리고 노트를 새로 쓰지 않으면 여기서 걸린다
    const root = join(__dirname, "../..");
    const version = (JSON.parse(readFileSync(join(root, "package.json"), "utf8")) as { version: string }).version;
    expect(readdirSync(join(root, "release-notes"))).toEqual([version]);
    const [en, ko] = ["en", "ko"].map((locale) => parseReleaseNotes(readFileSync(join(root, "release-notes", version, `${locale}.md`), "utf8")));
    expect(en!.highlights.length).toBe(ko!.highlights.length);
    expect(en!.fixes.length).toBe(ko!.fixes.length);
  });
});

describe("새 기능 안내", () => {
  const notes = (version: string, highlights: number): VersionNotes => ({
    version,
    notes: { highlights: Array.from({ length: highlights }, () => ({ title: "New.", body: [] })), fixes: [[{ text: "Fix.", style: "plain" }]] },
  });
  const updated = { settingsExisted: true, lastRunVersion: "0.2.3", currentVersion: "0.2.4" };

  it("업데이트 뒤 첫 실행이면 지금 버전의 노트를 보인다. 지난 버전을 모르면(0.2.2 이하) 업데이트로 본다", () => {
    expect(shouldAnnounce(updated, notes("0.2.4", 1))).toBe(true);
    expect(shouldAnnounce({ ...updated, lastRunVersion: null }, notes("0.2.4", 1))).toBe(true);
  });

  it("처음 설치, 같은 버전, 작은 수정만 있는 판은 보이지 않는다", () => {
    expect(shouldAnnounce({ ...updated, settingsExisted: false }, notes("0.2.4", 1))).toBe(false);
    expect(shouldAnnounce({ ...updated, lastRunVersion: "0.2.4" }, notes("0.2.4", 1))).toBe(false);
    expect(shouldAnnounce(updated, notes("0.2.4", 0))).toBe(false);
  });

  it("앱에 든 노트가 지금 버전의 것이 아니면 보이지 않는다", () => {
    expect(shouldAnnounce(updated, notes("0.2.3", 1))).toBe(false);
    expect(shouldAnnounce(updated, null)).toBe(false);
  });

  it("버전 뒤에 붙은 이름은 떼고 맞춘다", () => {
    expect(coreVersion("0.2.3-image-marks")).toBe("0.2.3");
    expect(shouldAnnounce({ ...updated, currentVersion: "0.2.4-test" }, notes("0.2.4", 1))).toBe(true);
  });
});
