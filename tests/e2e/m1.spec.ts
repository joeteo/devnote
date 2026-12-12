import { existsSync } from "node:fs";
import { readdir, writeFile } from "node:fs/promises";
import { join } from "node:path";
import {
  dragRow,
  editorBody,
  expect,
  noteFile,
  openNote,
  readText,
  rewriteFirstParagraph,
  seed,
  statusBar,
  test,
  treeRow,
  typeAtEnd,
} from "./app.js";

test.describe("창", () => {
  test("메뉴 막대가 없고 상단 바가 제목 표시줄이다", async ({ app, page }) => {
    const hasMenu = await app.evaluate(({ Menu }) => Menu.getApplicationMenu() !== null);
    expect(hasMenu).toBe(process.platform === "darwin");
    await expect(page.locator(".top-bar")).toHaveCSS("-webkit-app-region", "drag");
  });

  test("상단 바의 앱 아이콘과 Vault 이름은 OS 창 버튼과 겹치지 않는다", async ({ app, page }) => {
    await expect(page.locator(".top-bar-vault")).toBeVisible();
    if (process.platform === "darwin") {
      // macOS 는 맥 창 관례대로 앱 아이콘 없이 Vault 이름을 창 가운데에 둔다. 신호등(너비 약 52px)과 겹치지 않는다
      await expect(page.locator(".top-bar-logo")).toBeHidden();
      const vault = await page.locator(".top-bar-vault").boundingBox();
      const bar = await page.locator(".top-bar").boundingBox();
      const lights = await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.getWindowButtonPosition() ?? null);
      if (vault === null || bar === null || lights === null) throw new Error("상단 바·Vault 이름·신호등 자리를 읽지 못했다");
      expect(Math.abs(vault.x + vault.width / 2 - (bar.x + bar.width / 2))).toBeLessThan(2);
      expect(vault.x).toBeGreaterThanOrEqual(lights.x + 52 + 8);
    } else {
      // Windows·Linux 는 창 버튼이 오른쪽에 있어 앱 아이콘이 왼쪽 끝에서 시작한다
      const logo = await page.locator(".top-bar-logo").boundingBox();
      if (logo === null) throw new Error("앱 아이콘이 없다");
      expect(logo.x).toBeLessThan(40);
    }
  });
});

test.describe("노트 만들기와 저장", () => {
  test("폴더와 노트를 만들고 쓰면 파일에 저장된다", async ({ page, vault }) => {
    await page.getByRole("button", { name: "새 폴더" }).click();
    // 트리에 이름 칸이 뜬 뒤에 친다
    await expect(page.locator(".tree-name-input")).toBeFocused();
    await page.keyboard.insertText("개발환경");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "개발환경")).toBeVisible();
    await expect(statusBar(page)).toContainText("'개발환경' 폴더를 만들었습니다");

    // 새 노트는 바로 열리고 커서가 비어 있는 제목 칸에 있다
    await page.keyboard.press("ControlOrMeta+N");
    const title = page.getByRole("textbox", { name: "노트 제목" });
    await expect(title).toBeFocused();
    await expect(title).toHaveValue("");
    await expect(title).toHaveAttribute("placeholder", "제목을 입력하세요");
    await page.keyboard.insertText("WSL2 세팅");
    await page.keyboard.press("Enter");
    await expect(treeRow(page, "WSL2 세팅")).toBeVisible();

    // Enter 로 본문에 내려와 바로 쓴다
    await page.keyboard.insertText("본문 첫 줄");
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });
    const html = await readText(noteFile(vault, "개발환경", "WSL2-세팅.html"));
    expect(html).toContain("<h1>WSL2 세팅</h1>");
    expect(html).toContain("<p>본문 첫 줄</p>");
    // 저장됨은 잠깐 보이고 사라진다
    await expect(statusBar(page).getByText("저장됨")).toBeHidden({ timeout: 6000 });
  });

  test("새 노트 제목을 비워 두고 본문으로 가면 '제목 없음' 으로 남는다", async ({ page, vault }) => {
    await page.keyboard.press("ControlOrMeta+N");
    await expect(page.getByRole("textbox", { name: "노트 제목" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.insertText("메모");
    await expect(treeRow(page, "제목 없음")).toBeVisible();
    await expect.poll(() => readText(noteFile(vault, "제목-없음.html")), { timeout: 6000 }).toContain("<p>메모</p>");
  });

  test("본문을 고친 직후 제목을 바꿔도 멈추지 않고 파일이 하나만 남는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '옛 제목');");
    await openNote(page, "옛 제목");
    await typeAtEnd(page, "바로 이어서");

    const title = page.getByRole("textbox", { name: "노트 제목" });
    await title.fill("새 제목");
    await title.press("Enter");

    await expect(treeRow(page, "새 제목")).toBeVisible();
    // 맨 위에 만들면 순서 목록(_category.json)도 생긴다. 노트 파일만 본다
    await expect.poll(async () => (await readdir(join(vault, "notes"))).filter((name) => name.endsWith(".html"))).toEqual(["새-제목.html"]);
    await expect.poll(() => readText(noteFile(vault, "새-제목.html"))).toContain("바로 이어서");
  });
});

