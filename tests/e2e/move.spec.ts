import { caretKeys, editorBody, expect, noteFile, openNote, readText, seed, test } from "./app.js";

const BODY = [
  "<h2>하나</h2><p>첫 본문</p>",
  "<h2>둘</h2><p>둘째 본문</p>",
  "<h2>셋</h2><p>셋째 본문</p>",
  '<figure data-img="img_0123456789ab"><img src="x" width="10" height="10"><figcaption>셋째 그림</figcaption></figure>',
  "<table><tbody><tr><td>칸</td></tr></tbody></table>",
  "<p>셋째 끝</p>",
].join("");

test.describe("옮기기", () => {
  test("소제목부터 그림·표까지 잘라내 앞에 붙이면 그대로 옮겨진다", async ({ page, vault }) => {
    await seed(
      page,
      `const r = await v.createNote('', '순서'); const n = r.result.note;
       const html = await v.readNote('', n.fileName);
       await v.saveNote('', n.fileName, html.replace('</h1>', '</h1>' + ${JSON.stringify(BODY)}));`,
    );
    await openNote(page, "순서");
    await editorBody(page).getByRole("heading", { name: "셋" }).click();
    await page.keyboard.press("Home");
    await page.keyboard.press(caretKeys.selectToDocumentEnd);
    await page.keyboard.press("ControlOrMeta+x");
    await expect(editorBody(page).locator("figure")).toHaveCount(0);

    await editorBody(page).getByRole("heading", { name: "둘" }).click();
    await page.keyboard.press("Home");
    await page.keyboard.press("ControlOrMeta+v");
    await expect(editorBody(page).locator("figure")).toHaveCount(1);

    const order = (html: string): string[] => [...html.matchAll(/<(h2|p|figcaption|td)>([^<]*)</g)].map((match) => match[2] ?? "").filter((text) => text !== "");
    await expect
      .poll(async () => order(await readText(noteFile(vault, "순서.html"))), { timeout: 6000 })
      .toEqual(["하나", "첫 본문", "셋", "셋째 본문", "셋째 그림", "칸", "셋째 끝", "둘", "둘째 본문"]);
  });
});
