import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { TreeCategory } from "../../src/main/vault/index.js";
import { createDispatcher, ToolError, type ToolSpec } from "../../src/mcp/protocol.js";
import { joinNote, splitNote } from "../../src/mcp/note-parts.js";
import { noteMaterial } from "../../src/mcp/note-material.js";
import { VaultAccess } from "../../src/mcp/vault-access.js";
import type { AppJobs, MarksDrawing } from "../../src/mcp/app-jobs.js";
import type { ToolContext } from "../../src/mcp/tool-context.js";
import { readTools } from "../../src/mcp/tools/read-tools.js";
import { writeTools } from "../../src/mcp/tools/write-tools.js";
import { historyTools } from "../../src/mcp/tools/history-tools.js";
import { appTools } from "../../src/mcp/tools/app-tools.js";
import { imageTools } from "../../src/mcp/tools/image-tools.js";
import { INSTRUCTIONS } from "../../src/mcp/style-guide.js";
import { outlineOf, readableBody, sectionOf } from "../../src/mcp/note-parts.js";
import { figureSourcesOf, withPlacedImages } from "../../src/mcp/figure-sources.js";

// 실제 디스크·검색 색인을 쓰는 통합 시험이라 PC 가 바쁘면 기본 5초를 넘을 수 있다
vi.setConfig({ testTimeout: 30_000 });

const INFO = { name: "devnote", version: "0", instructions: "안내" };

describe("MCP 프로토콜", () => {
  const echo: ToolSpec = { name: "echo", title: "따라 하기", description: "", inputSchema: { type: "object" }, readOnly: true, run: async (args) => String(args["text"]) };
  const fail: ToolSpec = { name: "fail", title: "실패", description: "", inputSchema: { type: "object" }, readOnly: false, run: async () => { throw new ToolError("고칠 곳"); } };
  const dispatch = createDispatcher(INFO, [echo, fail]);

  it("클라이언트가 고른 판을 알면 그 판으로, 모르면 가장 새 판으로 답한다", async () => {
    expect(await dispatch("initialize", { protocolVersion: "2025-03-26" })).toMatchObject({ protocolVersion: "2025-03-26", instructions: "안내" });
    expect(await dispatch("initialize", { protocolVersion: "1999-01-01" })).toMatchObject({ protocolVersion: "2025-11-25" });
  });

  it("도구 목록에 읽기 전용 표시를 붙인다", async () => {
    const list = (await dispatch("tools/list", {})) as { tools: { name: string; annotations: { readOnlyHint: boolean } }[] };
    expect(list.tools.map((tool) => [tool.name, tool.annotations.readOnlyHint])).toEqual([["echo", true], ["fail", false]]);
  });

  it("도구 실패는 isError 결과로, 없는 도구는 오류로 돌려준다", async () => {
    expect(await dispatch("tools/call", { name: "echo", arguments: { text: "가" } })).toEqual({ content: [{ type: "text", text: "가" }], isError: false });
    expect(await dispatch("tools/call", { name: "fail", arguments: {} })).toEqual({ content: [{ type: "text", text: "고칠 곳" }], isError: true });
    await expect(dispatch("tools/call", { name: "없음" })).rejects.toThrow("Unknown tool");
  });
});

describe("노트 조각", () => {
  const file = '<!-- devnote v1 -->\n<article data-id="n_000000000000">\n  <h1>제목</h1>\n  <p>본문</p>\n</article>\n';

  it("본문만 떼고 되붙인다", () => {
    const parts = splitNote(file);
    expect(parts.body).toBe("  <p>본문</p>");
    expect(joinNote(parts, "<p>새 본문</p>")).toContain("<h1>제목</h1>\n<p>새 본문</p>\n</article>");
  });

  it("재가공 재료: 제목 구조·블록·이미지 경로", () => {
    const material = noteMaterial(
      '<article data-id="n_000000000000"><h1>t</h1><h2>개요</h2><p>전류 <span data-math="I=V/R"></span></p><ul><li>하나<ul><li>둘</li></ul></li></ul><figure data-img="img_000000000001"><img src="x" width="10" height="20"><figcaption>화면</figcaption></figure></article>',
      (id) => `C:/v/assets/${id}/composite.png`,
    );
    expect(material.outline).toEqual([{ level: 1, text: "개요" }]);
    expect(material.blocks).toEqual([
      { type: "heading", level: 1, text: "개요" },
      { type: "paragraph", text: "전류 $I=V/R$" },
      { type: "list", ordered: false, items: [{ depth: 0, text: "하나" }, { depth: 1, text: "둘" }] },
      { type: "image", id: "img_000000000001", caption: "화면", path: "C:/v/assets/img_000000000001/composite.png", width: 10, height: 20 },
    ]);
  });
});

