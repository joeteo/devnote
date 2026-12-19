import type { Locator, Page } from "@playwright/test";
import { editorText } from "../../src/renderer/editor/messages/index.js";
import { favoritesText } from "../../src/renderer/favorites/messages/index.js";
import { historyText } from "../../src/renderer/history/messages/index.js";
import { shellText } from "../../src/renderer/shell/messages/index.js";
import { treeText } from "../../src/renderer/tree/messages/index.js";
import { editorBody, expect, settingsRoot, treeRow } from "../../tests/e2e/app.js";
import { SAMPLE_CONTENT } from "../sample-vault/content/index.js";
import type { Region } from "./camera.js";
import { fakeClaudeEnvironment } from "./fake-claude.js";
import type { Environment, Session } from "./recorder.js";
import { SCENE_TEXT } from "./scene-text/index.js";

/**
 * 사이트 기능 페이지의 캡처. 샘플 노트가 열린 앱에서 화면을 꾸리고 찍을 창과 자리를 돌려준다
 */
/** 찍을 창과 그 안의 자리(창 안쪽 CSS px). 자리가 없으면 창 전체다 */
export interface Shot {
  readonly page: Page;
  readonly clip?: Region;
}

export interface Still {
  readonly shoot: (session: Session) => Promise<Shot>;
  readonly environment?: Environment;
}

/** 노트 한 단락을 찍는 크기. 사이트 본문 폭(768px)에서 글자가 앱과 비슷한 크기로 보인다 */
const SECTION = { width: 840, height: 525 } as const;

/** 그 요소를 감싼 스크롤 칸에서 요소를 맨 위 조금 아래로 올린다 */
async function scrollToTop(target: Locator): Promise<void> {
  await target.evaluate((element) => {
    element.scrollIntoView({ block: "start" });
    let scroller = element.parentElement;
    while (scroller !== null && scroller.scrollHeight <= scroller.clientHeight) scroller = scroller.parentElement;
    scroller?.scrollBy(0, -48);
  });
  await target.page().waitForTimeout(500);
}

/** 그 제목부터 아래로 노트 한 단락 자리 */
async function sectionFrom(page: Page, heading: Locator): Promise<Region> {
  await scrollToTop(heading);
  const body = await editorBody(page).boundingBox();
  const top = await heading.boundingBox();
  if (body === null || top === null) throw new Error("본문이 보이지 않는다");
  return { x: body.x - (SECTION.width - body.width) / 2, y: top.y - 28, ...SECTION };
}

/** 그 블록 바로 앞 제목 3 */
function headingBefore(block: Locator): Locator {
  return block.locator("xpath=preceding-sibling::h3[1]");
}

/** 대화상자를 조금 넓혀 찍는 자리 */
async function around(target: Locator, grow = 16): Promise<Region> {
  const box = await target.boundingBox();
  if (box === null) throw new Error("찍을 곳이 보이지 않는다");
  return { x: box.x - grow, y: box.y - grow, width: box.width + grow * 2, height: box.height + grow * 2 };
}

/** 트리 노트를 우클릭해 메뉴 항목을 누른다 */
async function treeMenu(page: Page, row: Locator, item: string): Promise<void> {
  await row.click({ button: "right" });
  await page.getByRole("menuitem", { name: item }).first().click();
  await page.waitForTimeout(600);
}

/** 설정 창(별도 창)을 그 분류로 연다 */
async function settings({ app, page, language }: Session, section: string): Promise<Shot> {
  await page.getByRole("button", { name: shellText.in(language).settings, exact: true }).click();
  await expect.poll(() => app.windows().some((window) => window.url().includes("screen=settings"))).toBe(true);
  const window = app.windows().find((candidate) => candidate.url().includes("screen=settings"));
  if (window === undefined) throw new Error("설정 창이 열리지 않았다");
  await settingsRoot(window).waitFor();
  await settingsRoot(window).getByRole("button", { name: section, exact: true }).click();
  await window.waitForTimeout(800);
  // 설정 창은 내용 아래가 비어 있어 내용이 끝나는 곳까지만 찍는다
  const bottom = await settingsRoot(window).evaluate((root) =>
    Math.max(...Array.from(root.querySelectorAll("p, span, button, label, select, h2, h3")).map((element) => element.getBoundingClientRect().bottom)),
  );
  const width = await window.evaluate(() => innerWidth);
  return { page: window, clip: { x: 0, y: 0, width, height: Math.ceil(bottom) + 40 } };
}

const body = (page: Page) => editorBody(page);

export const textFormat: Still = {
  async shoot({ page, language }) {
    const heading = body(page).locator(":scope > h2").nth(1);
    const region = await sectionFrom(page, heading);
    await heading.locator("xpath=following-sibling::p[1]").click();
    await page.keyboard.press("End");
    await page.locator(".editor-toolbar").getByRole("button", { name: editorText.in(language).textColor, exact: true }).click();
    await page.waitForTimeout(500);
    const toolbar = await page.locator(".editor-toolbar").first().boundingBox();
    if (toolbar === null) throw new Error("툴바가 보이지 않는다");
    return { page, clip: { ...region, y: toolbar.y } };
  },
};

