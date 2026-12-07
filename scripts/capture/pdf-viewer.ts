import { execFileSync } from "node:child_process";
import { mkdtemp, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import type { Page } from "@playwright/test";
import { PDFDocument } from "pdf-lib";

/**
 * 녹화 화면에만 그리는 PDF 보기 창. 내보내기 장면이 만든 PDF 를 열어 넘겨 보는 모습을 앱 창 위에 띄운다.
 * 쪽 그림은 Ghostscript 로 그린다(gswin64c 또는 gs 가 PATH 에 있어야 한다). 특정 뷰어처럼 보이지 않게 이름 글자와 쪽 번호만 둔다
 */

/** 보여 줄 쪽 수. 앞쪽 몇 장이면 목차와 본문이 다 보인다 */
const MAX_PAGES = 4;
/** 쪽 너비(CSS px). 창 높이 안에 한 쪽이 거의 다 들어온다 */
const PAGE_WIDTH = 520;
/** Ghostscript 해상도. 2배 배율 녹화에서 쪽 너비의 두 배 화소가 되게 한다(A4 너비 8.27인치) */
const RESOLUTION = Math.round((PAGE_WIDTH * 2) / 8.27);
const GHOSTSCRIPT = process.platform === "win32" ? "gswin64c" : "gs";

export class PdfViewer {
  private constructor(
    private readonly page: Page,
    private readonly pageCount: number,
  ) {}

  /** 창을 띄우고 첫 쪽을 보여 준다 */
  static async open(page: Page, pdf: string): Promise<PdfViewer> {
    const pageCount = (await PDFDocument.load(await readFile(pdf))).getPageCount();
    const images = await renderPages(pdf, Math.min(MAX_PAGES, pageCount));
    await page.evaluate(
      ({ name, images, pageCount, pageWidth }) => {
        const style = document.createElement("style");
        style.textContent = `
          #capture-pdf { position: fixed; inset: 28px 56px; z-index: 2147483000; pointer-events: none; display: flex; flex-direction: column;
            background: #4a4d50; border-radius: 8px; overflow: hidden; box-shadow: 0 24px 60px -12px rgba(0,0,0,.55), 0 0 0 1px rgba(0,0,0,.25);
            font: 13px "Segoe UI", Pretendard, sans-serif; opacity: 0; transform: translateY(12px) scale(.985); transition: opacity 260ms ease, transform 260ms ease; }
          #capture-pdf.shown { opacity: 1; transform: none; }
          #capture-pdf .bar { flex: none; height: 44px; display: flex; align-items: center; padding: 0 18px; background: #2b2d30; color: #e8e8e8; }
          #capture-pdf .name { flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
          #capture-pdf .count { color: #bdbdbd; font-variant-numeric: tabular-nums; }
          #capture-pdf .view { flex: 1; overflow: hidden; }
          #capture-pdf .stack { display: flex; flex-direction: column; align-items: center; gap: 18px; padding: 22px 0; transition: transform 1100ms cubic-bezier(.45,0,.25,1); }
          #capture-pdf img { display: block; background: #fff; box-shadow: 0 2px 10px rgba(0,0,0,.35); }`;
        style.id = "capture-pdf-style";
        document.head.append(style);
        const root = document.createElement("div");
        root.id = "capture-pdf";
        root.innerHTML = `<div class="bar"><span class="name"></span><span class="count"></span></div><div class="view"><div class="stack"></div></div>`;
        root.querySelector(".name")!.textContent = name;
        root.querySelector(".count")!.textContent = `1 / ${pageCount}`;
        const stack = root.querySelector(".stack")!;
        for (const source of images) {
          const image = document.createElement("img");
          image.src = source;
          image.style.width = `${pageWidth}px`;
          stack.append(image);
        }
        document.documentElement.append(root);
        requestAnimationFrame(() => root.classList.add("shown"));
      },
      { name: basename(pdf), images, pageCount, pageWidth: PAGE_WIDTH },
    );
    await page.locator("#capture-pdf img").last().evaluate((image: HTMLImageElement) => image.decode());
    await page.waitForTimeout(400);
    return new PdfViewer(page, pageCount);
  }

  /** index 쪽(0부터)이 위에 오게 넘긴다. 넘기는 동안 기다린다 */
  async showPage(index: number): Promise<void> {
    await this.page.evaluate(
      ({ index, pageCount }) => {
        const root = document.getElementById("capture-pdf")!;
        const image = root.querySelectorAll("img")[index]!;
        const stack = root.querySelector<HTMLElement>(".stack")!;
        stack.style.transform = `translateY(${-(image.offsetTop - 22)}px)`;
        root.querySelector(".count")!.textContent = `${index + 1} / ${pageCount}`;
      },
      { index, pageCount: this.pageCount },
    );
    await this.page.waitForTimeout(1100);
  }

  /** 보여 줄 수 있는 쪽 수 */
  get shownPages(): number {
    return Math.min(MAX_PAGES, this.pageCount);
  }

  async close(): Promise<void> {
    await this.page.evaluate(() => {
      const root = document.getElementById("capture-pdf");
      root?.classList.remove("shown");
      setTimeout(() => {
        root?.remove();
        document.getElementById("capture-pdf-style")?.remove();
      }, 300);
    });
    await this.page.waitForTimeout(350);
  }
}

/** 앞 count 쪽을 PNG data URL 로 그린다 */
async function renderPages(pdf: string, count: number): Promise<string[]> {
  const folder = await mkdtemp(join(tmpdir(), "devnote-pdf-"));
  try {
    execFileSync(GHOSTSCRIPT, [
      "-q", "-dSAFER", "-dBATCH", "-dNOPAUSE", "-sDEVICE=png16m", `-r${RESOLUTION}`,
      "-dTextAlphaBits=4", "-dGraphicsAlphaBits=4", "-dFirstPage=1", `-dLastPage=${count}`,
      `-sOutputFile=${join(folder, "page-%02d.png")}`, pdf,
    ]);
    const files = (await readdir(folder)).filter((file) => file.endsWith(".png")).sort();
    return Promise.all(files.map(async (file) => `data:image/png;base64,${(await readFile(join(folder, file))).toString("base64")}`));
  } finally {
    await rm(folder, { recursive: true, force: true });
  }
}