describe("노트 절과 그림 경로", () => {
  const body = ["  <p>머리말</p>", "  <h2>설치</h2>", "  <p>a</p>", "  <h3>세부</h3>", "  <p>b</p>", "  <h2>설정 &amp; 포트</h2>", "  <p>c</p>"].join("\n");

  it("목차는 맨 위 제목만, 절은 같거나 높은 단계의 다음 제목 전까지", () => {
    expect(outlineOf(body).map((item) => [item.index, item.level, item.text])).toEqual([
      [0, 2, "(before the first heading)"],
      [1, 2, "설치"],
      [2, 3, "세부"],
      [3, 2, "설정 & 포트"],
    ]);
    expect(sectionOf(body, "설치")).toBe(["<h2>설치</h2>", "<p>a</p>", "<h3>세부</h3>", "<p>b</p>"].join("\n"));
    expect(sectionOf(body, "설정 & 포트")).toBe(["<h2>설정 &amp; 포트</h2>", "<p>c</p>"].join("\n"));
    expect(sectionOf(body, "0")).toBe("<p>머리말</p>");
    expect(() => sectionOf(body, "설")).toThrow("2 headings match");
    expect(outlineOf("  <p>제목 없음</p>")).toEqual([]);
  });

  it("맨 숫자가 outline 번호와 제목 글의 번호로 다른 절을 가리키면 둘 다 알린다", () => {
    const numbered = ["  <h2>1. 개요</h2>", "  <h3>1.1 범위</h3>", "  <h2>2. 설치</h2>", "  <h2>3. 설정</h2>", "  <p>c</p>"].join("\n");
    expect(() => sectionOf(numbered, "3")).toThrow('outline number 3 is "2. 설치", but "3. 설정" (outline number 4) has 3 in its text');
    expect(sectionOf(numbered, "4")).toBe(["<h2>3. 설정</h2>", "<p>c</p>"].join("\n"));
    expect(sectionOf(numbered, "1")).toContain("<h2>1. 개요</h2>");
    expect(sectionOf(body, "2")).toBe("<h3>세부</h3>\n<p>b</p>");
  });

  it("보기 형식은 줄 앞 들여쓰기·img src·글의 &gt; 를 빼고, pre 안 줄은 그대로 둔다", () => {
    const stored = [
      "  <ul>",
      "    <li>a -&gt; b</li>",
      "  </ul>",
      '  <figure data-img="img_000000000001">',
      '    <img src="../../assets/img_000000000001/composite.png" width="3" height="4">',
      "  </figure>",
      '  <pre><code data-lang="c">if (x &lt; y) {',
      "    p-&gt;next = q;",
      "}</code></pre>",
      "  <p>끝</p>",
    ].join("\n");
    expect(readableBody(stored)).toBe(
      [
        "<ul>",
        "<li>a -> b</li>",
        "</ul>",
        '<figure data-img="img_000000000001">',
        '<img src="" width="3" height="4">',
        "</figure>",
        '<pre><code data-lang="c">if (x &lt; y) {',
        "    p->next = q;",
        "}</code></pre>",
        "<p>끝</p>",
      ].join("\n"),
    );
  });

  it("그림 경로를 모으고 data-img 그림으로 바꾼다", () => {
    const html = '<figure data-src="C:\\a&amp;b.png" data-width="50"><img src="x"><figcaption>가</figcaption></figure><figure data-img="img_000000000009"><img src=""></figure><figure data-src="C:\\a&amp;b.png"></figure>';
    const [source] = figureSourcesOf(html);
    expect(figureSourcesOf(html).map((item) => item.path)).toEqual(["C:\\a&b.png"]);
    expect(withPlacedImages(html, new Map([[source?.key ?? "", { imageId: "img_00000000000a", width: 3, height: 4 }]]))).toBe(
      '<figure data-img="img_00000000000a" data-width="50"><img src="" width="3" height="4"><figcaption>가</figcaption></figure><figure data-img="img_000000000009"><img src=""></figure><figure data-img="img_00000000000a"><img src="" width="3" height="4"></figure>',
    );
  });
});

/** 1×1 투명 PNG */
const ONE_PIXEL_PNG = "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

