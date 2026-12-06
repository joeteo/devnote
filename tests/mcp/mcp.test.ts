import { mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { createDispatcher, ToolError, type ToolSpec } from "../../src/mcp/protocol.js";
import { joinNote, splitNote } from "../../src/mcp/note-parts.js";
import { noteMaterial } from "../../src/mcp/note-material.js";
import { VaultAccess } from "../../src/mcp/vault-access.js";
import type { AppJobs } from "../../src/mcp/app-jobs.js";
import type { ToolContext } from "../../src/mcp/tool-context.js";
import { readTools } from "../../src/mcp/tools/read-tools.js";
import { writeTools } from "../../src/mcp/tools/write-tools.js";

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

describe("MCP 도구(Vault)", () => {
  let root: string;
  let context: ToolContext;
  let tools: Map<string, ToolSpec>;
  const jobs: AppJobs = {
    convertImage: async () => new Uint8Array(),
    exportNotes: async () => ({ path: "", bytes: 0, noteCount: 0, warnings: [] }),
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
    tools = new Map([...readTools(context), ...writeTools(context)].map((tool) => [tool.name, tool]));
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
    await expect(call("edit_note", { id, old_text: "값", new_text: "새 값" })).rejects.toThrow("appears 2 times");
    await expect(call("edit_note", { id, old_text: "없는 글", new_text: "x" })).rejects.toThrow("Couldn't find old_text");
    expect(await call("edit_note", { id, old_text: "값", new_text: "새 값", replace_all: true })).toContain("Replaced 2 occurrences");
    expect(await call("read_note", { id })).toContain("<p>새 값</p>");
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
    const edited = await call("edit_note", { id, old_text: "</figure>", new_text: '</figure><figure data-diagram="mermaid"><pre><code data-lang="mermaid">flowchart LR\n  C --&gt; D</code></pre><figcaption>둘째</figcaption></figure>' });
    expect(edited).toMatch(/New diagram: 둘째 \(dg_[0-9a-f]{12}\)$/);
    expect(edited).not.toContain(diagramId);
    expect(await call("edit_note", { id, old_text: "둘째", new_text: "둘째 그림" })).not.toContain("New diagram");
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
    await expect(call("move_note", { id: first, after: first })).rejects.toThrow("its own anchor");
  });
});