test.describe("트리 재배치", () => {
  test("노트를 다른 폴더로 끌어 옮긴다", async ({ page, vault }) => {
    await seed(page, "await v.createCategory('', '도착'); await v.createNote('', '옮길 노트');");
    await dragRow(page, "옮길 노트", "도착");
    await expect(statusBar(page)).toContainText("'옮길 노트'를 옮겼습니다");
    expect(existsSync(noteFile(vault, "도착", "옮길-노트.html"))).toBe(true);
    expect(existsSync(noteFile(vault, "옮길-노트.html"))).toBe(false);
  });

  test("하위 폴더가 있는 폴더를 끌어 옮긴다", async ({ page, vault }) => {
    await seed(
      page,
      "const a = (await v.createCategory('', '출발')).path; const b = (await v.createCategory(a, '하위')).path; await v.createNote(b, '노트'); await v.createCategory('', '도착');",
    );
    await dragRow(page, "출발", "도착");
    await expect(statusBar(page)).toContainText("'출발' 폴더(노트 1개 포함)를 옮겼습니다", { timeout: 10_000 });
    expect(existsSync(noteFile(vault, "도착", "출발", "하위", "노트.html"))).toBe(true);
  });

  test("폴더를 자기 하위로는 옮기지 않는다", async ({ page, vault }) => {
    await seed(page, "const a = (await v.createCategory('', '부모')).path; await v.createCategory(a, '자식');");
    await treeRow(page, "부모").click();
    await dragRow(page, "부모", "자식");
    expect(existsSync(noteFile(vault, "부모", "자식"))).toBe(true);
  });

  test("Delete 로 폴더를 안의 노트와 함께 휴지통에 보낸다", async ({ page, vault }) => {
    await seed(page, "const a = (await v.createCategory('', '버릴 곳')).path; await v.createNote(a, '안의 노트');");
    await treeRow(page, "버릴 곳").click();
    await page.keyboard.press("Delete");
    // 노트가 든 폴더는 묻는다
    const confirm = page.getByRole("alertdialog");
    await expect(confirm).toContainText("'버릴 곳' 폴더(노트 1개 포함)를 휴지통으로 옮길까요?");
    await confirm.getByRole("button", { name: "휴지통으로 옮기기" }).click();
    await expect(statusBar(page)).toContainText("'버릴 곳' 폴더(노트 1개 포함)를 휴지통으로 옮겼습니다", { timeout: 10_000 });
    await expect(treeRow(page, "버릴 곳")).toHaveCount(0);
    expect(existsSync(noteFile(vault, "버릴-곳"))).toBe(false);
    // 앱 휴지통(.devnote/trash)에 들어간다
    const entries = (await page.evaluate("window.devnote.vault.trashEntries()")) as { title: string; noteCount: number }[];
    expect(entries[0]).toMatchObject({ title: "버릴 곳", noteCount: 1 });
    expect(existsSync(join(vault, ".devnote", "trash"))).toBe(true);
  });

  test("깊은 곳으로 옮기면 경로 길이를 경고한다", async ({ page }) => {
    const longName = "아주 긴 한글 폴더 이름 아주 긴 한글 폴더 이름 아주 긴 한글 폴더";
    await seed(
      page,
      `let p = ''; for (let i = 0; i < 4; i++) p = (await v.createCategory(p, '${longName} ' + i)).path; await v.createNote('', '긴 제목의 노트 긴 제목의 노트 긴 제목의 노트');`,
    );
    for (let level = 0; level < 3; level += 1) await treeRow(page, `${longName} ${level}`).click();
    await dragRow(page, "긴 제목의 노트 긴 제목의 노트 긴 제목의 노트", `${longName} 3`);
    await expect(statusBar(page)).toContainText("Windows 제한(260자)", { timeout: 10_000 });
  });
});

