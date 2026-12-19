import { editorBody, expect, noteFile, openNote, readText, seed, test } from "./app.js";
import type { Page } from "@playwright/test";

/** 머리글 행과 본문 행으로 된 표 하나짜리 노트 */
async function seedTable(page: Page, title: string, header: readonly string[], rows: readonly (readonly string[])[]): Promise<void> {
  const row = (cells: readonly string[], tag: string) => `<tr>${cells.map((cell) => `<${tag}>${cell}</${tag}>`).join("")}</tr>`;
  const table = `<table><thead>${row(header, "th")}</thead><tbody>${rows.map((cells) => row(cells, "td")).join("")}</tbody></table>`;
  await seed(
    page,
    `const r = await v.createNote('', '${title}'); const n = r.result.note; await v.saveNote(n.categoryPath, n.fileName, '<article data-id="' + n.id + '"><h1>${title}</h1>${table}<p>아래</p></article>');`,
  );
  await openNote(page, title);
}

/** 행(머리글 포함 1부터)·열(0부터)의 칸 */
function cell(page: Page, row: number, column: number) {
  return editorBody(page).locator("tr").nth(row - 1).locator("td, th").nth(column);
}

test.describe("표 수식", () => {
  test("= 로 시작하는 식은 칸을 나가면 결과를 보이고, 들어가면 식을 보이며, 가리킨 칸이 바뀌면 다시 계산한다", async ({ page, vault }) => {
    await seedTable(page, "금액", ["수량", "단가", "금액"], [["3", "1,500", ""]]);
    await cell(page, 2, 2).click();
    await page.keyboard.type("=A2*B2");
    await cell(page, 2, 0).click();
    await expect(cell(page, 2, 2)).toHaveText("4500");
    await expect.poll(() => readText(noteFile(vault, "금액.html")), { timeout: 6000 }).toContain('<td data-formula="=A2*B2">4500</td>');

    await cell(page, 2, 2).click();
    await expect(cell(page, 2, 2)).toHaveText("=A2*B2");
    // 식을 고치는 동안 표 위에 열 글자, 왼쪽에 행 번호
    await expect(cell(page, 1, 1)).toHaveAttribute("data-column-label", "B");
    await expect(cell(page, 2, 0)).toHaveAttribute("data-row-label", "2");

    await cell(page, 2, 0).click();
    await page.keyboard.press("End");
    await page.keyboard.type("0");
    await expect(cell(page, 2, 2)).toHaveText("45000");
  });

  test("식을 고치는 중에 칸을 누르면 주소를, 끌면 범위를 넣고, 식의 주소와 그 칸을 같은 색으로 칠한다", async ({ page }) => {
    await seedTable(page, "주소", ["가", "나", "합"], [["1", "2", ""], ["3", "4", ""]]);
    await cell(page, 2, 2).click();
    await page.keyboard.type("=");
    await cell(page, 2, 0).click();
    await page.keyboard.type("*");
    await cell(page, 2, 1).click();
    await expect(cell(page, 2, 2)).toHaveText("=A2*B2");
    // 주소마다 색: 글의 주소와 가리키는 칸이 같은 색 번호
    await expect(cell(page, 2, 2).locator(".formula-ref-text")).toHaveText(["A2", "B2"]);
    await expect(cell(page, 2, 0)).toHaveClass(/formula-ref-0/);
    await expect(cell(page, 2, 1)).toHaveClass(/formula-ref-1/);

    await cell(page, 3, 2).click();
    await expect(cell(page, 2, 2)).toHaveText("2");
    await page.keyboard.type("=SUM(");
    const from = await cell(page, 2, 0).boundingBox();
    const to = await cell(page, 3, 1).boundingBox();
    await page.mouse.move(from!.x + 8, from!.y + from!.height / 2);
    await page.mouse.down();
    await page.mouse.move(to!.x + 8, to!.y + to!.height / 2, { steps: 4 });
    // 끄는 동안 고른 범위를 칠한다
    await expect(editorBody(page).locator(".formula-ref-cell")).toHaveCount(4);
    await page.mouse.up();
    await page.keyboard.type(")");
    await expect(cell(page, 3, 2)).toHaveText("=SUM(A2:B3)");
    await editorBody(page).locator("p", { hasText: "아래" }).click();
    await expect(cell(page, 3, 2)).toHaveText("10");
  });

  test("'= 로 시작하면 글로 두고 다시 들어가면 ' 를 보이며, 못 내는 식은 #오류 와 까닭을 보인다", async ({ page, vault }) => {
    await seedTable(page, "오류", ["가", "나"], [["", ""]]);
    await cell(page, 2, 0).click();
    await page.keyboard.type("'=0x1F");
    await cell(page, 2, 1).click();
    await page.keyboard.type("=1/0");
    await editorBody(page).locator("p", { hasText: "아래" }).click();

    await expect(cell(page, 2, 0)).toHaveText("=0x1F");
    await expect(cell(page, 2, 1)).toHaveText("#오류");
    await expect(cell(page, 2, 1)).toHaveAttribute("title", "0으로 나눌 수 없습니다");
    await expect.poll(() => readText(noteFile(vault, "오류.html")), { timeout: 6000 }).toMatch(/<td>=0x1F<\/td>\s*<td data-formula="=1\/0">#오류<\/td>/);

    // 다시 들어가면 ' 를 붙여 보이고, 고쳐도 글로 남는다
    await cell(page, 2, 0).click();
    await expect(cell(page, 2, 0)).toHaveText("'=0x1F");
    await page.keyboard.press("End");
    await page.keyboard.type("0");
    await editorBody(page).locator("p", { hasText: "아래" }).click();
    await expect(cell(page, 2, 0)).toHaveText("=0x1F0");
    await expect(cell(page, 2, 0)).not.toHaveAttribute("data-formula");
  });

  test("식을 고치다 Esc 를 누르면 고친 것을 버리고, Enter 를 누르면 넣고 칸을 나간다", async ({ page }) => {
    await seedTable(page, "취소", ["수량", "단가", "금액"], [["3", "1500", ""]]);
    await cell(page, 2, 2).click();
    await page.keyboard.type("=A2*B2");
    await cell(page, 2, 0).click();
    await expect(cell(page, 2, 2)).toHaveText("4500");

    await cell(page, 2, 2).click();
    await page.keyboard.press("End");
    await page.keyboard.type("+1");
    await expect(cell(page, 2, 2)).toHaveText("=A2*B2+1");
    await page.keyboard.press("Escape");
    await expect(cell(page, 2, 2)).toHaveText("4500");
    await cell(page, 2, 2).click();
    await expect(cell(page, 2, 2)).toHaveText("=A2*B2");

    // Enter 는 넣고 아래 칸으로 간다. 아래 칸이 없으면 칸을 고른 채 나온다
    await page.keyboard.press("End");
    await page.keyboard.type("+1");
    await page.keyboard.press("Enter");
    await expect(cell(page, 2, 2)).toHaveText("4501");
    await expect(editorBody(page).locator("tr")).toHaveCount(2);
  });

  test("16진수·비트 연산으로 바이트를 합치고, 숫자 서식은 보이는 모양만 바꾼다", async ({ page, vault }) => {
    await seedTable(page, "레지스터", ["상위", "하위", "값"], [["0x1F", "0x34", ""], ["1500000", "", ""]]);
    await cell(page, 2, 2).click();
    await page.keyboard.type("=(A2<<8)|B2");
    await cell(page, 3, 1).click();
    await expect(cell(page, 2, 2)).toHaveText("7988");

    // 칸을 칸째로 고르면(우클릭 뒤 Esc) 칸 서식 막대에서 숫자 서식을 입힌다
    const bar = page.getByRole("toolbar", { name: "칸 서식" });
    await cell(page, 2, 2).click({ button: "right" });
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: "16진수", exact: true }).click();
    await cell(page, 3, 1).click();
    await expect(cell(page, 2, 2)).toHaveText("0x1F34");

    // 16진수 칸에서는 소수 자리 단추가 16진수 자리 수 단추로 바뀐다
    await cell(page, 2, 2).click({ button: "right" });
    await page.keyboard.press("Escape");
    await expect(bar.getByRole("button", { name: "소수 자리 늘리기" })).toHaveCount(0);
    await bar.getByRole("button", { name: "16진수 자리 늘리기" }).click();
    await bar.getByRole("button", { name: "16진수 자리 늘리기" }).click();
    await expect(cell(page, 2, 2)).toHaveText("0x001F34");
    await expect(cell(page, 2, 2)).toHaveAttribute("data-digits", "6");
    await bar.getByRole("button", { name: "16진수 자리 줄이기" }).click();
    await expect(cell(page, 2, 2)).toHaveText("0x01F34");
    await cell(page, 3, 1).click();

    await cell(page, 3, 0).click({ button: "right" });
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: "천 단위 쉼표" }).click();
    await bar.getByRole("button", { name: "소수 자리 늘리기" }).click();
    await cell(page, 3, 1).click();
    await expect(cell(page, 3, 0)).toHaveText("1,500,000.0");
    await cell(page, 3, 0).click();
    await expect(cell(page, 3, 0)).toHaveText("1500000");
    await cell(page, 3, 1).click();
    await expect.poll(() => readText(noteFile(vault, "레지스터.html")), { timeout: 6000 }).toContain(
      '<td data-value="1500000" data-comma="on" data-decimals="1">1,500,000.0</td>',
    );
  });

  test("Ctrl+D 로 위 칸의 식을 아래로 채우고, 위에 행을 넣으면 식의 주소가 따라간다", async ({ page }) => {
    await seedTable(page, "채우기", ["수량", "단가", "금액"], [["2", "10", ""], ["3", "20", ""], ["4", "30", ""]]);
    await cell(page, 2, 2).click();
    await page.keyboard.type("=A2*B2");
    await cell(page, 3, 2).click();
    await page.keyboard.press("ControlOrMeta+D");
    await cell(page, 4, 1).click();
    await expect(cell(page, 3, 2)).toHaveText("60");

    // 여러 칸을 골라 맨 위 칸을 채운다
    await cell(page, 2, 2).click();
    await page.keyboard.down("Shift");
    await cell(page, 4, 2).click();
    await page.keyboard.up("Shift");
    await page.keyboard.press("ControlOrMeta+D");
    await cell(page, 4, 1).click();
    await expect(cell(page, 4, 2)).toHaveText("120");

    await cell(page, 2, 0).click({ button: "right" });
    await page.getByRole("menu", { name: "표" }).getByRole("menuitem", { name: "위에 행 추가" }).click();
    await cell(page, 4, 2).click();
    await expect(cell(page, 4, 2)).toHaveText("=A4*B4");
  });

  test("식을 넣고 그 칸부터 끌어 고른 뒤 메뉴로 채우면 행마다 식이 들어가고, 같은 간격의 숫자 두 칸은 이어 채운다", async ({ page, vault }) => {
    await seedTable(page, "끌어채우기", ["수량", "단가", "금액"], [["3", "100", ""], ["4", "200", ""], ["5", "300", ""]]);
    await cell(page, 2, 2).click();
    await page.keyboard.type("=A2*B2");
    await page.keyboard.press("Enter");
    const from = (await cell(page, 2, 2).boundingBox())!;
    const to = (await cell(page, 4, 2).boundingBox())!;
    await page.mouse.move(from.x + 10, from.y + from.height / 2);
    await page.mouse.down();
    await page.mouse.move(to.x + 10, to.y + to.height / 2, { steps: 5 });
    await page.mouse.up();
    await cell(page, 3, 2).click({ button: "right" });
    await page.getByRole("menuitem", { name: "아래로 채우기" }).click();
    await expect(cell(page, 3, 2)).toHaveText("800");
    await expect(cell(page, 4, 2)).toHaveText("1500");
    await expect.poll(() => readText(noteFile(vault, "끌어채우기.html")), { timeout: 6000 }).toContain('<td data-formula="=A4*B4">1500</td>');

    // 1, 2 다음 빈 칸은 3
    await cell(page, 4, 0).click();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await cell(page, 2, 0).click();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("1");
    await cell(page, 3, 0).click();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("2");
    await cell(page, 2, 0).click();
    await page.keyboard.down("Shift");
    await cell(page, 4, 0).click();
    await page.keyboard.up("Shift");
    await page.keyboard.press("ControlOrMeta+D");
    await expect(cell(page, 4, 0)).toHaveText("3");
  });

  test("칸째로 고른 칸을 Delete 로 지우면 식도 지워지고 숫자 서식은 남는다", async ({ page, vault }) => {
    await seedTable(page, "칸지우기", ["값", "두배"], [["0x10", ""], ["3", ""]]);
    await cell(page, 2, 1).click();
    await page.keyboard.type("=A2*2");
    await cell(page, 3, 1).click();
    await page.keyboard.type("=A3*2");
    await cell(page, 3, 0).click();
    await expect(cell(page, 2, 1)).toHaveText("32");
    await cell(page, 2, 1).click({ button: "right" });
    await page.keyboard.press("Escape");
    await page.getByRole("toolbar", { name: "칸 서식" }).getByRole("button", { name: "16진수", exact: true }).click();
    await expect(cell(page, 2, 1)).toHaveText("0x20");

    await page.keyboard.down("Shift");
    await cell(page, 3, 1).click();
    await page.keyboard.up("Shift");
    await page.keyboard.press("Delete");
    await expect(cell(page, 2, 1)).toHaveText("");
    await expect(cell(page, 3, 1)).toHaveText("");
    await expect(cell(page, 2, 1)).not.toHaveAttribute("data-formula", /./);
    await expect(cell(page, 2, 1)).toHaveAttribute("data-hex", "on");
    // 다른 칸을 고쳐도 지운 식이 되살아나지 않는다
    await cell(page, 2, 0).click();
    await page.keyboard.type("1");
    await cell(page, 3, 0).click();
    await expect(cell(page, 2, 1)).toHaveText("");
    await page.keyboard.press("ControlOrMeta+z");
  });

  test("배경색 패널의 조건으로 범위 밖 값을 칠하고, 값이 바뀌면 다시 따지며, 아래로 채우면 조건도 따라간다", async ({ page, vault }) => {
    await seedTable(page, "조건색", ["클럭"], [["1000"], ["1200"], ["800"], [""]]);
    await cell(page, 2, 0).click();
    await page.keyboard.down("Shift");
    await cell(page, 4, 0).click();
    await page.keyboard.up("Shift");
    const bar = page.getByRole("toolbar", { name: "칸 서식" });
    await bar.getByRole("button", { name: "배경색" }).click();
    const condition = bar.getByRole("group", { name: "조건" });
    // 조건은 접혀 있다가 펼친다
    await expect(condition.getByRole("textbox")).toHaveCount(0);
    await condition.getByRole("button", { name: "조건" }).click();
    await condition.getByRole("combobox", { name: "조건 종류" }).click();
    await condition.getByRole("option", { name: "범위 밖" }).click();
    await condition.getByRole("textbox", { name: "최소" }).fill("900");
    await condition.getByRole("textbox", { name: "최대" }).fill("1100");
    await condition.getByRole("menuitemradio", { name: "조건 맞으면 빨강" }).click();

    await expect(cell(page, 2, 0)).not.toHaveAttribute("data-when-hit", /./);
    await expect(cell(page, 3, 0)).toHaveAttribute("data-when-hit", "on");
    await expect(cell(page, 4, 0)).toHaveAttribute("data-when-hit", "on");
    await expect.poll(() => readText(noteFile(vault, "조건색.html")), { timeout: 6000 }).toContain('<td data-when="out:900~1100" data-when-bg="red" data-when-hit="on">1200</td>');

    // 값을 고치면 다시 따진다
    await cell(page, 3, 0).click();
    await page.keyboard.press("End");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.press("Backspace");
    await page.keyboard.type("050");
    await cell(page, 5, 0).click();
    await expect(cell(page, 3, 0)).not.toHaveAttribute("data-when-hit", /./);

    // 아래로 채우기는 조건도 넣는다(800 → 801 도 범위 밖)
    await cell(page, 4, 0).click();
    await page.keyboard.down("Shift");
    await cell(page, 5, 0).click();
    await page.keyboard.up("Shift");
    await page.keyboard.press("ControlOrMeta+D");
    await expect(cell(page, 5, 0)).toHaveAttribute("data-when", "out:900~1100");
    await expect(cell(page, 5, 0)).toHaveAttribute("data-when-hit", "on");

    // 조건 없음으로 지운다
    await cell(page, 4, 0).click({ button: "right" });
    await page.keyboard.press("Escape");
    await bar.getByRole("button", { name: "배경색" }).click();
    // 조건이 있는 칸은 펼친 채로 열린다
    await expect(condition.getByRole("combobox", { name: "조건 종류" })).toHaveText("범위 밖");
    await condition.getByRole("menuitemradio", { name: "조건 없음" }).click();
    await expect(cell(page, 4, 0)).not.toHaveAttribute("data-when", /./);
    await expect(cell(page, 4, 0)).not.toHaveAttribute("data-when-hit", /./);
  });

  test("조건 이상(≥)은 경계값도 칠하고, 다르면(≠)은 글을 대소문자 없이 비교한다", async ({ page }) => {
    await seedTable(page, "조건글", ["클럭", "결과"], [["1000000", "PASS"], ["999999", "fail"]]);
    const bar = page.getByRole("toolbar", { name: "칸 서식" });
    const condition = bar.getByRole("group", { name: "조건" });
    const setCondition = async (row: number, column: number, kind: string, value: string): Promise<void> => {
      await cell(page, row, column).click();
      await page.keyboard.down("Shift");
      await cell(page, row + 1, column).click();
      await page.keyboard.up("Shift");
      await bar.getByRole("button", { name: "배경색" }).click();
      await condition.getByRole("button", { name: "조건" }).click();
      await condition.getByRole("combobox", { name: "조건 종류" }).click();
      await condition.getByRole("option", { name: kind }).click();
      await condition.getByRole("textbox", { name: "값" }).click();
      await page.keyboard.type(value);
      await page.keyboard.press("Enter");
    };
    await setCondition(2, 0, "이상 (≥)", "1000000");
    await expect(cell(page, 2, 0)).toHaveAttribute("data-when", ">=1000000");
    await expect(cell(page, 2, 0)).toHaveAttribute("data-when-hit", "on");
    await expect(cell(page, 3, 0)).not.toHaveAttribute("data-when-hit", /./);

    await setCondition(2, 1, "다르면 (≠)", "pass");
    await expect(cell(page, 3, 1)).toHaveAttribute("data-when", "!=pass");
    await expect(cell(page, 3, 1)).toHaveAttribute("data-when-hit", "on");
    await expect(cell(page, 2, 1)).not.toHaveAttribute("data-when-hit", /./);
  });

  test("숫자·16진수·끝이 숫자인 글은 1씩(맨 위 두 칸의 간격으로) 늘려 채우고, 숫자 없는 글은 그대로 채운다", async ({ page }) => {
    await seedTable(page, "늘려채우기", ["번호", "주소", "채널", "이름"], [["1", "0x0E", "CH08", "센서"], ["", "", "", ""], ["", "", "", ""]]);
    await cell(page, 2, 0).click();
    await page.keyboard.down("Shift");
    await cell(page, 4, 3).click();
    await page.keyboard.up("Shift");
    await page.keyboard.press("ControlOrMeta+D");
    const row = async (r: number) => Promise.all([0, 1, 2, 3].map((c) => cell(page, r, c).textContent()));
    await expect.poll(() => row(3)).toEqual(["2", "0x0F", "CH09", "센서"]);
    await expect.poll(() => row(4)).toEqual(["3", "0x10", "CH10", "센서"]);
    // 한 칸에서 Ctrl+D 는 바로 위 칸에서 1 늘린다
    await page.keyboard.press("ControlOrMeta+z");
    await cell(page, 3, 0).click();
    await page.keyboard.press("ControlOrMeta+D");
    await expect(cell(page, 3, 0)).toHaveText("2");
  });

  test("열로 정렬하면 메뉴에 기준 열 머리글을 보이고, 머리글은 두고 숫자는 크기대로, 빈 칸은 맨 아래로 간다", async ({ page }) => {
    await seedTable(page, "정렬", ["핀", "번호"], [["R10", "3"], ["", "1"], ["R2", "10"], ["LED", "2"]]);
    const menu = page.getByRole("menu", { name: "표" });
    await cell(page, 2, 1).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "내림차순 정렬 (번호)", exact: true }).click();
    await expect(editorBody(page).locator("tr:not(:first-child) td:first-child")).toHaveText(["R2", "R10", "LED", ""]);

    await cell(page, 2, 0).click({ button: "right" });
    await menu.getByRole("menuitem", { name: "오름차순 정렬 (핀)", exact: true }).click();
    await expect(editorBody(page).locator("tr:not(:first-child) td:first-child")).toHaveText(["LED", "R2", "R10", ""]);
    await expect(cell(page, 1, 0)).toHaveText("핀");

    // 정렬한 열 머리글에 방향 표시가 붙고, 누르면 반대로 정렬하며, 표를 고치면 표시가 사라진다
    const pinHeader = cell(page, 1, 0);
    await expect(pinHeader).toHaveAttribute("data-sort", "asc");
    await expect(cell(page, 1, 1)).not.toHaveAttribute("data-sort", /./);
    const headerBox = (await pinHeader.boundingBox())!;
    await page.mouse.click(headerBox.x + headerBox.width - 10, headerBox.y + headerBox.height / 2);
    await expect(pinHeader).toHaveAttribute("data-sort", "desc");
    await expect(editorBody(page).locator("tr:not(:first-child) td:first-child")).toHaveText(["R10", "R2", "LED", ""]);
    await cell(page, 2, 1).click();
    await page.keyboard.press("End");
    await page.keyboard.type("0");
    await expect(pinHeader).not.toHaveAttribute("data-sort", /./);
  });
});