export const callout: Still = {
  async shoot({ page }) {
    const block = body(page).locator(":scope > .node-callout").nth(1);
    const region = await sectionFrom(page, headingBefore(block));
    await block.locator("button").first().click();
    await page.waitForTimeout(500);
    return { page, clip: region };
  },
};

export const toggle: Still = {
  async shoot({ page }) {
    const block = body(page).locator(":scope > .details").first();
    const region = await sectionFrom(page, headingBefore(block));
    await block.locator("button").first().click();
    await page.waitForTimeout(600);
    return { page, clip: region };
  },
};

export const buttonLink: Still = {
  async shoot({ page }) {
    const line = body(page).locator(":scope > p", { has: page.locator("a[data-button]") }).first();
    const region = await sectionFrom(page, headingBefore(line));
    await line.locator("a[data-button]").last().click({ button: "right" });
    await page.waitForTimeout(500);
    return { page, clip: region };
  },
};

export const symbols: Still = {
  async shoot({ page, language }) {
    const line = body(page).locator(":scope > p", { has: page.locator("a[data-button]") }).first();
    const region = await sectionFrom(page, headingBefore(line));
    await line.locator("xpath=following-sibling::p[1]").click();
    await page.keyboard.press("End");
    await page.locator(".editor-toolbar").getByRole("button", { name: editorText.in(language).symbols, exact: true }).click();
    await expect(page.getByText(editorText.in(language).mySymbols).first()).toBeVisible();
    await page.waitForTimeout(400);
    const toolbar = await page.locator(".editor-toolbar").first().boundingBox();
    if (toolbar === null) throw new Error("툴바가 보이지 않는다");
    return { page, clip: { ...region, y: toolbar.y } };
  },
};

export const pageBreak: Still = {
  async shoot({ page, language }) {
    await treeMenu(page, treeRow(page, SAMPLE_CONTENT[language].mainTitle), treeText.in(language).showPageView);
    return { page, clip: await sectionFrom(page, headingBefore(body(page).locator(":scope > .page-break").first())) };
  },
};

export const codeBlock: Still = {
  async shoot({ page }) {
    const block = body(page).locator(":scope > .node-codeBlock").first();
    const region = await sectionFrom(page, headingBefore(block));
    await block.hover();
    return { page, clip: region };
  },
};

export const math: Still = {
  async shoot({ page }) {
    const block = body(page).locator(":scope > .math-block").first();
    const region = await sectionFrom(page, headingBefore(block));
    await block.click();
    await page.waitForTimeout(600);
    return { page, clip: region };
  },
};

export const search: Still = {
  async shoot({ page, language }) {
    await page.keyboard.press("ControlOrMeta+Shift+F");
    await page.waitForTimeout(400);
    await page.keyboard.insertText(SCENE_TEXT[language].search.query);
    await page.waitForTimeout(1200);
    return { page };
  },
};

export const mcpConnect: Still = {
  environment: fakeClaudeEnvironment,
  async shoot(session) {
    return settings(session, shellText.in(session.language).mcpSection);
  },
};

export const localStorage: Still = {
  async shoot(session) {
    return settings(session, shellText.in(session.language).generalSection);
  },
};

export const trash: Still = {
  async shoot({ page, language }) {
    const tree = treeText.in(language);
    const { linkedTitle } = SAMPLE_CONTENT[language];
    await treeMenu(page, treeRow(page, linkedTitle), tree.trashMenu(1));
    await expect(treeRow(page, linkedTitle)).toHaveCount(0);
    await page.getByRole("button", { name: tree.trash, exact: true }).click();
    const dialog = page.getByRole("dialog", { name: historyText.in(language).trash });
    await dialog.waitFor();
    await page.waitForTimeout(600);
    return { page, clip: await around(dialog) };
  },
};

export const landscape: Still = {
  async shoot({ page, language }) {
    await treeMenu(page, treeRow(page, SAMPLE_CONTENT[language].mainTitle), treeText.in(language).toLandscapePage);
    await scrollToTop(headingBefore(body(page).locator(":scope > .table-block").first()));
    return { page };
  },
};

export const folderNote: Still = {
  async shoot({ page, language }) {
    await treeMenu(page, treeRow(page, SAMPLE_CONTENT[language].folder), treeText.in(language).addFolderNote);
    await page.waitForTimeout(1200);
    return { page };
  },
};

export const splitView: Still = {
  async shoot({ page, language }) {
    await treeMenu(page, treeRow(page, SAMPLE_CONTENT[language].linkedTitle), treeText.in(language).openToRight);
    await page.waitForTimeout(1000);
    return { page };
  },
};

export const favorites: Still = {
  async shoot({ page, language }) {
    const add = favoritesText.in(language).addFavorite;
    const { mainTitle, linkedTitle } = SAMPLE_CONTENT[language];
    await treeMenu(page, treeRow(page, mainTitle).first(), add);
    await treeMenu(page, treeRow(page, linkedTitle).last(), add);
    await page.waitForTimeout(600);
    return { page };
  },
};
