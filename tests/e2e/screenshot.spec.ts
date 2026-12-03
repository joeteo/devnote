import { editorBody, expect, openNote, pasteImage, seed, test, typeAtEnd } from "./app.js";

// 눈으로 확인할 화면을 남긴다. SHOTS 환경 변수가 있을 때만 돈다.
test.skip(!process.env["SHOTS"], "SHOTS 가 없으면 건너뛴다");

test("편집기 화면", async ({ page }) => {
  await seed(page, "const c = (await v.createCategory('', '개발환경 구축')).path; await v.createNote(c, 'WSL2 세팅');");
  await page.locator(".tree-row").first().click();
  await openNote(page, "WSL2 세팅");
  await typeAtEnd(page, "사전 조건");
  await page.keyboard.press("Control+Alt+1");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("먼저 wsl --install 을 실행합니다.");
  await page.waitForTimeout(2500);
  await page.screenshot({ path: process.env["SHOTS"] + "/editor.png" });
  await page.getByRole("button", { name: "정렬" }).click();
  await page.screenshot({ path: process.env["SHOTS"] + "/align.png", clip: { x: 260, y: 30, width: 950, height: 200 } });
  await page.keyboard.press("Escape");
  await page.locator(".note-body .ProseMirror").click();
  await page.keyboard.press("Control+End");
  await page.keyboard.press("Enter");
  await page.keyboard.type("> 인용한 문장입니다");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/slash.png", clip: { x: 260, y: 30, width: 950, height: 600 } });
  await page.keyboard.type("코드");
  await page.keyboard.press("Enter");
  await page.keyboard.type("## PowerShell (관리자)");
  await page.keyboard.press("Enter");
  await page.keyboard.type("wsl --install -d Ubuntu-24.04");
  await page.locator(".code-block-language").click();
  await page.getByRole("option", { name: "PowerShell" }).click();
  await page.waitForTimeout(800);
  await page.locator(".code-block").hover();
  await page.screenshot({ path: process.env["SHOTS"] + "/code.png", clip: { x: 260, y: 30, width: 950, height: 700 } });
  await page.keyboard.press("Control+End");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.type("/콜아웃");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("설치 후 재부팅이 필요합니다. 재부팅 전에는 wsl -l -v 가 빈 목록을 돌려줍니다.");
  for (const kind of ["주의", "경고", "팁"]) {
    await page.keyboard.press("Enter");
    await page.keyboard.press("Enter");
    await page.keyboard.type("/콜아웃");
    await page.keyboard.press("Enter");
    await page.keyboard.insertText(kind + " 콜아웃입니다.");
    await page.locator(".callout").last().getByRole("button", { name: "콜아웃 종류" }).click();
    await page.getByRole("option", { name: kind }).click();
  }
  await page.locator(".callout").first().getByRole("button", { name: "콜아웃 종류" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/callout.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.keyboard.press("Escape");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/callout-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });

  await page.locator(".callout").last().locator("p").click();
  await page.keyboard.press("End");
  await page.keyboard.press("Enter");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/표");
  await page.keyboard.press("Enter");
  for (const text of ["명령", "설명", "비고", "wsl -l -v", "설치된 배포판", "", "wsl --shutdown", "모두 끄기", "메모리 회수"]) {
    if (text !== "") await page.keyboard.insertText(text);
    if (text !== "메모리 회수") await page.keyboard.press("Tab");
  }
  const cells = page.locator(".note-body td");
  await cells.nth(2).click({ button: "right" });
  await page.getByRole("menuitemradio", { name: "배경 노랑" }).click();
  await page.locator(".note-body .table-block").hover();
  await cells.nth(4).click({ button: "right" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/table.png" });
  expect(1).toBe(1);
});

test("링크 화면", async ({ page }) => {
  await seed(
    page,
    "const c = (await v.createCategory('', '개발환경 구축')).path; await v.createNote(c, 'WSL2 GPU 가속'); await v.createNote(c, 'Docker Desktop 설치'); await v.createNote(c, 'Docker Compose 메모'); await v.createNote('', 'Docker 볼륨 권한 오류');",
  );
  await page.locator(".tree-row").first().click();
  await openNote(page, "Docker Desktop 설치");
  await typeAtEnd(page, "설치 프로그램에서 Use WSL 2 based engine 을 켭니다. 설치 후 Settings → Resources → WSL integration 에서 쓸 배포판을 고릅니다.");
  await openNote(page, "WSL2 GPU 가속");
  await typeAtEnd(page, "컨테이너에서 GPU 를 쓰려면 ");
  await page.keyboard.type("[[Docker");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/link-menu.png", clip: { x: 260, y: 30, width: 950, height: 500 } });
  await page.keyboard.press("Enter");
  await page.keyboard.insertText(" 를 먼저 끝내고, WSL 통합을 켭니다. 자세한 건 공식 문서를 봅니다.");
  await page.locator(".note-body a").hover();
  await page.waitForTimeout(900);
  await page.screenshot({ path: process.env["SHOTS"] + "/link-preview.png", clip: { x: 260, y: 30, width: 950, height: 500 } });
  await page.mouse.move(5, 500);
  await page.keyboard.press("End");
  for (let i = 0; i < 3; i += 1) await page.keyboard.press("ArrowLeft");
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await page.keyboard.press("Control+Shift+ArrowLeft");
  await page.keyboard.press("Control+k");
  await page.keyboard.type("Dock");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/link-popover.png", clip: { x: 260, y: 30, width: 950, height: 500 } });
  expect(1).toBe(1);
});

test("각주 화면", async ({ page }) => {
  await seed(page, "await v.createNote('', 'I2C 정리');");
  await openNote(page, "I2C 정리");
  await typeAtEnd(page, "I2C 클럭 스트레칭을 지원하지 않는 슬레이브가 있다");
  await page.keyboard.press("Control+Alt+f");
  await page.keyboard.insertText("TW8819 데이터시트 Rev 1.2, 섹션 9.3 참조");
  await page.keyboard.press("Enter");
  await page.keyboard.insertText(". 이 경우 마스터 쪽 타임아웃을 늘린다");
  await page.keyboard.press("Control+Alt+f");
  await page.keyboard.insertText("STM32 HAL I2C 드라이버는 기본 25ms");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/footnote-edit.png", clip: { x: 260, y: 30, width: 950, height: 450 } });
  await page.keyboard.press("Enter");
  await page.locator(".footnote-ref").first().hover();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/footnote.png", clip: { x: 260, y: 30, width: 950, height: 450 } });
  expect(1).toBe(1);
});

test("수식 화면", async ({ page }) => {
  await seed(page, "await v.createNote('', '전력 계산');");
  await openNote(page, "전력 계산");
  await typeAtEnd(page, "전류는 ");
  await page.keyboard.type("$I = V/R$");
  await page.keyboard.insertText(" 로 구하고, 평균 전력은 다음과 같다.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("$$P_{avg} = \\frac{1}{T}\\int_0^T v(t)i(t)\\,dt$$");
  await page.locator(".math-block").click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/math.png", clip: { x: 260, y: 30, width: 950, height: 500 } });
  expect(1).toBe(1);
});

test("이미지 화면", async ({ page }) => {
  await seed(page, "await v.createNote('', '이미지');");
  await openNote(page, "이미지");
  await typeAtEnd(page, "Windows 기능 켜기에서 두 항목을 체크합니다.");
  await page.keyboard.press("Enter");
  await pasteImage(page, 820, 460);
  await editorBody(page).locator("figure img").first().click();
  await page.keyboard.press("Enter");
  await page.keyboard.insertText("기능 체크 화면");
  await pasteImage(page, 600, 300);
  await expect(editorBody(page).locator("figure")).toHaveCount(2);
  await page.keyboard.insertText("두 번째 이미지 아래 문단입니다.");
  await editorBody(page).locator("figure img").nth(1).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/image.png" });
  await page.emulateMedia({ colorScheme: "dark" });
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/image-dark.png" });
  await page.emulateMedia({ colorScheme: "light" });
  await expect(editorBody(page).locator("figure")).toHaveCount(2);
  await editorBody(page).locator("figure img").first().hover();
  await page.waitForTimeout(200);
  await page.screenshot({ path: process.env["SHOTS"] + "/image-hover.png", clip: { x: 260, y: 30, width: 950, height: 500 } });
  await page.getByRole("button", { name: "크게 보기" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/image-viewer.png" });
});

test("다이어그램 화면", async ({ page }) => {
  await seed(page, "await v.createNote('', '다이어그램');");
  await openNote(page, "다이어그램");
  await typeAtEnd(page, "부팅 흐름입니다.");
  await page.keyboard.press("Enter");
  await page.keyboard.type("/다이어그램");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(800);
  await page.screenshot({ path: process.env["SHOTS"] + "/diagram-kinds.png" });
  await page.getByRole("dialog", { name: "다이어그램 종류" }).getByRole("button", { name: /흐름도/ }).click();
  const diagramEditor = page.getByRole("dialog", { name: "다이어그램 편집" });
  await diagramEditor.getByRole("button", { name: /완료/ }).click();
  await expect(diagramEditor).toHaveCount(0);
  const card = editorBody(page).locator("figure[data-diagram] .diagram-frame");
  await expect(card.locator("svg")).toBeVisible();
  await card.hover();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/diagram-hover.png" });
  await card.click();
  await page.mouse.move(5, 300);
  await page.waitForTimeout(200);
  await page.screenshot({ path: process.env["SHOTS"] + "/diagram-selected.png" });
  const handle = editorBody(page).locator("figure[data-diagram] .figure-resize-handle.bottom-right");
  const grip = await handle.boundingBox();
  if (grip === null) throw new Error("손잡이가 보이지 않습니다");
  await page.mouse.move(grip.x + 5, grip.y + 5);
  await page.mouse.down();
  await page.mouse.move(grip.x + 160, grip.y + 5, { steps: 6 });
  await page.screenshot({ path: process.env["SHOTS"] + "/diagram-resizing.png" });
  await page.mouse.up();
  await page.waitForTimeout(200);
  await page.screenshot({ path: process.env["SHOTS"] + "/diagram-resized.png" });
  await card.hover();
  await page.getByRole("button", { name: "크게 보기" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/diagram-viewer.png" });
});

test("이미지 편집 화면", async ({ page }) => {
  await seed(page, "await v.createNote('', '편집 화면');");
  await openNote(page, "편집 화면");
  await editorBody(page).click();
  await pasteImage(page, 1200, 700);
  await editorBody(page).locator("figure img").dblclick();
  const stage = page.locator(".image-stage");
  await stage.locator(".excalidraw canvas").first().waitFor();
  await page.waitForTimeout(400);
  const area = await stage.boundingBox();
  if (area === null) throw new Error("캔버스 없음");
  const zoom = Math.min(1, (area.width * 0.9) / 1200, (area.height * 0.9) / 700);
  const box = { x: area.x + (area.width - 1200 * zoom) / 2, y: area.y + (area.height - 700 * zoom) / 2, width: 1200 * zoom, height: 700 * zoom };
  const drag = async (from: [number, number], to: [number, number]): Promise<void> => {
    await page.mouse.move(box.x + box.width * from[0], box.y + box.height * from[1]);
    await page.mouse.down();
    await page.mouse.move(box.x + box.width * to[0], box.y + box.height * to[1], { steps: 6 });
    await page.mouse.up();
  };
  await drag([0.1, 0.1], [0.4, 0.3]);
  await page.keyboard.press("h");
  await drag([0.1, 0.48], [0.6, 0.48]);
  await page.keyboard.press("a");
  await drag([0.8, 0.8], [0.45, 0.35]);
  await page.keyboard.press("m");
  await drag([0.65, 0.1], [0.9, 0.25]);
  await page.keyboard.press("n");
  for (const x of [0.62, 0.72, 0.82]) await page.mouse.click(box.x + box.width * x, box.y + box.height * 0.85);
  await page.keyboard.press("t");
  await page.mouse.click(box.x + box.width * 0.2, box.y + box.height * 0.7);
  await page.keyboard.insertText("여기를 체크");
  await page.waitForTimeout(300);
  await page.screenshot({ path: process.env["SHOTS"] + "/image-editor.png" });
  await expect(page.getByRole("dialog", { name: "이미지 편집" })).toBeVisible();
});