describe("MCP 도구(Vault)", () => {
  let root: string;
  let context: ToolContext;
  let tools: Map<string, ToolSpec>;
  const opened: string[] = [];
  const drawings: MarksDrawing[][] = [];
  const jobs: AppJobs = {
    convertImage: async () => {
      throw new ToolError("읽지 못함");
    },
    exportNotes: async () => ({ path: "", bytes: 0, noteCount: 0, warnings: [] }),
    openNote: async (noteId) => {
      opened.push(noteId);
    },
    // 엔진(화면)은 E2E 가 본다. 여기서는 맡긴 일과 결과 저장만 본다: 표시 하나를 사각형 요소 하나로 둔다
    drawMarks: async (_bodyFont, images) => {
      drawings.push([...images]);
      return images.map((image) => {
        const kept = image.edits.clear || image.scene.version !== 2 ? [] : image.scene.elements;
        const added = image.edits.add.map((mark, index) => ({ id: `m${drawings.length}-${index}`, type: "rectangle", x: "x" in mark ? mark.x : 0, y: "y" in mark ? mark.y : 0, width: 10, height: 10 }));
        const crop = image.edits.crop === undefined ? image.scene.crop : image.edits.crop;
        const canvas = image.scene.version === 2 && image.scene.canvas === true ? { canvas: true as const } : {};
        return { scene: { version: 2, base: image.scene.base, crop, elements: [...kept, ...added], ...canvas }, png: Buffer.from(ONE_PIXEL_PNG, "base64"), width: crop?.w ?? image.scene.base.w, height: crop?.h ?? image.scene.base.h, warnings: [], pictures: [] };
      });
    },
  };
  const call = (name: string, args: Record<string, unknown>): Promise<string> => {
    const tool = tools.get(name);
    if (tool === undefined) throw new Error(name);
    return tool.run(args);
  };

  beforeEach(async () => {
    root = await mkdtemp(join(tmpdir(), "devnote-mcp-"));
    await writeFile(join(root, "vault.json"), JSON.stringify({ schemaVersion: 1, createdAt: "2026-12-01T00:00:00.000Z", appearance: { bodyFont: null, bodyFontSize: 15 } }));
    context = { vault: new VaultAccess({ pinnedVault: root, userData: null }), jobs };
    tools = new Map([...readTools(context), ...writeTools(context), ...imageTools(context), ...historyTools(context), ...appTools(context)].map((tool) => [tool.name, tool]));
  });

  afterEach(async () => {
    await context.vault.close();
    await rm(root, { recursive: true, force: true });
  });

  it("Vault 가 아닌 폴더는 열지 않는다", async () => {
    const other = await mkdtemp(join(tmpdir(), "devnote-not-vault-"));
    const access = new VaultAccess({ pinnedVault: other, userData: null });
    await expect(access.open()).rejects.toThrow("Not a DevNote vault");
    await rm(other, { recursive: true, force: true });
  });

  it("안내문과 도구 설명은 AI 도구가 자르는 4,096자 안이다", () => {
    expect(INSTRUCTIONS.length).toBeLessThanOrEqual(4096);
    for (const tool of tools.values()) expect(tool.description.length, tool.name).toBeLessThanOrEqual(4096);
  });

  it("작성 가이드는 글과 그림을 나눠 주고, all 이면 함께 준다", async () => {
    const text = await call("get_style_guide", {});
    expect(text).toContain("## 1. Body HTML format");
    expect(text).not.toContain("## 5. Marks on images");
    expect(text).toContain('part "images"');
    const images = await call("get_style_guide", { part: "images" });
    expect(images).toMatch(/^## 5\. Marks on images[\s\S]*## 6\. Canvas[\s\S]*Mark fields/);
    expect(images).not.toContain("## 1. Body HTML format");
    const all = await call("get_style_guide", { part: "all" });
    expect(all).toContain("## 4. Export");
    expect(all).toContain(images);
    await expect(call("get_style_guide", { part: "모름" })).rejects.toThrow("part must be one of");
  });

  it("긴 노트는 찾은 결과에 크기를 알려 필요한 절만 읽게 한다", async () => {
    const section = (name: string): string => `<h2>${name}</h2><p>${"설명 ".repeat(900)}</p>`;
    const long = /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "보드 설명", body: section("전원") + section("클럭") }))?.[1] ?? "";
    await call("create_note", { folder: "", title: "보드 메모", body: "<h2>전원</h2><p>짧다</p><h2>클럭</h2><p>짧다</p>" });
    const hint = /Long note: \d+ characters in 2 sections\. Read the outline/;
    expect(await call("find", { id: long })).toMatch(hint);
    const found = await call("search_notes", { query: "보드", field: "title" });
    expect(found).toMatch(hint);
    expect(found.match(/Long note/g)).toHaveLength(1);
  });

  it("읽지 못한 그림은 어느 파일인지 모두 알리고 아무것도 넣지 않는다", async () => {
    const files = ["a", "b"].map((name) => join(root, `${name}.jpg`));
    for (const path of files) await writeFile(path, "그림이 아님");
    const body = files.map((path) => `<figure data-src="${path}"><figcaption>x</figcaption></figure>`).join("");
    const failure = await call("create_note", { folder: "", title: "깨진 그림", body }).catch((cause: unknown) => String(cause));
    for (const path of files) expect(failure).toContain(`- ${path}: 읽지 못함`);
    expect(await call("get_tree", {})).not.toContain("깨진 그림");
  });

  it("없는 노트 ID 는 지금 연 Vault 경로와 함께 알린다(다른 Vault 에서 복사한 ID)", async () => {
    await expect(call("read_note", { id: "다른 노트 (n_0123456789ab)" })).rejects.toThrow(`It isn't in the vault DevNote has open (${root}).`);
  });

  it("check_notes 는 앱이 읽지 못하는 노트와 고칠 곳을 알리고, 고치면 빠진다", async () => {
    expect(await call("check_notes", {})).toContain("No unreadable notes");
    const created = await call("create_note", { folder: "", title: "옛 노트", body: "<p>본문</p>" });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    // 다른 프로그램이 형식 밖의 태그를 넣었다
    const fileName = (await readdir(join(root, "notes"))).find((name) => name.endsWith(".html")) ?? "";
    const file = join(root, "notes", fileName);
    await writeFile(file, (await readFile(file, "utf8")).replace("<p>본문</p>", "<p><font color=\"red\">본문</font></p>"));

    const report = await call("check_notes", {});
    expect(report).toContain(`옛 노트 (${id})`);
    expect(report).toContain("font");
    await call("write_note", { id, body: "<p>본문</p>" });
    expect(await call("check_notes", {})).toContain("No unreadable notes");
  });

  it("본문이 형식에 맞지 않으면 노트를 만들지 않는다", async () => {
    await expect(call("create_note", { folder: "", title: "틀림", body: "<div>모름</div>" })).rejects.toThrow("don't match the DevNote format");
    expect(await call("get_tree", {})).not.toContain("틀림");
  });

  it("edit_note 는 여러 곳이면 거부하고, replace_all 이면 모두 바꾼다", async () => {
    const created = await call("create_note", { folder: "", title: "반복", body: "<p>값</p><p>값</p>" });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    await expect(call("edit_note", { id, edits: [{ old_text: "값", new_text: "새 값" }] })).rejects.toThrow("appears 2 times");
    await expect(call("edit_note", { id, edits: [{ old_text: "없는 글", new_text: "x" }] })).rejects.toThrow("Couldn't find old_text");
    expect(await call("edit_note", { id, edits: [{ old_text: "값", new_text: "새 값", replace_all: true }] })).toContain("(2 replacements)");
    expect(await call("read_note", { id })).toContain("<p>새 값</p>");
  });

  it("edit_note 는 여러 곳을 차례로 한 번에 고치고, 하나라도 못 찾으면 아무것도 저장하지 않는다", async () => {
    const created = await call("create_note", { folder: "", title: "여러 곳", body: "<h2>설치</h2><p>하나</p><h2>설정</h2><p>둘</p>" });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    await expect(call("edit_note", { id, edits: [{ old_text: "하나", new_text: "첫째" }, { old_text: "없음", new_text: "x" }] })).rejects.toThrow("edits[1].old_text");
    expect(await call("read_note", { id })).toContain("<p>하나</p>");
    // 뒤 항목은 앞 항목을 적용한 본문에서 찾는다
    expect(await call("edit_note", { id, edits: [{ old_text: "하나", new_text: "첫째" }, { old_text: "첫째", new_text: "1번" }, { old_text: "둘", new_text: "2번" }] })).toContain("Applied 3 edits");
    const body = await call("read_note", { id });
    expect(body).toContain("<p>1번</p>");
    expect(body).toContain("<p>2번</p>");
    await expect(call("edit_note", { id, edits: [] })).rejects.toThrow("edits is required");
  });

  it("본문에 그림 파일 경로(data-src)를 쓰면 저장하며 가져온다. 파일이 없으면 아무것도 넣지 않는다", async () => {
    const picture = join(root, "..", `devnote-mcp-picture-${Date.now()}.png`);
    await writeFile(picture, Buffer.from(ONE_PIXEL_PNG, "base64"));
    try {
      const created = await call("create_note", { folder: "", title: "그림", body: `<p>위</p><figure data-src="${picture}"><figcaption>화면</figcaption></figure>` });
      const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      const body = await call("read_note", { id });
      const imageId = /data-img="(img_[0-9a-f]{12})"/.exec(body)?.[1] ?? "";
      expect(imageId).not.toBe("");
      expect(body).not.toContain("data-src");
      expect(await readdir(join(root, "assets", imageId))).toContain("original.png");

      // edit_note 로 넣어도 같다
      await call("edit_note", { id, edits: [{ old_text: "<p>위</p>", new_text: `<figure data-src="${picture}"><img src="x"><figcaption>둘째</figcaption></figure>` }] });
      expect([...(await call("read_note", { id })).matchAll(/data-img="img_/g)]).toHaveLength(2);

      const before = (await readdir(join(root, "assets"))).length;
      await expect(call("edit_note", { id, edits: [{ old_text: "둘째", new_text: `셋째</figcaption></figure><figure data-src="${join(root, "없는 파일.png")}"><figcaption>x` }] })).rejects.toThrow("Image file not found");
      await expect(call("write_note", { id, body: `<figure data-src="${picture}"><figcaption>x</figcaption></figure><div>틀림</div>` })).rejects.toThrow("don't match the DevNote format");
      expect((await readdir(join(root, "assets"))).length).toBe(before);
    } finally {
      await rm(picture, { force: true });
    }
  });


  it("그림에 data-marks·data-crop 을 주면 원본은 그대로 넣고 표시를 그려 scene.json 에 남긴다. 표시가 틀리면 아무것도 넣지 않는다", async () => {
    const picture = join(root, "..", `devnote-mcp-marks-${Date.now()}.png`);
    await writeFile(picture, Buffer.from(ONE_PIXEL_PNG, "base64"));
    try {
      const marks = JSON.stringify([{ type: "rect", x: 0, y: 0, w: 1, h: 1 }, { type: "text", x: 0, y: 0, text: "a > b, it's" }]).replace(/'/g, "&#39;");
      const created = await call("create_note", {
        folder: "",
        title: "표시",
        body: `<figure data-src="${picture}" data-crop="0,0,1,1" data-marks='${marks}'><figcaption>표시함</figcaption></figure><figure data-src="${picture}"><figcaption>그대로</figcaption></figure>`,
      });
      const drawn = drawings.at(-1) ?? [];
      expect(drawn).toHaveLength(1);
      expect(drawn[0]?.edits).toMatchObject({ clear: false, crop: { x: 0, y: 0, w: 1, h: 1 }, add: [{ type: "rect" }, { type: "text", text: "a > b, it's" }] });
      expect(drawn[0]?.scene).toMatchObject({ version: 2, base: { w: 1, h: 1 }, elements: [] });
      expect(created).toMatch(/Images:\n- img_[0-9a-f]{12} \(1×1\) from .* — marks drawn; open .*composite\.png to check their positions/);
      const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      const body = await call("read_note", { id });
      expect(body).not.toMatch(/data-(src|marks|crop)/);
      const [marked = "", plain = ""] = [...body.matchAll(/data-img="(img_[0-9a-f]{12})"/g)].map((match) => match[1] ?? "");
      expect(marked).not.toBe(plain);
      const scene = JSON.parse(await readFile(join(root, "assets", marked, "scene.json"), "utf8")) as { crop: unknown; elements: unknown[] };
      expect(scene).toMatchObject({ crop: { x: 0, y: 0, w: 1, h: 1 } });
      expect(scene.elements).toHaveLength(2);
      expect(await call("read_image_marks", { image: `표시함 (${plain})` })).toContain("Marks: none");

      const before = (await readdir(join(root, "assets"))).length;
      const calls = drawings.length;
      await expect(call("create_note", { folder: "", title: "틀림", body: `<figure data-src="${picture}" data-marks='[{"type":"rect"'></figure>` })).rejects.toThrow("isn't valid JSON");
      await expect(call("create_note", { folder: "", title: "틀림", body: `<figure data-src="${picture}" data-marks='[{"type":"rect","x":0,"y":0,"w":-1,"h":1},{"type":"star"}]' data-crop="1,2"></figure>` })).rejects.toThrow(
        /Some image marks are wrong:\n- figure 1 \(.*\) data-marks\[0\]\.w: must be a number greater than 0\n- figure 1 .* data-marks\[1\]\.type: must be one of .*\n- figure 1 .* data-crop: must be \[x, y, w, h\]/,
      );
      expect((await readdir(join(root, "assets"))).length).toBe(before);
      expect(drawings.length).toBe(calls);
    } finally {
      await rm(picture, { force: true });
    }
  });

  it("edit_image_marks 는 그 노트의 그림만 고친다. 다른 노트도 쓰는 그림이면 사본을 만들고, 그림 크기가 바뀌면 노트의 그림 크기도 맞춘다", async () => {
    const picture = join(root, "..", `devnote-mcp-edit-${Date.now()}.png`);
    await writeFile(picture, Buffer.from(ONE_PIXEL_PNG, "base64"));
    try {
      const first = /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "첫 노트", body: `<figure data-src="${picture}"><figcaption>화면</figcaption></figure>` }))?.[1] ?? "";
      const shared = /data-img="(img_[0-9a-f]{12})"/.exec(await call("read_note", { id: first }))?.[1] ?? "";
      const second = /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "둘째 노트", body: `<figure data-img="${shared}"><img src="" width="1" height="1"><figcaption>같은 그림</figcaption></figure>` }))?.[1] ?? "";

      await expect(call("edit_image_marks", { note: second, image: "img_0123456789ab", add: [{ type: "counter", x: 0, y: 0 }] })).rejects.toThrow("doesn't show image img_0123456789ab");
      await expect(call("edit_image_marks", { note: first, image: shared })).rejects.toThrow("Nothing to change");
      await expect(call("edit_image_marks", { note: first, image: shared, remove: [0], add: [{ type: "rect" }] })).rejects.toThrow(/Nothing was saved\. Fix these and send again:\n- remove\[0\]: must be a mark ID.*\n- add\[0\]\.x: missing/);

      const edited = await call("edit_image_marks", { note: first, image: shared, add: [{ type: "counter", x: 0, y: 0 }], crop: [0, 0, 3, 2] });
      const copy = /own copy, (img_[0-9a-f]{12})/.exec(edited)?.[1] ?? "";
      expect(copy).not.toBe("");
      expect(edited).toContain("Crop: [0, 0, 3, 2]");
      expect(edited).toMatch(/Added or changed marks \(1 mark on the image now; .*\):\n\{"id":"m\d+-0","type":"rect"/);
      const firstBody = await call("read_note", { id: first });
      expect(firstBody).toContain(`data-img="${copy}"`);
      expect(firstBody).toMatch(/width="3" height="2"/);
      expect(await call("read_note", { id: second })).toContain(`data-img="${shared}"`);
      expect(await call("read_image_marks", { image: shared })).toContain("Marks: none");

      // 이제 이 노트만 쓰는 그림이라 사본을 만들지 않는다. 앞서 그린 표시 위에 더한다
      const again = await call("edit_image_marks", { note: first, image: copy, add: [{ type: "rect", x: 0, y: 0, w: 1, h: 1 }] });
      expect(again).toContain(`Saved the marks on image ${copy} in`);
      expect(again).not.toContain("own copy");
      // 앞서 그린 표시는 다시 적지 않는다
      expect(again).toContain("2 marks on the image now");
      expect(again.match(/^\{"id"/gm)).toHaveLength(1);
      expect(await call("read_image_marks", { image: copy })).toContain("Marks (2):");
      expect(drawings.at(-1)?.[0]?.scene).toMatchObject({ crop: { x: 0, y: 0, w: 3, h: 2 } });
    } finally {
      await rm(picture, { force: true });
    }
  }, 20_000);

  it("read_note 는 목차와 절 하나만 돌려줄 수 있고, 절 글은 edit_note 에 그대로 쓴다", async () => {
    const created = await call("create_note", { folder: "", title: "긴 노트", body: "<p>머리말</p><h2>설치</h2><p>내려받기</p><h3>Windows</h3><p>exe</p><h2>설정</h2><p>포트</p>" });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    const outline = await call("read_note", { id, outline: true });
    expect(outline).toContain("1. 설치");
    expect(outline).toContain("  2. Windows");
    expect(outline).not.toContain("포트");
    const section = (await call("read_note", { id, heading: "설치" })).split("----- Section -----\n")[1] ?? "";
    expect(section).toContain("exe");
    expect(section).not.toContain("포트");
    expect(await call("read_note", { id, heading: "3" })).toContain("포트");
    await expect(call("read_note", { id, heading: "없는 제목" })).rejects.toThrow("No heading matches");
    expect(await call("edit_note", { id, edits: [{ old_text: section, new_text: "<h2>설치</h2>\n<p>새 설치</p>" }] })).toContain("Applied 1 edit");
    expect(await call("read_note", { id })).toContain("<p>포트</p>");
  });

  it("제목 링크: 제목 글자·번호·note://#제목 으로 쓰면 제목 ID 로 바꾸고, 다른 노트에는 수정일을 바꾸지 않고 ID 만 적는다", async () => {
    const target = /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "대상", body: "<h2>설치</h2><p>a</p><h2>설정</h2><p>b</p>" }))?.[1] ?? "";
    const before = await readFile(join(root, "notes", "대상.html"), "utf8");
    const updatedBefore = /data-updated="([^"]*)"/.exec(before)?.[1];
    const created = await call("create_note", {
      folder: "",
      title: "참조",
      body: `<h2>요약</h2><p><a href="note://${target}#설정">설정 보기</a> <a href="note://${target}#1">설치 보기</a> <a href="note://#요약">위로</a></p>`,
    });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    const body = await call("read_note", { id });
    const own = /<h2 data-id="(h_[0-9a-f]{12})">요약<\/h2>/.exec(body)?.[1];
    expect(own).toBeDefined();
    expect(body).toContain(`href="note://${id}#${own}"`);
    const outline = await call("read_note", { id: target, outline: true });
    const setting = /2\. 설정 \[(h_[0-9a-f]{12})\]/.exec(outline)?.[1];
    const install = /1\. 설치 \[(h_[0-9a-f]{12})\]/.exec(outline)?.[1];
    expect(body).toContain(`href="note://${target}#${setting}"`);
    expect(body).toContain(`href="note://${target}#${install}"`);
    expect(await call("read_note", { id: target, heading: setting })).toContain("<p>b</p>");
    const after = await readFile(join(root, "notes", "대상.html"), "utf8");
    expect(/data-updated="([^"]*)"/.exec(after)?.[1]).toBe(updatedBefore);

    await expect(call("edit_note", { id, edits: [{ old_text: "위로", new_text: `<a href="note://${target}#없는 제목">x</a>` }] })).rejects.toThrow("Headings: 1. 설치, 2. 설정");
    await expect(call("edit_note", { id, edits: [{ old_text: "위로", new_text: `<a href="note://${target}#설">x</a>` }] })).rejects.toThrow("2 headings");
    expect(await call("check_notes", {})).not.toContain("broken heading link");
    // 제목을 문단으로 바꾸면 그 제목 링크는 깨진다
    await call("edit_note", { id: target, edits: [{ old_text: `<h2 data-id="${setting}">설정</h2>`, new_text: "<p>설정</p>" }] });
    const report = await call("check_notes", {});
    expect(report).toContain("1 broken heading link");
    expect(report).toContain(`"설정 보기" → "대상" (${target}#${setting})`);
  });

  it("보기 형식으로 읽은 본문을 그대로 저장하면 파일이 같고, 보기 형식 글로 고칠 수 있다", async () => {
    const picture = join(root, "그림.png");
    await writeFile(picture, Buffer.from(ONE_PIXEL_PNG, "base64"));
    const body = [
      "<ul><li>하나<ul><li>a -&gt; b</li></ul></li></ul>",
      `<figure data-src="${picture}"><figcaption>그림</figcaption></figure>`,
      '<pre><code data-lang="c">if (x &lt; y) {\n    p-&gt;next = q;\n}</code></pre>',
      '<div data-callout="tip"><p>팁 &amp; 요령</p></div>',
      "<table><tbody><tr><td>칸</td></tr></tbody></table>",
    ].join("");
    const created = await call("create_note", { folder: "", title: "보기 형식", body });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    const files = (await readdir(join(root, "notes"), { recursive: true })).filter((name) => name.endsWith(".html"));
    const path = join(root, "notes", files[0] ?? "");
    const withoutUpdated = (html: string): string => html.replace(/ data-updated="[^"]*"/, "");
    const stored = await readFile(path, "utf8");
    const shown = (await call("read_note", { id })).split("----- Body -----\n")[1] ?? "";
    expect(shown).toContain("<ul>\n<li>하나\n<ul>\n");
    expect(shown).toContain("<li>a -> b</li>");
    expect(shown).toContain("    p->next = q;");
    expect(shown).toMatch(/<img src="" /);
    await call("write_note", { id, body: shown });
    expect(withoutUpdated(await readFile(path, "utf8"))).toBe(withoutUpdated(stored));
    await call("edit_note", { id, edits: [{ old_text: "<li>하나\n<ul>\n<li>a -> b</li>", new_text: "<li>하나\n<ul>\n<li>a -> c</li>" }] });
    expect(await readFile(path, "utf8")).toContain("      <li>a -&gt; c</li>");
  });

  it("버전 목록을 보고 옛 판을 읽고 되돌린다", async () => {
    const created = await call("create_note", { folder: "", title: "버전", body: "<p>처음</p>" });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    await call("edit_note", { id, edits: [{ old_text: "처음", new_text: "나중" }] });
    const list = await call("list_versions", { id });
    const versions = [...list.matchAll(/^- (\S+) · /gm)].map((match) => match[1] ?? "");
    expect(versions.length).toBeGreaterThanOrEqual(2);
    const oldest = versions[versions.length - 1] ?? "";
    expect(await call("read_note", { id, version: oldest })).toContain("<p>처음</p>");
    await expect(call("read_note", { id, version: "없음" })).rejects.toThrow("No version");
    expect(await call("restore_version", { id, version: oldest })).toContain("Restored");
    expect(await call("read_note", { id })).toContain("<p>처음</p>");
  });

  it("그림 표시만 고쳐도 버전이 남고, 되돌리면 표시도 돌아온다", async () => {
    const picture = join(root, "..", `devnote-mcp-restore-${Date.now()}.png`);
    await writeFile(picture, Buffer.from(ONE_PIXEL_PNG, "base64"));
    try {
      const id = /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "그림 버전", body: `<figure data-src="${picture}"><figcaption>화면</figcaption></figure>` }))?.[1] ?? "";
      const image = /data-img="(img_[0-9a-f]{12})"/.exec(await call("read_note", { id }))?.[1] ?? "";
      await call("edit_image_marks", { image, add: [{ type: "rect", x: 0, y: 0, w: 1, h: 1 }], crop: [0, 0, 3, 2] });
      const versions = [...(await call("list_versions", { id })).matchAll(/^- (\S+) · \S+ · (\S+)/gm)];
      // 만든 뒤와 표시를 고친 뒤. 그림 크기를 노트에 적은 것은 따로 세지 않는다
      expect(versions.map((match) => match[2])).toEqual(["AI", "AI"]);
      await call("restore_version", { id, version: versions[1]?.[1] ?? "" });
      expect(await call("read_image_marks", { image })).toContain("Marks: none");
    } finally {
      await rm(picture, { force: true });
    }
  }, 20_000);

  it("지운 노트를 휴지통에서 보고 되살린다", async () => {
    await call("create_folder", { parent: "", title: "보관" });
    // 앱의 "경로 복사" 는 꼬리표를 붙인다. 떼지 않고 넘겨도 그 폴더다
    await call("create_folder", { parent: "보관 (DevNote 폴더)", title: "깊은곳" });
    expect(await call("get_tree", { folder: "보관/깊은곳 (DevNote folder)" })).toContain("깊은곳");
    const created = await call("create_note", { folder: "보관 (DevNote 폴더)", title: "지울 노트" });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    expect(await call("list_trash", {})).toContain("The trash is empty");
    await call("delete_note", { id });
    const trash = await call("list_trash", {});
    expect(trash).toContain('note "지울 노트" · 보관');
    const trashId = /^- (t_\S+) · /m.exec(trash)?.[1] ?? "";
    expect(await call("restore_from_trash", { id: trashId })).toContain(`"지울 노트" (${id}, folder: 보관)`);
    expect(await call("get_tree", {})).toContain("지울 노트");
    await expect(call("restore_from_trash", { id: trashId })).rejects.toThrow("No item");
  });

  it("find 는 노트를 가리키는 노트를 알리고, search_notes 는 찾을 곳을 좁힌다", async () => {
    const target = /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "UART 정리", body: "<p>속도</p>" }))?.[1] ?? "";
    await call("create_note", { folder: "", title: "참고", body: `<p><a href="note://${target}">UART 정리</a> 를 본다</p>` });
    expect(await call("find", { id: target })).toMatch(/Linked from:\n- 참고 \(n_[0-9a-f]{12}\)/);
    expect(await call("find", { id: /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "외톨이" }))?.[1] ?? "" })).toContain("Linked from: no notes");
    const everywhere = await call("search_notes", { query: "UART" });
    expect(everywhere).toContain("참고");
    const titles = await call("search_notes", { query: "UART", field: "title" });
    expect(titles).toContain("UART 정리");
    expect(titles).not.toContain("참고");
    await expect(call("search_notes", { query: "UART", field: "모름" })).rejects.toThrow("field must be one of");
  });

  it("open_in_app 은 있는 노트만 앱에 열어 달라고 한다", async () => {
    const id = /\((n_[0-9a-f]{12})/.exec(await call("create_note", { folder: "", title: "볼 노트" }))?.[1] ?? "";
    expect(await call("open_in_app", { id })).toContain("볼 노트");
    expect(opened).toEqual([id]);
    await expect(call("open_in_app", { id: "n_0123456789ab" })).rejects.toThrow("Couldn't find note");
  });

  it("다이어그램에 ID 를 주고, ID 로 찾는다", async () => {
    const created = await call("create_note", {
      folder: "",
      title: "흐름",
      body: '<figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart TD\n  A --&gt; B</code></pre><figcaption>캡션</figcaption></figure>',
    });
    const id = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
    // 앱이 붙인 다이어그램 ID 는 만든 결과에 담겨, 노트를 다시 읽지 않아도 된다
    const diagramId = /New diagram: 캡션 \((dg_[0-9a-f]{12})\)/.exec(created)?.[1] ?? "";
    expect(diagramId).not.toBe("");
    expect(await call("read_note", { id })).toContain(`data-id="${diagramId}"`);
    expect(await call("find", { id: diagramId })).toContain("캡션");
    await expect(call("find", { id: "x_1" })).rejects.toThrow("Unknown ID");

    // 고칠 때는 이번에 새로 생긴 것만 알린다
    const edited = await call("edit_note", { id, edits: [{ old_text: "</figure>", new_text: '</figure><figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart LR\n  C --&gt; D</code></pre><figcaption>둘째</figcaption></figure>' }] });
    expect(edited).toMatch(/New diagram: 둘째 \(dg_[0-9a-f]{12}\)$/);
    expect(edited).not.toContain(diagramId);
    expect(await call("edit_note", { id, edits: [{ old_text: "둘째", new_text: "둘째 그림" }] })).not.toContain("New diagram");
  }, 20_000);

  it("before·after·at 으로 노트·폴더를 놓고, 붙여 넣은 \"제목 (ID)\" 를 받는다", async () => {
    const idOf = (text: string): string => /\((n_[0-9a-f]{12})/.exec(text)?.[1] ?? "";
    await call("create_folder", { parent: "", title: "펌웨어" });
    const first = idOf(await call("create_note", { folder: "펌웨어", title: "가 개요" }));
    const last = idOf(await call("create_note", { folder: "펌웨어", title: "하 정리" }));
    // 폴더를 주지 않아도 기준이 든 폴더에 놓는다
    const middle = idOf(await call("create_note", { after: `가 개요 (${first})`, title: "UART" }));
    await call("create_note", { before: middle, title: "부트" });
    await call("create_folder", { after: last, title: "드라이버" });
    const order = async (): Promise<string[]> => [...(await call("get_tree", { folder: "펌웨어" })).matchAll(/^\s+(?:- |\[folder\] )([^(—]+?)\s*(?:\(|—)/gm)].map((match) => match[1] ?? "");
    expect(await order()).toEqual(["가 개요", "부트", "UART", "하 정리", "드라이버"]);

    expect(await call("move_note", { id: last, at: "first" })).toContain("Reordered");
    await call("move_folder", { folder: "펌웨어/드라이버", before: first });
    expect(await order()).toEqual(["하 정리", "드라이버", "가 개요", "부트", "UART"]);

    // 다른 폴더로 옮기며 기준 아래에 놓는다
    await call("create_folder", { parent: "", title: "보관" });
    const kept = idOf(await call("create_note", { folder: "보관", title: "옛 노트" }));
    await call("move_note", { id: kept, after: middle });
    expect(await order()).toEqual(["하 정리", "드라이버", "가 개요", "부트", "UART", "옛 노트"]);

    await expect(call("create_note", { folder: "보관", after: first, title: "x" })).rejects.toThrow("The anchor item is in");
    await expect(call("create_note", { before: first, at: "last", title: "x" })).rejects.toThrow("Give only one of before, after, or at");
    await expect(call("create_note", { title: "x" })).rejects.toThrow("Either folder or before/after");
    await expect(call("create_note", { title: "x", at: "first" })).rejects.toThrow("Either folder or before/after");
    await expect(call("move_note", { id: first, after: first })).rejects.toThrow("its own anchor");
  });

  describe("AI 에게 숨긴 것은 없는 것으로 답한다", () => {
    const idOf = (text: string): string => /\((n_[0-9a-f]{12})/.exec(text)?.[1] ?? "";
    const create = async (folder: string, title: string, body = "<p>글</p>"): Promise<string> => idOf(await call("create_note", { folder, title, body }));
    const fullTree = async (): Promise<TreeCategory> => (await context.vault.open()).session.tree();

    /** 앱에서 노트를 숨긴 것과 같은 저장 */
    async function hide(id: string): Promise<void> {
      const { session } = await context.vault.open();
      const find = (folder: TreeCategory): { categoryPath: string; fileName: string } | undefined => {
        for (const child of folder.children) {
          const found = child.kind === "category" ? find(child) : child.id === id ? child : undefined;
          if (found !== undefined) return found;
        }
        return undefined;
      };
      const note = find(await session.tree());
      if (note === undefined) throw new Error("숨길 노트가 없다");
      const html = await session.readNote(note.categoryPath, note.fileName);
      const saved = await session.saveNote(note.categoryPath, note.fileName, html.replace("<article", '<article data-ai="hidden"'));
      if (!saved.ok) throw new Error("숨기지 못했다");
    }
    const hideFolder = async (path: string): Promise<void> => (await context.vault.open()).session.setFolderAiHidden(path, true);

    it("트리·읽기·쓰기: 노트 수에서도 빠지고, ID 나 경로를 줘도 찾지 못한다", async () => {
      await call("create_folder", { parent: "", title: "업무" });
      await call("create_folder", { parent: "", title: "일기장" });
      const shown = await create("업무", "공개 노트");
      const secret = await create("업무", "계정 목록", "<p>비번문자열</p>");
      const diary = await create("일기장", "오늘 일", "<p>속마음</p>");
      await hide(secret);
      await hideFolder("일기장");

      const tree = await call("get_tree", {});
      expect(tree).toContain("공개 노트");
      expect(tree).toContain("path: 업무 (1 note)");
      expect(tree).not.toMatch(/계정 목록|일기장|오늘 일/);
      for (const id of [secret, diary]) {
        for (const [tool, args] of [
          ["read_note", { id }],
          ["find", { id }],
          ["write_note", { id, body: "<p>x</p>" }],
          ["delete_note", { id }],
          ["list_versions", { id }],
          ["open_in_app", { id }],
        ] as const) {
          await expect(call(tool, args), tool).rejects.toThrow("Couldn't find note");
        }
      }
      // 없는 ID 와 같은 말이라 숨긴 노트가 있는지 드러나지 않는다
      const messageFor = (id: string): Promise<string> => call("read_note", { id }).then(() => "", (cause: Error) => cause.message.replaceAll(id, "ID"));
      expect(await messageFor(secret)).toBe(await messageFor("n_0123456789ab"));
      await expect(call("get_tree", { folder: "일기장" })).rejects.toThrow("Couldn't find folder");
      await expect(call("create_note", { folder: "일기장", title: "x" })).rejects.toThrow("Couldn't find folder");
      expect(await call("read_note", { id: shown })).toContain("글");
    });

    it("검색: 숨긴 노트가 앞자리를 차지해도 limit 만큼 보이는 노트를 준다. 백링크도 뺀다", async () => {
      const target = await create("", "기준 노트");
      for (const title of ["낱말 낱말 하나", "낱말 낱말 둘", "낱말 낱말 셋"]) await hide(await create("", title, `<p>낱말 낱말 낱말 <a href="note://${target}">기준</a></p>`));
      await create("", "보이는 하나", "<p>낱말</p>");
      await create("", "보이는 둘", "<p>낱말</p>");

      const hits = await call("search_notes", { query: "낱말", limit: 2 });
      expect(hits).toContain("보이는 하나");
      expect(hits).toContain("보이는 둘");
      expect(hits).not.toContain("낱말 낱말");
      expect(await call("find", { id: target })).toContain("Linked from: no notes");
    });

    it("check_notes: 숨긴 폴더의 읽지 못하는 노트도 뺀다(ID 가 없어 트리에 없는 노트 포함)", async () => {
      await call("create_folder", { parent: "", title: "비밀" });
      await writeFile(join(root, "notes", "비밀", "깨진.html"), "<article><h1>숨은 제목</h1><font>숨은 글</font></article>");
      (await context.vault.open()).search.notifyChanged(["notes/비밀/깨진.html"]);
      expect(await call("check_notes", {})).toContain("숨은 제목");
      await hideFolder("비밀");
      expect(await call("check_notes", {})).toContain("No unreadable notes.");
      expect(await call("search_notes", { query: "숨은" })).toContain("No notes match");
    });

    it("그림: 숨긴 노트만 쓰는 그림은 없는 그림과 같고, 보이는 노트도 쓰면 보인다", async () => {
      const { session } = await context.vault.open();
      const { imageId } = await session.importImage(Buffer.from(ONE_PIXEL_PNG, "base64"));
      const figure = `<figure data-img="${imageId}"><img src="" width="1" height="1"></figure>`;
      await hide(await create("", "숨은 그림 노트", figure));
      const missing = "img_0123456789ab";
      expect((await call("find", { id: imageId })).replaceAll(imageId, missing)).toBe(await call("find", { id: missing }));
      await expect(call("read_image_marks", { image: imageId })).rejects.toThrow("Couldn't find image");
      await expect(call("read_image_marks", { image: missing })).rejects.toThrow("Couldn't find image");

      await create("", "보이는 그림 노트", figure);
      const found = await call("find", { id: imageId });
      expect(found).toContain("보이는 그림 노트");
      expect(found).not.toContain("숨은 그림 노트");
      expect(await call("read_image_marks", { image: imageId })).toContain("Marks: none");
    });

    it("휴지통: 지울 때 숨었던 것, 안에 숨긴 것이 든 폴더, 지운 뒤 숨긴 폴더에서 온 것은 목록에 없고 되살리지 못한다", async () => {
      const { session } = await context.vault.open();
      for (const title of ["숨은폴더", "섞인폴더", "나중에숨김"]) await call("create_folder", { parent: "", title });
      await create("숨은폴더", "안쪽");
      await hide(await create("섞인폴더", "섞인 비밀"));
      await create("나중에숨김", "먼저 지움");
      await create("", "그냥 지움");
      await hideFolder("숨은폴더");

      const entries = [
        await session.trashNote("숨은폴더", "안쪽.html"),
        await session.trashCategory("섞인폴더"),
        await session.trashNote("나중에숨김", "먼저-지움.html"),
      ];
      await session.trashNote("", "그냥-지움.html");
      await hideFolder("나중에숨김");

      const trash = await call("list_trash", {});
      expect(trash).toContain("그냥 지움");
      expect(trash).not.toMatch(/안쪽|섞인|먼저|나중에/);
      for (const entry of entries) await expect(call("restore_from_trash", { id: entry.id })).rejects.toThrow("No item");
      expect(await session.trashEntries()).toHaveLength(4);
    });

    it("delete_folder 는 숨긴 항목이 든 폴더를 지우지 않는다", async () => {
      await call("create_folder", { parent: "", title: "프로젝트" });
      await call("create_folder", { parent: "프로젝트", title: "하위" });
      await hide(await create("프로젝트/하위", "비밀 노트"));
      await expect(call("delete_folder", { folder: "프로젝트" })).rejects.toThrow("Ask the user to delete it in the DevNote app");
      expect((await fullTree()).children).toHaveLength(1);
    });

    it("자리를 옮겨도 숨긴 항목의 자리는 그대로다", async () => {
      await call("create_folder", { parent: "", title: "순서" });
      const first = await create("순서", "하나");
      await hide(await create("순서", "숨김"));
      const last = await create("순서", "셋");
      const order = async (): Promise<string[]> => {
        const folder = (await fullTree()).children.find((child): child is TreeCategory => child.kind === "category" && child.path === "순서");
        return folder?.children.map((child) => child.title) ?? [];
      };
      expect(await order()).toEqual(["하나", "숨김", "셋"]);
      await call("move_note", { id: last, before: first });
      expect(await order()).toEqual(["셋", "하나", "숨김"]);
      await call("create_note", { title: "넷", after: first });
      expect(await order()).toEqual(["셋", "하나", "넷", "숨김"]);
    });

    it("폴더 노트를 숨긴 폴더는 폴더 노트가 없는 폴더로 보인다", async () => {
      const { session } = await context.vault.open();
      await call("create_folder", { parent: "", title: "설명" });
      const intro = await session.createFolderNote("설명");
      if (!intro.outcome.ok) throw new Error("폴더 노트를 만들지 못했다");
      await create("설명", "본문");
      await hide(intro.outcome.record.id);
      const tree = await call("get_tree", {});
      expect(tree).toContain("path: 설명 (1 note)");
      expect(tree).not.toContain("folder note");
    });
  });
});
