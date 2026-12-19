import { spawn, type ChildProcessWithoutNullStreams } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdir, mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { _electron as electron, type Page } from "@playwright/test";
import { REVEAL_LABEL, TEST_APP_SWITCHES, prepareProfile, statusBar, editorBody, expect, fitTestWindow, openNote, openSettings, seed, settingsRoot, test, treeRow } from "./app.js";
import { chooseTool, drag, imageBox, leave, openImageEditor } from "./image-editor-kit.js";

const PROJECT_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
const ELECTRON_BINARY: Readonly<Record<string, string>> = { win32: "electron.exe", darwin: join("Electron.app", "Contents", "MacOS", "Electron") };
const ELECTRON = join(PROJECT_ROOT, "node_modules", "electron", "dist", ELECTRON_BINARY[process.platform] ?? "electron");
const MCP_SCRIPT = join(PROJECT_ROOT, "out", "main", "mcp.js");

type McpAnswer = { result?: { content?: { text: string }[]; isError?: boolean } };

/** 이 시간 안에 답이 없으면 그 요청에서 멈춘 것으로 보고 실패한다. 시험 시간(30초)보다 짧아야 어디서 멈췄는지 남는다 */
const MCP_ANSWER_TIMEOUT_MS = 15_000;
/** 입력을 닫은 뒤 서버가 끝나기를 기다리는 시간. 보통 0.1초 안에 끝난다 */
const MCP_CLOSE_TIMEOUT_MS = 10_000;

/** Claude Code 처럼 MCP 서버를 띄워 JSON-RPC 로 말한다. 서버가 끝나거나 답하지 않으면 표준 오류와 함께 바로 실패한다 */
class McpClient {
  private buffer = "";
  private stderr = "";
  private next = 1;
  private readonly waiting = new Map<number, { readonly done: (message: McpAnswer) => void; readonly fail: (error: Error) => void }>();

