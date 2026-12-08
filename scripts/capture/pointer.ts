import type { Locator, Page } from "@playwright/test";

/**
 * 녹화 화면에만 그리는 마우스 포인터. 화면 송출에는 OS 포인터가 찍히지 않아 장면이 어디를 누르는지 보이지 않는다.
 * 페이지 맨 위에 포인터 그림을 띄워 마우스를 따라가게 하고, 누를 때 작은 원을 퍼뜨린다. 앱 화면은 건드리지 않는다(누르기는 통과한다)
 */
export async function showPointer(page: Page): Promise<void> {
  await page.evaluate(() => {
    if (document.getElementById("capture-pointer") !== null) return;
    const style = document.createElement("style");
    style.textContent = `
      #capture-pointer { position: fixed; left: 0; top: 0; width: 22px; height: 22px; z-index: 2147483647; pointer-events: none;
        transform: translate(-100px, -100px); transition: transform 60ms linear; filter: drop-shadow(0 1px 1.5px rgba(0,0,0,.35)); }
      .capture-click { position: fixed; z-index: 2147483646; pointer-events: none; width: 34px; height: 34px; margin: -17px 0 0 -17px;
        border-radius: 50%; background: rgba(37,99,235,.28); animation: capture-click 420ms ease-out forwards; }
      @keyframes capture-click { from { transform: scale(.3); opacity: 1 } to { transform: scale(1.25); opacity: 0 } }`;
    document.head.append(style);
    const pointer = document.createElement("div");
    pointer.id = "capture-pointer";
    pointer.innerHTML = `<svg viewBox="0 0 22 22" width="22" height="22"><path d="M3 2 L3 18 L7.2 14.2 L10 20.5 L12.9 19.2 L10.2 13 L16 13 Z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>`;
    document.documentElement.append(pointer);
    const place = (event: MouseEvent) => {
      pointer.style.transform = `translate(${event.clientX - 3}px, ${event.clientY - 2}px)`;
    };
    window.addEventListener("pointermove", place, true);
    window.addEventListener("mousemove", place, true);
    window.addEventListener(
      "pointerdown",
      (event) => {
        place(event);
        const ripple = document.createElement("div");
        ripple.className = "capture-click";
        ripple.style.left = `${event.clientX}px`;
        ripple.style.top = `${event.clientY}px`;
        document.documentElement.append(ripple);
        setTimeout(() => ripple.remove(), 500);
      },
      true,
    );
  });
}

type ClickOptions = Parameters<Locator["click"]>[0];

/** 한 걸음 사이 시간(ms). 화면 송출이 따라올 만큼 촘촘하게 */
const STEP_MS = 16;
/** 누르기 전에 멈추는 시간(ms). 눈이 포인터를 따라잡을 틈 */
const SETTLE_MS = 140;

/**
 * 장면의 마우스. 누를 곳으로 포인터를 미끄러뜨린 뒤 누른다.
 * Playwright 는 마우스를 한 번에 옮겨 녹화에서 포인터가 사라졌다 나타나므로, 보는 사람이 어디를 눌렀는지 놓친다
 */
export class Pointer {
  private x = 0;
  private y = 0;

  constructor(private readonly page: Page) {}

  async click(target: Locator, options?: ClickOptions): Promise<void> {
    await this.glideTo(target, options);
    await target.click(options);
  }

  async dblclick(target: Locator): Promise<void> {
    await this.glideTo(target);
    await target.dblclick();
  }

  async hover(target: Locator): Promise<void> {
    await this.glideTo(target);
    await target.hover();
  }

  /** 창 안쪽 좌표(CSS px)로 미끄러져 간다. 가속했다 감속하고, 먼 곳일수록 조금 더 오래 걸린다 */
  async moveTo(x: number, y: number): Promise<void> {
    const distance = Math.hypot(x - this.x, y - this.y);
    if (distance > 4) {
      const duration = Math.min(650, 220 + distance * 0.35);
      const from = { x: this.x, y: this.y };
      // 걸음 수가 아니라 지난 시간으로 나아간다. 녹화 부하로 한 걸음이 느려져도 이동 시간은 그대로다
      const start = Date.now();
      for (let progress = 0; progress < 1; ) {
        await this.page.waitForTimeout(STEP_MS);
        progress = Math.min(1, (Date.now() - start) / duration);
        const eased = progress * progress * (3 - 2 * progress);
        await this.page.mouse.move(from.x + (x - from.x) * eased, from.y + (y - from.y) * eased);
      }
    }
    this.x = x;
    this.y = y;
  }

  /** 장면이 page.mouse 로 직접 옮긴 뒤 알려 준다. 다음 미끄러짐이 그 자리에서 시작한다 */
  movedTo(x: number, y: number): void {
    this.x = x;
    this.y = y;
  }

  private async glideTo(target: Locator, options?: ClickOptions): Promise<void> {
    const wait = options?.timeout === undefined ? {} : { timeout: options.timeout };
    await target.scrollIntoViewIfNeeded(wait);
    const box = await target.boundingBox(wait);
    if (box === null) return;
    const position = options?.position ?? { x: box.width / 2, y: box.height / 2 };
    await this.moveTo(box.x + position.x, box.y + position.y);
    await this.page.waitForTimeout(SETTLE_MS);
  }
}