test.describe("열린 노트의 바깥 변경", () => {
  test("저장할 것이 없으면 다시 읽는다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '바깥');");
    await openNote(page, "바깥");
    await typeAtEnd(page, "처음");
    await expect(statusBar(page)).toContainText("저장됨", { timeout: 6000 });

    await rewriteFirstParagraph(noteFile(vault, "바깥.html"), "밖에서 고침");
    await expect(editorBody(page)).toHaveText("밖에서 고침");
    await expect(statusBar(page)).toContainText("다른 곳에서 수정된 내용을 불러왔습니다");
  });

  test("편집 중이면 자동 저장을 멈추고 고르게 한다 — 수정된 내용 불러오기", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '충돌');");
    const file = noteFile(vault, "충돌.html");
    await openNote(page, "충돌");
    await typeAtEnd(page, "내 글");
    await rewriteFirstParagraph(file, "밖의 글");

    const bar = page.getByRole("alert").filter({ hasText: "다른 곳에서 이 노트를 수정했습니다" });
    await expect(bar).toBeVisible();
    await page.waitForTimeout(3000);
    expect(await readText(file)).toContain("<p>밖의 글</p>");

    await bar.getByRole("button", { name: "수정된 내용 불러오기" }).click();
    await expect(editorBody(page)).toHaveText("밖의 글");
    await page.waitForTimeout(2500);
    expect(await readText(file)).toContain("<p>밖의 글</p>");
  });

  test("편집 중이면 자동 저장을 멈추고 고르게 한다 — 내 내용으로 덮어쓰기", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '충돌');");
    const file = noteFile(vault, "충돌.html");
    await openNote(page, "충돌");
    await typeAtEnd(page, "내 글");
    await rewriteFirstParagraph(file, "밖의 글");

    await page.getByRole("button", { name: "내 내용으로 덮어쓰기" }).click();
    await expect.poll(() => readText(file)).toContain("<p>내 글</p>");
  });

  test.describe("알림이 자동 저장보다 늦게 오면", () => {
    test.use({ watchDelayMs: 3000 });

    test("저장할 때 바깥 변경을 알아채 덮어쓰지 않고 고르게 한다", async ({ page, vault }) => {
      await seed(page, "await v.createNote('', '늦은알림');");
      const file = noteFile(vault, "늦은알림.html");
      await openNote(page, "늦은알림");
      // 노트를 만들고 연 변경의 알림 묶음이 나간 뒤에 시작한다. 그래야 바깥 변경 알림이 3초 늦는다
      await page.waitForTimeout(3500);
      await typeAtEnd(page, "내 글");
      await rewriteFirstParagraph(file, "밖의 글");

      // 자동 저장(2초)이 알림(3초)보다 먼저 돈다
      const bar = page.getByRole("alert").filter({ hasText: "다른 곳에서 이 노트를 수정했습니다" });
      await expect(bar).toBeVisible();
      expect(await readText(file)).toContain("<p>밖의 글</p>");

      await bar.getByRole("button", { name: "내 내용으로 덮어쓰기" }).click();
      await expect.poll(() => readText(file)).toContain("<p>내 글</p>");
    });
  });

  test("다른 프로그램이 파일을 비우고 다시 써도 편집기를 닫지 않고 고르게 한다", async ({ page, vault }) => {
    await seed(page, "await v.createNote('', '다시 쓰기');");
    const file = noteFile(vault, "다시-쓰기.html");
    await openNote(page, "다시 쓰기");
    await typeAtEnd(page, "내 글");
    const html = await readText(file);
    // 빈 동안 트리를 다시 읽어도 노트가 빠지지 않아야 편집기가 쓰지 않은 내 글을 지닌 채 남는다
    await writeFile(file, "", "utf8");
    await page.waitForTimeout(800);
    await writeFile(file, html.replace("</article>", "  <p>밖의 글</p>\n</article>"), "utf8");

    await expect(editorBody(page)).toContainText("내 글");
    await page.getByRole("button", { name: "내 내용으로 덮어쓰기" }).click();
    await expect.poll(() => readText(file)).toContain("<p>내 글</p>");
  });

  test("부딪힌 채로 창을 닫으면 묻고, 취소하면 닫지 않는다", async ({ app, page, vault }) => {
    await seed(page, "await v.createNote('', '닫기');");
    const file = noteFile(vault, "닫기.html");
    await openNote(page, "닫기");
    await typeAtEnd(page, "닫기 전 내 글");
    await rewriteFirstParagraph(file, "밖의 글");
    await expect(page.getByRole("button", { name: "내 내용으로 덮어쓰기" })).toBeVisible();

    const requestClose = () => app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0]?.close());
    await requestClose();
    const dialog = page.getByRole("alertdialog");
    await expect(dialog).toContainText("저장되지 않은 내용이 있습니다");
    await dialog.getByRole("button", { name: "취소" }).click();
    await expect(dialog).toHaveCount(0);
    await page.waitForTimeout(500);
    expect(app.windows()).toHaveLength(1);

    const closed = app.waitForEvent("close");
    await requestClose();
    await page.getByRole("alertdialog").getByRole("button", { name: "내 내용으로 덮어쓰고 닫기" }).click();
    await closed;
    expect(await readText(file)).toContain("닫기 전 내 글");
  });
});