  private constructor(private readonly child: ChildProcessWithoutNullStreams) {
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk: string) => {
      this.buffer += chunk;
      for (let at = this.buffer.indexOf("\n"); at >= 0; at = this.buffer.indexOf("\n")) {
        const message = JSON.parse(this.buffer.slice(0, at)) as McpAnswer & { id: number };
        this.buffer = this.buffer.slice(at + 1);
        this.waiting.get(message.id)?.done(message);
        this.waiting.delete(message.id);
      }
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk: string) => {
      this.stderr = (this.stderr + chunk).slice(-4000);
    });
    child.on("exit", (code) => {
      for (const { fail } of this.waiting.values()) fail(new Error(`MCP 서버가 답하기 전에 끝났습니다(종료 코드 ${code}).\n${this.stderr}`));
      this.waiting.clear();
    });
  }

  /** userData 를 주면 그 프로필의 앱을 MCP 가 띄운다(open_in_app) */
  static async start(vault: string, userData?: string): Promise<McpClient> {
    const child = spawn(ELECTRON, [MCP_SCRIPT, "--vault", vault, ...(userData === undefined ? [] : ["--user-data", userData])], { env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", DEVNOTE_TRASH: join(vault, ".test-trash") } });
    const client = new McpClient(child);
    await client.request("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "e2e", version: "1" } });
    child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    return client;
  }

  request(method: string, params: unknown): Promise<McpAnswer> {
    const id = this.next++;
    const name = (params as { name?: string } | null)?.name ?? method;
    return new Promise((done, fail) => {
      const timer = setTimeout(() => {
        this.waiting.delete(id);
        fail(new Error(`MCP ${name} 가 ${MCP_ANSWER_TIMEOUT_MS / 1000}초 안에 답하지 않았습니다.\n${this.stderr}`));
      }, MCP_ANSWER_TIMEOUT_MS);
      this.waiting.set(id, {
        done: (message) => {
          clearTimeout(timer);
          done(message);
        },
        fail: (error) => {
          clearTimeout(timer);
          fail(error);
        },
      });
      this.child.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id, method, params })}\n`);
    });
  }

  async tool(name: string, args: Record<string, unknown>): Promise<string> {
    const answer = await this.request("tools/call", { name, arguments: args });
    const text = answer.result?.content?.[0]?.text ?? "";
    if (answer.result?.isError === true) throw new Error(text);
    return text;
  }

  /** 입력을 닫아 끝내게 한다. 끝나지 않으면 프로세스를 끝내고(색인 파일을 쥔 채 남아 Vault 를 지우지 못한다) 표준 오류와 함께 실패한다 */
  async close(): Promise<void> {
    if (this.child.exitCode !== null || this.child.signalCode !== null) return;
    const exited = new Promise<"exited">((done) => this.child.once("exit", () => done("exited")));
    this.child.stdin.end();
    let timer: NodeJS.Timeout | undefined;
    const outcome = await Promise.race([exited, new Promise<"timeout">((done) => (timer = setTimeout(() => done("timeout"), MCP_CLOSE_TIMEOUT_MS)))]);
    clearTimeout(timer);
    if (outcome === "exited") return;
    this.child.kill();
    await exited;
    throw new Error(`MCP 서버가 입력을 닫은 뒤 ${MCP_CLOSE_TIMEOUT_MS / 1000}초 안에 끝나지 않았습니다.\n${this.stderr}`);
  }
}


/** 시험용 캡처 PNG(회색 바탕에 파란 단추 하나)를 화면의 캔버스로 만들어 파일로 쓴다 */
async function writeCapture(page: Page, path: string, width: number, height: number): Promise<void> {
  const base64 = await page.evaluate(
    async ([w, h]) => {
      const canvas = new OffscreenCanvas(w, h);
      const context = canvas.getContext("2d");
      if (context === null) throw new Error("no canvas");
      context.fillStyle = "#f1f3f5";
      context.fillRect(0, 0, w, h);
      context.fillStyle = "#1c7ed6";
      context.fillRect(100, 80, 200, 60);
      const bytes = new Uint8Array(await (await canvas.convertToBlob({ type: "image/png" })).arrayBuffer());
      let text = "";
      for (const byte of bytes) text += String.fromCharCode(byte);
      return btoa(text);
    },
    [width, height] as const,
  );
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, Buffer.from(base64, "base64"));
}

type SceneFile = { crop: { x: number; y: number; w: number; h: number } | null; elements: { id: string; type: string; x: number; y: number; width: number; strokeColor: string; customData?: { devnote?: string } }[] };

async function sceneOf(vault: string, imageId: string): Promise<SceneFile> {
  return JSON.parse(await readFile(join(vault, "assets", imageId, "scene.json"), "utf8")) as SceneFile;
}

/** read_image_marks·edit_image_marks 결과의 표시 줄(JSON) */
function marksIn(answer: string): { id: string; type: string; number?: number; x?: number; y?: number; text?: string; color?: string; kind?: string; points?: unknown; [key: string]: unknown }[] {
  return answer.split("\n").filter((line) => line.startsWith("{")).map((line) => JSON.parse(line) as { id: string; type: string });
}

const DIAGRAM = "flowchart TD\\n  A[리셋] --&gt; B[초기화]";

async function seedDiagramNote(page: Page, title: string): Promise<void> {
  await seed(
    page,
    `const r = await v.createNote('', '${title}'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id="' + n.id + '"><h1>${title}</h1><p>부팅은 세 단계다.</p><figure data-diagram="mermaid"><pre><code data-lang="mermaid">${DIAGRAM}</code></pre><figcaption>부팅 흐름</figcaption></figure></article>');`,
  );
}

test.describe("MCP", () => {

  test("AI 가 이 PC 의 그림 파일을 넣고 자르고 가리고 앞뒤 순서를 바꾸면, 그림 파일이 이미지 폴더에 남고 다시 읽을 수 있다", async ({ page, vault }) => {
    // 표시를 그릴 때마다 앱 실행 파일을 하나씩 띄운다(두 번)
    test.setTimeout(90_000);
    const captures = await mkdtemp(join(tmpdir(), "devnote-captures-"));
    const source = join(captures, "panel.png");
    const picture = join(captures, "part.png");
    await writeCapture(page, source, 800, 500);
    await writeCapture(page, picture, 200, 120);
    const mcp = await McpClient.start(vault);
    try {
      const created = await mcp.tool("create_note", { folder: "", title: "그림 넣기", body: `<figure data-src="${source}"><figcaption>패널</figcaption></figure>` });
      const noteId = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      const imageId = /(img_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      expect(imageId).not.toBe("");

      const added = await mcp.tool("edit_image_marks", {
        note: noteId,
        image: imageId,
        add: [
          { type: "picture", id: "part", x: 100, y: 100, w: 300, file: picture },
          { type: "rect", id: "box", x: 80, y: 80, w: 360, h: 220, fill: "solid" },
        ],
        order: [{ target: "box", below: "part" }],
      });
      expect(added).toContain("Saved the marks");
      const first = marksIn(added);
      expect(first.map((mark) => mark.id)).toEqual(["box", "part"]);
      // 크기를 하나만 주면 비율을 지킨다(200×120 → 300×180)
      expect(first.find((mark) => mark.id === "part")).toMatchObject({ type: "picture", x: 100, y: 100, w: 300, h: 180 });

      // 그림을 보이는 노트가 하나면 노트 ID 없이 고친다
      const edited = await mcp.tool("edit_image_marks", { image: imageId, update: [{ target: "part", crop: [0, 0, 100, 120] }], add: [{ type: "blur", x: 100, y: 100, w: 80, h: 80 }, { type: "arrow", id: "link", from: "part", to: [20, 20] }] });
      const after = marksIn(edited);
      // 자르면 보이는 비율을 따라 높이가 바뀐다(100×120 을 폭 300 으로)
      expect(after.find((mark) => mark.id === "part")).toMatchObject({ type: "picture", w: 300, h: 360, crop: [0, 0, 100, 120] });

      // 넣은 그림이 이미지 폴더에 있다
      const scene = await sceneOf(vault, imageId);
      const element = scene.elements.find((item) => item.id === "part") as unknown as { fileId: string };
      expect(readdirSync(join(vault, "assets", imageId))).toContain(`picture-${element.fileId}.png`);
      // 연결선 끝은 그림에도 붙는다
      expect((scene.elements.find((item) => item.id === "link") as unknown as { startBinding?: { elementId: string } }).startBinding?.elementId).toBe("part");

      const missing = await mcp.tool("edit_image_marks", { note: noteId, image: imageId, add: [{ type: "picture", x: 0, y: 0, file: join(captures, "none.png") }] }).catch((cause: unknown) => String(cause));
      expect(missing).toContain("no such file");
    } finally {
      await mcp.close();
      await rm(captures, { recursive: true, force: true });
    }
  });

  test("AI 가 표시를 준 그림으로 노트를 만들면 원본과 표시가 따로 남고, 고친 표시는 열린 노트에 바로 보이고, 앱 이미지 편집기에서 다룰 수 있다", async ({ page, vault }) => {
    // 표시를 그릴 때마다 앱 실행 파일을 하나씩 띄운다(두 번)
    test.setTimeout(90_000);
    const captures = await mkdtemp(join(tmpdir(), "devnote-captures-"));
    const source = join(captures, "panel.png");
    await writeCapture(page, source, 800, 500);
    const mcp = await McpClient.start(vault);
    try {
      const marks = [
        { type: "rect", x: 100, y: 80, w: 200, h: 60 },
        { type: "counter", x: 92, y: 74 },
        { type: "counter", x: 420, y: 74 },
        { type: "arrow", from: [500, 300], to: [320, 130], color: "blue" },
        { type: "text", x: 520, y: 290, text: "전원 > 켜기 (it's here)" },
        { type: "highlight", x: 100, y: 200, w: 300, h: 24 },
        { type: "mosaic", x: 600, y: 20, w: 150, h: 30 },
      ];
      const attribute = JSON.stringify(marks).replace(/'/g, "&#39;");
      const created = await mcp.tool("create_note", { folder: "", title: "패널 설명", body: `<p>설명</p><figure data-src="${source}" data-crop="0,0,800,400" data-marks='${attribute}'><figcaption>패널</figcaption></figure>` });
      expect(created).toContain("marks drawn");
      const noteId = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      const imageId = /(img_[0-9a-f]{12}) \(800×400\)/.exec(created)?.[1] ?? "";
      expect(imageId).not.toBe("");

      // 원본은 받은 파일 그대로, 표시는 앱 편집기의 요소로 scene.json 에
      expect(await readFile(join(vault, "assets", imageId, "original.png"))).toEqual(await readFile(source));
      const scene = await sceneOf(vault, imageId);
      expect(scene.crop).toEqual({ x: 0, y: 0, w: 800, h: 400 });
      const roles = scene.elements.map((element) => element.customData?.devnote ?? element.type);
      expect(roles).toEqual(["rectangle", "counter", "counter", "counter", "counter", "arrow", "textbox", "text", "highlight", "mosaic"]);

      const read = marksIn(await mcp.tool("read_image_marks", { image: imageId }));
      expect(read.map((mark) => mark.type)).toEqual(["rect", "counter", "counter", "arrow", "text", "highlight", "mosaic"]);
      expect(read.filter((mark) => mark.type === "counter").map((mark) => mark.number)).toEqual([1, 2]);
      expect(read.find((mark) => mark.type === "text")?.text).toBe("전원 > 켜기 (it's here)");

      // 앱에서 노트를 연 채 AI 가 표시를 고치면 그림을 다시 읽는다
      await openNote(page, "패널 설명");
      const image = editorBody(page).locator("figure img");
      await expect(image).toHaveAttribute("width", "800");
      await expect(image).toHaveAttribute("height", "400");
      const rect = read.find((mark) => mark.type === "rect");
      const mosaic = read.find((mark) => mark.type === "mosaic");
      const edited = await mcp.tool("edit_image_marks", { note: noteId, image: imageId, update: [{ target: 2, x: 430, y: 90 }, { target: rect?.id, color: "green" }], remove: [mosaic?.id] });
      expect(edited).toContain(`Saved the marks on image ${imageId}`);
      // 결과에는 고친 표시만 있고, 전체는 다시 읽어 본다
      const after = marksIn(edited);
      expect(after.map((mark) => mark.type)).toEqual(["rect", "counter"]);
      expect(marksIn(await mcp.tool("read_image_marks", { image: imageId })).map((mark) => mark.type)).toEqual(["rect", "counter", "counter", "arrow", "text", "highlight"]);
      expect(after.find((mark) => mark.number === 2)).toMatchObject({ x: 430, y: 90 });
      expect(after.find((mark) => mark.type === "rect")).toMatchObject({ id: rect?.id, color: "#37b24d" });
      await expect(image).toHaveAttribute("src", /\?v=\d+/);

      // 앱 이미지 편집기에서 AI 가 그린 표시를 사용자가 그린 것처럼 고르고 지운다
      await openImageEditor(page);
      await chooseTool(page, "v");
      const box = await imageBox(page, [800, 400]);
      await drag(page, box, [-0.05, -0.08], [1.05, 1.08]);
      await expect(page.getByRole("complementary", { name: "설정" }).getByRole("heading")).toContainText(/외 \d+개/);
      await page.keyboard.press("Delete");
      await leave(page);
      await expect.poll(async () => (await sceneOf(vault, imageId)).elements.length).toBe(0);
    } finally {
      await mcp.close();
      await rm(captures, { recursive: true, force: true });
    }
  });
  test("AI 가 빈 캔버스에 도형과 묶인 연결선을 그리면 흰 원본 위에 표시로 남고, 도형을 옮기면 연결선이 따라오고, 겹침을 알린다", async ({ page, vault }) => {
    test.setTimeout(90_000);
    const mcp = await McpClient.start(vault);
    try {
      const marks = [
        { type: "rect", id: "hw", x: 40, y: 40, w: 1000, h: 300, label: "HW", valign: "top", line: "dashed", color: "gray" },
        { type: "rect", id: "mic", x: 80, y: 140, w: 200, h: 90, label: "Mic", rounded: true, color: "blue" },
        { type: "rect", id: "codec", x: 420, y: 140, w: 200, h: 90, label: "Codec\nADC", rounded: true, color: "blue" },
        { type: "diamond", id: "vad", x: 760, y: 120, w: 160, h: 130, label: "VAD", color: "purple" },
        { type: "rect", id: "dsp", x: 420, y: 480, w: 200, h: 90, label: "DSP AEC/NS", color: "green" },
        { type: "arrow", from: "mic", to: "codec", label: "analog" },
        { type: "arrow", from: "codec", to: { id: "dsp", side: "top" }, kind: "elbow", label: "I2S 16k" },
        { type: "arrow", from: "dsp", to: { id: "vad", side: "bottom" }, kind: "curved" },
        { type: "text", id: "note", x: 900, y: 500, text: "겹치는 글자" },
        { type: "rect", id: "cover", x: 880, y: 480, w: 60, h: 60 },
      ];
      const attribute = JSON.stringify(marks).replace(/'/g, "&#39;");
      const created = await mcp.tool("create_note", { folder: "", title: "오디오 경로", body: `<figure data-canvas="1200x700" data-marks='${attribute}'><figcaption>통화 경로</figcaption></figure>` });
      expect(created).toContain("a blank 1200×700 canvas");
      expect(created).toMatch(/check: .*note.*cover|check: .*cover.*note/);
      const noteId = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      const imageId = /(img_[0-9a-f]{12}) \(1200×700\)/.exec(created)?.[1] ?? "";
      expect(imageId).not.toBe("");
      const scene = await sceneOf(vault, imageId);
      expect(scene).toMatchObject({ canvas: true, base: { w: 1200, h: 700 } });
      if (process.env["SHOTS"] !== undefined) await writeFile(join(process.env["SHOTS"], "canvas.png"), await readFile(join(vault, "assets", imageId, "composite.png")));

      const read = marksIn(await mcp.tool("read_image_marks", { image: imageId }));
      expect(read.find((mark) => mark.id === "codec")).toMatchObject({ type: "rect", label: "Codec\nADC", rounded: true });
      expect(read.find((mark) => mark.id === "vad")).toMatchObject({ type: "diamond", label: "VAD" });
      const elbow = read.find((mark) => mark.kind === "elbow");
      expect(elbow).toMatchObject({ type: "arrow", from: { id: "codec" }, to: { id: "dsp", side: "top" }, label: "I2S 16k" });
      // 꺾인 선은 직각으로만 간다
      const points = (elbow?.points ?? []) as [number, number][];
      expect(points.every((point, index) => index === 0 || point[0] === points[index - 1]?.[0] || point[1] === points[index - 1]?.[1])).toBe(true);

      // 도형을 옮기면 묶인 선 끝이 따라온다
      const moved = marksIn(await mcp.tool("edit_image_marks", { note: noteId, image: imageId, update: [{ target: "dsp", x: 200, y: 520 }], remove: ["note", "cover"], canvas: [1200, 640] }));
      const followed = moved.find((mark) => mark.kind === "elbow");
      const end = ((followed?.points ?? []) as [number, number][]).at(-1) ?? [0, 0];
      expect(end[0]).toBeCloseTo(300, 0);
      expect(end[1]).toBeLessThan(520);
      expect((await sceneOf(vault, imageId)).crop).toEqual({ x: 0, y: 0, w: 1200, h: 640 });

      // 묶음 상자와 선의 글을 지운다. 이어진 선과 나머지 모양은 그대로다
      const bare = marksIn(await mcp.tool("edit_image_marks", { image: imageId, update: [{ target: "dsp", label: null }, { target: followed?.id, label: "" }] }));
      expect(bare.find((mark) => mark.id === "dsp")).toMatchObject({ type: "rect", x: 200, y: 520, color: "#37b24d" });
      expect(bare.find((mark) => mark.id === "dsp")).not.toHaveProperty("label");
      const unlabeled = bare.find((mark) => mark.id === followed?.id);
      expect(unlabeled).toMatchObject({ kind: "elbow", from: { id: "codec" }, to: { id: "dsp", side: "top" } });
      expect(unlabeled).not.toHaveProperty("label");

      // 없는 도형을 가리키면 아무것도 저장하지 않는다
      await expect(mcp.tool("edit_image_marks", { note: noteId, image: imageId, add: [{ type: "arrow", from: "mic", to: "nowhere" }] })).rejects.toThrow(/no mark has that id/);
    } finally {
      await mcp.close();
    }
  });
  test("AI 가 점을 줘 꺾어 그린 글자 달린 화살표는 편집기에서 열어 고쳐도 꺾인 채 남고, 상자 테두리에 닿은 붙지 않은 끝을 알린다", async ({ page, vault }) => {
    test.setTimeout(90_000);
    await seed(page, "await v.createNote('', '준비');");
    const mcp = await McpClient.start(vault);
    try {
      const marks = [
        { type: "rect", id: "a", x: 40, y: 40, w: 160, h: 80, label: "A" },
        { type: "rect", id: "b", x: 400, y: 240, w: 160, h: 80, label: "B" },
        { type: "arrow", id: "path", points: [[200, 80], [300, 80], [300, 280], [400, 280]], label: "평소 경로" },
      ];
      const created = await mcp.tool("create_note", { folder: "", title: "꺾인 경로", body: `<figure data-canvas="600x360" data-marks='${JSON.stringify(marks)}'><figcaption>경로</figcaption></figure>` });
      expect(created).toMatch(/an end of path .*touches a .*isn't attached/);
      const imageId = /(img_[0-9a-f]{12}) \(600×360\)/.exec(created)?.[1] ?? "";
      const pointsOf = async (): Promise<number> => ((await sceneOf(vault, imageId)) as unknown as { elements: { id: string; points?: unknown[] }[] }).elements.find((element) => element.id === "path")?.points?.length ?? 0;
      expect(await pointsOf()).toBe(4);

      await openNote(page, "꺾인 경로");
      await openImageEditor(page);
      // 다른 것을 고쳐 저장하게 한다
      await chooseTool(page, "r");
      await drag(page, await imageBox(page, [600, 360]), [0.05, 0.8], [0.15, 0.95]);
      await leave(page);
      await expect.poll(async () => ((await sceneOf(vault, imageId)) as unknown as { elements: unknown[] }).elements.length).toBeGreaterThan(4);
      expect(await pointsOf()).toBe(4);
    } finally {
      await mcp.close();
    }
  });

  test("AI 가 그린 화살표 머리는 모양과 상관없이 선 굵기를 따른다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '준비');");
    const mcp = await McpClient.start(vault);
    try {
      const widths = [0.5, 0.75, 1, 1.5, 2, 3, 5, 8, 12];
      const heads = ["triangle", "arrow", "circle"];
      const marks = widths.flatMap((width, row) => heads.map((head, column) => ({ type: "arrow", id: `${head}-${width}`, points: [[30 + column * 170, 30 + row * 44], [150 + column * 170, 30 + row * 44]], color: "blue", width, head })));
      const created = await mcp.tool("create_note", { folder: "", title: "머리 크기", body: `<figure data-canvas="540x420" data-marks='${JSON.stringify(marks)}'><figcaption>화살표</figcaption></figure>` });
      const imageId = /(img_[0-9a-f]{12}) \(540×420\)/.exec(created)?.[1] ?? "";
      const scene = (await sceneOf(vault, imageId)) as unknown as { elements: { id: string; customData?: { headRatio?: number } }[] };
      const ratioOf = (id: string): unknown => scene.elements.find((element) => element.id === id)?.customData?.headRatio;
      for (const head of heads) expect([ratioOf(`${head}-2`), ratioOf(`${head}-12`)]).toEqual([3, 3]);
      // 얇은 선은 머리가 묻히지 않게 선보다 큰 배수를 쓴다
      expect(ratioOf("triangle-0.5")).toBeGreaterThan(3);
      const read = marksIn(await mcp.tool("read_image_marks", { image: imageId }));
      expect(read.find((mark) => mark.id === "arrow-0.75")).toMatchObject({ width: 0.75, head: "arrow" });
      if (process.env["SHOTS"] !== undefined) await writeFile(join(process.env["SHOTS"], "heads.png"), await readFile(join(vault, "assets", imageId, "composite.png")));
    } finally {
      await mcp.close();
    }
  });

  test("앱이 켜진 채 AI 가 고치면 열린 노트에 바로 보이고, 버전 기록에 AI 로 남고, 지운 것은 휴지통으로 간다", async ({ page, vault }) => {
    await seedDiagramNote(page, "부팅 순서");
    await openNote(page, "부팅 순서");
    const mcp = await McpClient.start(vault);
    try {
      const tree = await mcp.tool("get_tree", {});
      const noteId = /부팅 순서 \((n_[0-9a-f]{12})\)/.exec(tree)?.[1] ?? "";
      expect(noteId).not.toBe("");
      const read = await mcp.tool("read_note", { id: noteId });
      const diagramId = /data-id="(dg_[0-9a-f]{12})"/.exec(read)?.[1] ?? "";
      expect(await mcp.tool("find", { id: diagramId })).toContain("부팅 흐름");

      await mcp.tool("edit_note", { id: noteId, edits: [{ old_text: "세 단계", new_text: "네 단계" }] });
      await expect(editorBody(page)).toContainText("부팅은 네 단계다.");

      // 그리지 못하는 다이어그램은 거부하고, 다른 종류(상태도)는 받는다
      await expect(mcp.tool("edit_diagram", { diagram_id: diagramId, code: "flowchart TD\n  A[리셋 --> B" })).rejects.toThrow(/can't be drawn/);
      await mcp.tool("edit_diagram", { diagram_id: diagramId, code: "stateDiagram-v2\n  [*] --> Idle" });

      const versions = (await page.evaluate(`window.devnote.vault.versions("${noteId}")`)) as { author: string }[];
      expect(versions[0]?.author).toBe("ai");

      await mcp.tool("delete_note", { id: noteId });
      await expect(treeRow(page, "부팅 순서")).toHaveCount(0);
      const trashed = (await page.evaluate("window.devnote.vault.trashEntries()")) as { title: string; author: string }[];
      expect(trashed[0]).toMatchObject({ title: "부팅 순서", author: "ai" });
    } finally {
      await mcp.close();
    }
  });

  test("open_in_app 은 떠 있는 앱에 그 노트를 연다. AI 가 막 만든 노트도 연다", async ({ page, vault }) => {
    await seedDiagramNote(page, "부팅 순서");
    await openNote(page, "부팅 순서");
    // 시험 앱과 같은 프로필을 줘야 새 실행이 떠 있는 앱에 넘기고 끝난다(단일 실행)
    const mcp = await McpClient.start(vault, join(vault, ".profile"));
    try {
      const created = await mcp.tool("create_note", { folder: "", title: "AI 정리", body: "<p>AI 가 쓴 노트</p>" });
      const noteId = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      expect(await mcp.tool("open_in_app", { id: noteId })).toContain("AI 정리");
      await expect(editorBody(page)).toContainText("AI 가 쓴 노트");
    } finally {
      await mcp.close();
    }
  });

  test("AI 가 노트를 만들고 앱과 같은 HTML·마크다운으로 내보낸다", async ({ page, vault }) => {
    // 내보내기마다 앱 실행 파일을 하나씩 띄운다(두 번). 전체 실행 중 바쁠 때는 30초를 넘는다
    test.setTimeout(60_000);
    // 폴더째 내보내도 AI 에게 숨긴 노트는 들어가지 않는다
    await seed(
      page,
      "const c = await v.createCategory('', '펌웨어'); const n = (await v.createNote(c.path, '숨긴 노트')).result.note; const html = await v.readNote(c.path, n.fileName); await v.saveNote(c.path, n.fileName, html.replace('<article', '<article data-ai=\"hidden\"'));",
    );
    const mcp = await McpClient.start(vault);
    try {
      const created = await mcp.tool("create_note", {
        folder: "펌웨어",
        title: "AI 노트",
        body: '<h2>개요</h2><p>본문</p><figure data-diagram="mermaid"><pre><code data-lang="mermaid">sequenceDiagram\n  A-&gt;&gt;B: 요청</code></pre></figure>',
      });
      const noteId = /\((n_[0-9a-f]{12})/.exec(created)?.[1] ?? "";
      // 접힌 폴더를 펼치면 AI 가 만든 노트가 트리에 있다
      await treeRow(page, "펌웨어").click();
      await expect(treeRow(page, "AI 노트")).toHaveCount(1);
      const out = await mkdtemp(join(tmpdir(), "devnote-mcp-export-"));
      try {
        await mcp.tool("export_notes", { targets: [noteId], format: "html", output_path: join(out, "노트.html") });
        const html = await readFile(join(out, "노트.html"), "utf8");
        expect(html).toContain("<svg");
        await mcp.tool("export_notes", { targets: ["펌웨어"], format: "markdown", output_path: join(out, "폴더") });
        const markdown = await readFile(join(out, "폴더.md"), "utf8");
        expect(markdown).toContain("# AI 노트");
        expect(markdown).not.toContain("숨긴 노트");
      } finally {
        await rm(out, { recursive: true, force: true });
      }
    } finally {
      await mcp.close();
    }
  });
});

test.describe("ID 복사", () => {
  test("트리 노트와 본문 다이어그램은 \"이름 (ID)\" 를, 폴더는 \"경로 (DevNote 폴더)\" 를 복사한다. 메뉴에는 값을 보이지 않는다", async ({ page }) => {
    await seedDiagramNote(page, "부팅 순서");
    await seed(page, "await v.createCategory('', '펌웨어');");
    const noteId = (await page.evaluate("window.devnote.vault.tree().then((root) => root.children.find((child) => child.kind === 'note').id)")) as string;
    await treeRow(page, "부팅 순서").click({ button: "right" });
    const noteItem = page.getByRole("menuitem", { name: /ID 복사/ });
    await expect(noteItem).toHaveText("ID 복사");
    await expect(page.getByRole("menuitem", { name: REVEAL_LABEL })).toBeVisible();
    await noteItem.click();
    await expect.poll(() => page.evaluate("navigator.clipboard.readText()")).toBe(`부팅 순서 (${noteId})`);
    await expect(statusBar(page)).toContainText(`복사했습니다: 부팅 순서 (${noteId})`);

    await treeRow(page, "펌웨어").click({ button: "right" });
    const folderItem = page.getByRole("menuitem", { name: /경로 복사/ });
    await expect(folderItem).toHaveText("경로 복사");
    await expect(page.getByRole("menuitem", { name: REVEAL_LABEL })).toBeVisible();
    await expect(page.getByRole("menuitem", { name: /ID 복사/ })).toHaveCount(0);
    await folderItem.click();
    await expect.poll(() => page.evaluate("navigator.clipboard.readText()")).toBe("펌웨어 (DevNote 폴더)");

    await openNote(page, "부팅 순서");
    await page.locator(".diagram-frame svg").waitFor();
    await page.locator(".diagram-frame").click({ button: "right" });
    const diagramItem = page.getByRole("menuitem", { name: /ID 복사/ });
    await expect(diagramItem).toHaveText("ID 복사");
    await diagramItem.click();
    await expect.poll(() => page.evaluate("navigator.clipboard.readText()")).toMatch(/^부팅 흐름 \(dg_[0-9a-f]{12}\)$/);
  });
});

test.describe("읽지 못하는 노트", () => {
  test("저장 형식에 맞지 않는 노트는 읽기 전용으로 열고, 고르면 그 부분을 빼고 편집한다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '밖에서 고친 노트');");
    const file = join(vault, "notes", readdirSync(join(vault, "notes")).find((name) => name.endsWith(".html")) ?? "");
    const html = await readFile(file, "utf8");
    await writeFile(file, html.replace("</article>", "  <marquee>모르는 요소</marquee>\n  <p>아는 문단</p>\n</article>"), "utf8");
    await page.evaluate("location.reload()");
    await openNote(page, "밖에서 고친 노트");
    const bar = page.locator(".unreadable-note-bar");
    await expect(bar).toBeVisible();
    await expect(editorBody(page)).toHaveAttribute("contenteditable", "false");
    // 읽기 전용인 동안 파일은 그대로다
    expect(await readFile(file, "utf8")).toContain("<marquee>");

    await bar.getByRole("button", { name: "읽지 못하는 부분을 빼고 편집" }).click();
    await expect(bar).toHaveCount(0);
    await expect(editorBody(page)).toHaveAttribute("contenteditable", "true");
  });
});

test.describe("AI 도구 연결", () => {
  test("설정에서 Claude Code 는 claude mcp add 로, Codex 는 config.toml 구역으로 묻지 않고 연결·해제하고, 줄마다 연결 설정을 복사한다", async () => {
    const vault = await mkdtemp(join(tmpdir(), "devnote-e2e-"));
    // 가짜 claude: 받은 명령을 파일에 남기고 get 은 등록 여부로 답한다. Windows 는 npm 으로 깐 claude.cmd 와 같은 배치 파일, 그 밖은 셸 스크립트
    const fake = process.platform === "win32" ? join(vault, "claude.cmd") : join(vault, "claude");
    if (process.platform === "win32") {
      await writeFile(
        fake,
        [
          "@echo off",
          'echo %* >> "%~dp0claude-calls.txt"',
          'if "%~2"=="get" (if exist "%~dp0registered" (exit /b 0) else (exit /b 1))',
          'if "%~2"=="add" (echo %* > "%~dp0registered" & exit /b 0)',
          'if "%~2"=="remove" (if exist "%~dp0registered" del "%~dp0registered" & exit /b 0)',
          "exit /b 0",
          "",
        ].join("\r\n"),
      );
    } else {
      await writeFile(
        fake,
        [
          "#!/bin/sh",
          'here=$(dirname "$0")',
          'echo "$*" >> "$here/claude-calls.txt"',
          'case "$2" in',
          '  get) [ -f "$here/registered" ] && exit 0 || exit 1 ;;',
          '  add) echo "$*" > "$here/registered"; exit 0 ;;',
          '  remove) rm -f "$here/registered"; exit 0 ;;',
          "esac",
          "exit 0",
          "",
        ].join("\n"),
        { mode: 0o755 },
      );
    }
    // Codex 는 임시 CODEX_HOME 에 다른 서버가 든 설정 파일로, Claude Desktop 은 없는 설정 폴더로 띄운다
    const codexHome = join(vault, ".codex");
    await mkdir(codexHome, { recursive: true });
    const codexConfig = join(codexHome, "config.toml");
    const otherServer = ["# 내 서버", "[mcp_servers.files]", 'command = "npx"', ""].join("\n");
    await writeFile(codexConfig, otherServer);
    const env = Object.fromEntries(Object.entries(process.env).filter((entry): entry is [string, string] => entry[0] !== "ELECTRON_RENDERER_URL" && entry[1] !== undefined));
    await prepareProfile(join(vault, ".profile"));
    const app = await electron.launch({
      cwd: PROJECT_ROOT,
      args: [".", ...TEST_APP_SWITCHES],
      env: {
        ...env,
        DEVNOTE_VAULT: vault,
        DEVNOTE_USER_DATA: join(vault, ".profile"),
        DEVNOTE_TRASH: join(vault, ".test-trash"),
        DEVNOTE_CLAUDE_CLI: fake,
        CLAUDE_CONFIG_DIR: join(vault, ".claude"),
        DEVNOTE_CODEX_CLI: "",
        CODEX_HOME: codexHome,
        DEVNOTE_CLAUDE_DESKTOP_DIR: join(vault, "no-claude-desktop"),
      },
    });
    const clipboardText = (): Promise<string> => app.evaluate(({ clipboard }) => clipboard.readText());
    // 복사가 끝나기 전에는 앞서 복사한 글(명령·TOML)이 남아 있다. JSON 이 아니면 아직 바뀌지 않은 것으로 본다
    type ServersJson = { mcpServers?: Record<string, { command?: string; args?: string[]; env?: Record<string, string> }> };
    const clipboardJson = async (): Promise<ServersJson | null> => {
      try {
        return JSON.parse(await clipboardText()) as ServersJson;
      } catch {
        return null;
      }
    };
    try {
      const page = await app.firstWindow();
      await fitTestWindow(app);
      await page.locator(".tree-panel").waitFor();
      const settingsWindow = await openSettings(app, page);
      const settings = settingsRoot(settingsWindow);
      await settings.getByRole("button", { name: "MCP", exact: true }).click();
      await expect(settings).toContainText("MCP를 지원하는 AI 도구라면 어디에서나 쓸 수 있습니다.");
      // 줄은 도구 이름으로 묶여 있다. [연결]은 묻지 않고 바로 등록한다(허락은 그 도구가 묻는다)
      const dialog = settings.getByRole("group", { name: "Claude Code" });
      await expect(dialog.getByText("연결 안 됨")).toBeVisible();
      await dialog.getByRole("button", { name: "연결", exact: true }).click();
      await expect(dialog.getByText("연결됨", { exact: true })).toBeVisible();
      await expect(settingsWindow.getByRole("alertdialog")).toHaveCount(0);
      const registered = await readFile(join(vault, "registered"), "utf8");
      expect(registered).toContain("ELECTRON_RUN_AS_NODE=1");
      expect(registered.replace(/"/g, "")).toContain("--scope user devnote --");
      expect(registered).toContain("mcp.js");
      expect(registered).toContain("--user-data");
      await expect(settings.getByRole("switch")).toHaveCount(0);

      // 해제하면 등록과 함께 지난 판이 넣던 허용 규칙도 지운다. 다른 설정은 둔다
      const claudeSettings = join(vault, ".claude", "settings.json");
      await mkdir(dirname(claudeSettings), { recursive: true });
      await writeFile(claudeSettings, JSON.stringify({ theme: "dark", permissions: { allow: ["WebSearch", "mcp__devnote"] } }));
      await dialog.getByRole("button", { name: "해제", exact: true }).click();
      await expect(dialog.getByText("연결 안 됨")).toBeVisible();
      expect(existsSync(join(vault, "registered"))).toBe(false);
      expect(JSON.parse(await readFile(claudeSettings, "utf8"))).toEqual({ theme: "dark", permissions: { allow: ["WebSearch"] } });

      // [직접 하기]: Claude Code 는 연결·확인·해제 명령을 펼쳐 보이고, 줄마다 복사한다
      await dialog.getByRole("button", { name: "직접 하기" }).click();
      await expect(dialog).toContainText("claude mcp get devnote");
      await dialog.getByRole("button", { name: "연결 명령 복사" }).click();
      await expect.poll(clipboardText).toContain("claude mcp add");
      expect(await clipboardText()).toContain("--scope user devnote --");

      // Claude Desktop 은 설정 폴더가 없으면 설치되지 않음으로 보이고 [설치 안내]를 낸다. [직접 하기]는 파일 경로와 넣을 JSON 을 보인다
      const desktop = settings.getByRole("group", { name: "Claude Desktop" });
      await expect(desktop.getByText("설치되지 않음")).toBeVisible();
      await expect(desktop.getByRole("button", { name: "설치 안내" })).toBeVisible();
      await desktop.getByRole("button", { name: "직접 하기" }).click();
      await expect(desktop).toContainText("claude_desktop_config.json");
      await desktop.getByRole("button", { name: "설정 내용 복사" }).click();
      await expect.poll(async () => (await clipboardJson())?.mcpServers?.["devnote"]?.command ?? "").not.toBe("");

      // Codex 는 CLI 와 데스크톱 앱이 같이 쓴다고 알린다. config.toml 에 devnote 구역이 붙고 다른 서버는 그대로다
      const codex = settings.getByRole("group", { name: "Codex" });
      await expect(codex).toContainText("(CLI · Desktop)");
      await expect(codex.getByText("연결 안 됨")).toBeVisible();
      await codex.getByRole("button", { name: "연결", exact: true }).click();
      await expect(codex.getByText("연결됨", { exact: true })).toBeVisible();
      await expect(settingsWindow.getByRole("alertdialog")).toHaveCount(0);
      const connected = await readFile(codexConfig, "utf8");
      expect(connected.startsWith(otherServer)).toBe(true);
      expect(connected).toContain("[mcp_servers.devnote]");
      expect(connected).toContain("mcp.js");
      expect(connected).toContain('ELECTRON_RUN_AS_NODE = "1"');
      // [직접 하기]는 codex mcp 명령과, CLI 없이 넣을 config.toml 구역을 함께 보인다
      await codex.getByRole("button", { name: "직접 하기" }).click();
      await codex.getByRole("button", { name: "연결 명령 복사" }).click();
      await expect.poll(clipboardText).toContain("codex mcp add devnote --env ELECTRON_RUN_AS_NODE=1 --");
      await codex.getByRole("button", { name: "설정 내용 복사" }).click();
      await expect.poll(clipboardText).toContain("[mcp_servers.devnote]");
      await codex.getByRole("button", { name: "해제", exact: true }).click();
      await expect(codex.getByText("연결 안 됨")).toBeVisible();
      expect(await readFile(codexConfig, "utf8")).toBe(otherServer);

      // 다른 AI 도구: 도구를 고르면 그 도구에 넣는 곳과 꼴을 보인다. VS Code(Copilot)는 type 을 넣는다
      const others = settings.getByRole("group", { name: "다른 AI 도구" });
      await others.getByRole("button", { name: "직접 하기" }).click();
      await expect(others).toContainText("mcp.json");
      await others.getByRole("button", { name: "설정 내용 복사" }).click();
      await expect.poll(async () => Object.keys((await clipboardJson()) ?? {})).toEqual(["mcpServers"]);
      const generic = (await clipboardJson())?.mcpServers?.["devnote"];
      expect(generic?.args).toContain("--user-data");
      expect(generic?.env).toEqual({ ELECTRON_RUN_AS_NODE: "1" });
      await others.getByRole("button", { name: "도구" }).click();
      await settingsWindow.getByRole("option", { name: "VS Code (Copilot)" }).click();
      await expect(others).toContainText("mcp-config.json");
      await expect(others).toContainText('"type": "stdio"');
      await others.getByRole("button", { name: "도구" }).click();
      await settingsWindow.getByRole("option", { name: "LM Studio" }).click();
      await expect(others).toContainText("Edit mcp.json");
    } finally {
      await app.close().catch(() => undefined);
      await rm(vault, { recursive: true, force: true });
    }
  });

  test("지울 때 부르는 정리(uninstall.js)는 Claude Code·Claude Desktop·Codex 의 devnote 등록과 지난 판의 허용 규칙을 지우고, 다른 설정은 둔다", async () => {
    const folder = await mkdtemp(join(tmpdir(), "devnote-e2e-"));
    try {
      const calls = join(folder, "claude-calls.txt");
      const fake = process.platform === "win32" ? join(folder, "claude.cmd") : join(folder, "claude");
      if (process.platform === "win32") await writeFile(fake, ['@echo off', 'echo %* >> "%~dp0claude-calls.txt"', "exit /b 0", ""].join("\r\n"));
      else await writeFile(fake, ["#!/bin/sh", 'echo "$*" >> "$(dirname "$0")/claude-calls.txt"', "exit 0", ""].join("\n"), { mode: 0o755 });
      const config = join(folder, ".claude");
      await mkdir(config, { recursive: true });
      await writeFile(join(config, "settings.json"), JSON.stringify({ theme: "dark", permissions: { allow: ["WebSearch", "mcp__devnote"] } }));
      // 가짜 claude 와 이름이 겹치지 않게 한다(macOS 는 대소문자를 가리지 않는다)
      const desktopDir = join(folder, "Claude Desktop");
      await mkdir(desktopDir, { recursive: true });
      const desktopConfig = join(desktopDir, "claude_desktop_config.json");
      await writeFile(desktopConfig, JSON.stringify({ mcpServers: { files: { command: "npx" }, devnote: { command: "DevNote.exe" } }, globalShortcut: "" }, null, 2));
      const codexHome = join(folder, ".codex");
      await mkdir(codexHome, { recursive: true });
      const codexConfig = join(codexHome, "config.toml");
      await writeFile(codexConfig, ['model = "gpt-5"', "", "[mcp_servers.devnote]", "command = 'DevNote.exe'", ""].join("\n"));
      const child = spawn(ELECTRON, [join(PROJECT_ROOT, "out", "main", "uninstall.js")], {
        env: { ...process.env, ELECTRON_RUN_AS_NODE: "1", DEVNOTE_CLAUDE_CLI: fake, CLAUDE_CONFIG_DIR: config, DEVNOTE_CLAUDE_DESKTOP_DIR: desktopDir, CODEX_HOME: codexHome, DEVNOTE_CODEX_CLI: "" },
      });
      const code = await new Promise<number | null>((done) => child.once("exit", done));
      expect(code).toBe(0);
      expect((await readFile(calls, "utf8")).replace(/"/g, "")).toContain("mcp remove --scope user devnote");
      expect(JSON.parse(await readFile(join(config, "settings.json"), "utf8"))).toEqual({ theme: "dark", permissions: { allow: ["WebSearch"] } });
      expect(JSON.parse(await readFile(desktopConfig, "utf8"))).toEqual({ mcpServers: { files: { command: "npx" } }, globalShortcut: "" });
      expect(await readFile(codexConfig, "utf8")).toBe('model = "gpt-5"\n');
    } finally {
      await rm(folder, { recursive: true, force: true });
    }
  });
});
