import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { SearchIndex, snippetAround } from "@main/search/search-index.js";
import { parseSearchQuery } from "@shared/search/query.js";
import type { NoteText } from "@main/search/note-text.js";

let index: SearchIndex;

function put(path: string, categoryPath: string, categoryTitles: string, text: Partial<NoteText> & { readonly title: string }, problem: string | null = null): void {
  index.upsert({
    path,
    categoryPath,
    fileName: path.split("/").pop() ?? "",
    categoryTitles,
    mtimeMs: 1,
    size: 1,
    text: { id: `n_${path.length.toString().padStart(12, "0")}`, body: "", code: "", captions: "", links: [], headingIds: [], headingLinks: [], ...text },
    problem,
  });
}

const find = (input: string, scope?: string) => index.search(parseSearchQuery(input), scope === undefined ? {} : { scope }).map((hit) => hit.title);

beforeEach(() => {
  index = SearchIndex.inMemory();
  put("notes/hw/a.html", "hw", "하드웨어", { title: "I2C 메모", body: "클럭타이밍문제가 있었다\n두 번째 줄" });
  put("notes/hw/deep/b.html", "hw/deep", "하드웨어 / 심화", { title: "타이밍 정리", code: "timing_check();" });
  put("notes/sw/c.html", "sw", "소프트웨어", { title: "WSL 설치", body: "클럭 스트레칭은 상관없다", captions: "설치 화면" });
});

afterEach(() => index.close());

describe("검색 색인", () => {
  it('"타이밍" 으로 "클럭타이밍문제" 가 걸린다(한국어 부분 일치)', () => {
    expect(find("타이밍")).toContain("I2C 메모");
  });

  it("제목에서 찾은 노트가 본문에서 찾은 노트보다 앞선다", () => {
    expect(find("타이밍")).toEqual(["타이밍 정리", "I2C 메모"]);
  });

  it("두 글자 이하는 LIKE 로 찾는다", () => {
    expect(find("클럭").sort()).toEqual(["I2C 메모", "WSL 설치"]);
    expect(find("설치")).toEqual(["WSL 설치"]);
  });

  it("낱말은 모두 들어 있어야 하고, 따옴표는 이어진 문구만", () => {
    expect(find("클럭 상관")).toEqual(["WSL 설치"]);
    expect(find('"클럭 스트레칭"')).toEqual(["WSL 설치"]);
    expect(find('"스트레칭 클럭"')).toEqual([]);
  });

  it("필드 접두사와 카테고리 범위", () => {
    expect(find("코드: timing")).toEqual(["타이밍 정리"]);
    expect(find("제목: 클럭")).toEqual([]);
    expect(find("캡션: 화면")).toEqual(["WSL 설치"]);
    expect(find("타이밍", "hw/deep")).toEqual(["타이밍 정리"]);
    expect(find("타이밍", "h")).toEqual([]);
  });

  it("카테고리 경로로도 찾고, 어느 칸에서 찾았는지 알려 준다", () => {
    const [hit] = index.search(parseSearchQuery("심화"));
    expect(hit?.title).toBe("타이밍 정리");
    expect(hit?.fields).toEqual(["category"]);
    expect(index.search(parseSearchQuery("화면"))[0]?.fields).toEqual(["captions"]);
  });

  it("찾은 줄을 모두 보이고(노트마다 5줄까지), 줄 안에서 찾은 부분을 표시한다", () => {
    const [hit] = index.search(parseSearchQuery("타이밍문제"));
    expect(hit?.lines.map((line) => line.snippet.text)).toEqual(["클럭타이밍문제가 있었다"]);
    expect(hit?.lines[0]?.snippet.ranges).toEqual([[2, 7]]);
    put("notes/many.html", "", "", { title: "여러 줄", body: Array.from({ length: 7 }, (_, i) => "레지스터 " + i).join("\n") });
    const [many] = index.search(parseSearchQuery("레지스터"));
    expect(many?.lines).toHaveLength(5);
    expect(many?.moreLines).toBe(2);
    expect(many?.lines[1]?.text).toBe("레지스터 1");
    expect(snippetAround("앞".repeat(40) + "찾을말", ["찾을말"])?.cutBefore).toBe(true);
  });

  it("지우면 더 나오지 않는다", () => {
    index.remove("notes/hw/a.html");
    expect(find("타이밍")).toEqual(["타이밍 정리"]);
  });

  it("백링크: 이 노트를 가리키는 노트들", () => {
    put("notes/x.html", "", "", { title: "가리키는 노트", links: ["n_target000001"] });
    put("notes/y.html", "", "", { title: "또 가리키는 노트", links: ["n_target000001", "n_other0000001"] });
    expect(index.backlinks("n_target000001").map((note) => note.title)).toEqual(["가리키는 노트", "또 가리키는 노트"]);
    index.remove("notes/x.html");
    expect(index.backlinks("n_target000001").map((note) => note.title)).toEqual(["또 가리키는 노트"]);
  });

  it("제목 ID 를 노트마다 알고, 그 제목이 없는 제목 링크만 깨진 링크로 꼽는다", () => {
    put("notes/t.html", "", "", { id: "n_target000001", title: "대상", headingIds: ["h_000000000001"] });
    put("notes/f.html", "", "", {
      id: "n_from00000001",
      title: "가리키는 노트",
      headingLinks: [
        { noteId: "n_target000001", headingId: "h_000000000001", text: "있는 제목" },
        { noteId: "n_target000001", headingId: "h_000000000002", text: "없는 제목" },
        { noteId: "n_gone00000001", headingId: "h_000000000001", text: "노트가 없음" },
      ],
    });
    expect(index.headingIds("n_target000001")).toEqual(["h_000000000001"]);
    expect(index.headingIds("n_gone00000001")).toBeNull();
    expect(index.brokenHeadingLinks()).toEqual([{ fromId: "n_from00000001", text: "없는 제목", toId: "n_target000001", headingId: "h_000000000002" }]);
    put("notes/t.html", "", "", { id: "n_target000001", title: "대상", headingIds: ["h_000000000001", "h_000000000002"] });
    expect(index.brokenHeadingLinks()).toEqual([]);
  });

  it("저장 형식에 맞지 않는 노트를 이유와 함께 모아 보인다", () => {
    put("notes/a.html", "", "", { title: "멀쩡한 노트" });
    put("notes/b.html", "", "", { title: "망가진 노트" }, "허용되지 않은 태그: font 외 1곳");
    expect(index.unreadable()).toEqual([
      { id: expect.stringMatching(/^n_/), title: "망가진 노트", categoryPath: "", fileName: "b.html", reason: "허용되지 않은 태그: font 외 1곳" },
    ]);
    put("notes/b.html", "", "", { title: "망가진 노트" });
    expect(index.unreadable()).toEqual([]);
  });
});
