import type { Page } from "@playwright/test";

/**
 * 녹화 화면에만 그리는 터미널 창. AI 장면에서 Claude Code 에 말을 거는 모습을 앱 창 위에 띄운다.
 * 진짜 Claude Code 를 녹화할 수 없어 흉내 내지만, 도구 호출 줄과 결과는 장면이 실제로 부른 MCP 의 것을 그대로 쓴다.
 * 공식 화면처럼 보이지 않게 로고·상태줄 없이 이름 글자만 둔다
 */

/** 창 안쪽 좌표(CSS px) */
export interface TerminalPlacement {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export class Terminal {
  private constructor(private readonly page: Page) {}

  /** 창을 띄운다. 첫 줄은 이름과 작업 폴더 */
  static async open(page: Page, placement: TerminalPlacement, header: { readonly title: string; readonly folder: string }): Promise<Terminal> {
    await page.evaluate(
      ({ placement, header }) => {
        const style = document.createElement("style");
        style.id = "capture-terminal-style";
        style.textContent = `
          #capture-terminal { position: fixed; z-index: 2147483000; pointer-events: none; display: flex; flex-direction: column;
            background: #0c0c0c; color: #cccccc; border: 1px solid #3a3a3a; border-radius: 8px; overflow: hidden;
            box-shadow: 0 24px 60px -12px rgba(0,0,0,.55), 0 0 0 1px rgba(0,0,0,.2);
            font: 13px/1.55 D2Coding, Consolas, monospace; opacity: 0; transform: translateY(12px) scale(.985);
            transition: opacity 260ms ease, transform 260ms ease; }
          #capture-terminal.shown { opacity: 1; transform: none; }
          #capture-terminal .bar { display: flex; align-items: center; height: 34px; background: #202020; flex: none; padding-left: 10px; }
          #capture-terminal .tab { display: flex; align-items: center; gap: 8px; height: 28px; margin-top: 6px; padding: 0 14px; border-radius: 6px 6px 0 0;
            background: #0c0c0c; color: #e6e6e6; font: 12px "Segoe UI", Pretendard, sans-serif; }
          #capture-terminal .tab::before { content: ">_"; font: 600 10px D2Coding, monospace; color: #9a9a9a; }
          #capture-terminal .buttons { margin-left: auto; display: flex; height: 100%; }
          #capture-terminal .buttons span { width: 44px; display: grid; place-items: center; color: #bdbdbd; font: 12px "Segoe UI", sans-serif; }
          #capture-terminal .screen { flex: 1; padding: 12px 16px; overflow: hidden; display: flex; flex-direction: column; justify-content: flex-start; }
          #capture-terminal .line { white-space: pre-wrap; word-break: break-all; }
          #capture-terminal .dim { color: #8a8a8a; }
          #capture-terminal .accent { color: #d97757; }
          #capture-terminal .user { background: #2a2a2a; color: #e8e8e8; padding: 2px 6px; margin: 6px 0 10px; border-radius: 2px; }
          #capture-terminal .dot { color: #4ec98a; }
          #capture-terminal .dot.text { color: #e8e8e8; }
          #capture-terminal .tool { color: #e8e8e8; font-weight: 600; }
          #capture-terminal .args { color: #8a8a8a; font-weight: 400; }
          #capture-terminal .result { color: #9a9a9a; padding-left: 2ch; }
          #capture-terminal .prompt { border-top: 1px solid #4a4a4a; border-bottom: 1px solid #4a4a4a; padding: 4px 0; margin-top: 8px; }
          #capture-terminal .caret { display: inline-block; width: .6em; height: 1.15em; vertical-align: -0.2em; background: #d0d0d0; animation: capture-caret 1s steps(1) infinite; }
          @keyframes capture-caret { 50% { opacity: 0 } }
          #capture-terminal .spinner { color: #d97757; }`;
        document.head.append(style);
        const root = document.createElement("div");
        root.id = "capture-terminal";
        Object.assign(root.style, { left: `${placement.left}px`, top: `${placement.top}px`, width: `${placement.width}px`, height: `${placement.height}px` });
        root.innerHTML = `<div class="bar"><div class="tab"></div><div class="buttons"><span>&#x2014;</span><span>&#x2610;</span><span>&#x2715;</span></div></div>
          <div class="screen"><div class="log"></div><div class="prompt line"><span class="dim">&gt; </span><span class="input"></span><span class="caret"></span></div></div>`;
        root.querySelector(".tab")!.textContent = header.title;
        const intro = document.createElement("div");
        intro.className = "line";
        intro.innerHTML = `<span class="accent">*</span> <b></b>\n  <span class="dim"></span>\n`;
        intro.querySelector("b")!.textContent = header.title;
        intro.querySelector(".dim")!.textContent = header.folder;
        root.querySelector(".log")!.append(intro);
        document.documentElement.append(root);
        requestAnimationFrame(() => root.classList.add("shown"));
      },
      { placement, header },
    );
    await page.waitForTimeout(400);
    return new Terminal(page);
  }

  /** 입력줄에 한 번에 붙여 넣는다 */
  async paste(text: string): Promise<void> {
    await this.page.evaluate((value) => {
      document.querySelector("#capture-terminal .input")!.append(value);
    }, text);
  }

  /** 입력줄에 한 글자씩 친다 */
  async type(text: string, delay: number): Promise<void> {
    for (const character of Array.from(text)) {
      await this.paste(character);
      await this.page.waitForTimeout(delay);
    }
  }

  /** 입력한 말을 대화로 올리고 입력줄을 비운다 */
  async submit(): Promise<void> {
    await this.page.evaluate(() => {
      const input = document.querySelector("#capture-terminal .input")!;
      const line = document.createElement("div");
      line.className = "line user";
      line.textContent = `> ${input.textContent ?? ""}`;
      document.querySelector("#capture-terminal .log")!.append(line);
      input.textContent = "";
    });
  }

  /** 생각 중 표시를 띄운다. 다음 줄이 나오면 사라진다 */
  async thinking(label: string): Promise<void> {
    await this.page.evaluate((text) => {
      const line = document.createElement("div");
      line.className = "line pending";
      line.innerHTML = `<span class="spinner">✻</span> <span class="dim"></span>`;
      line.querySelector(".dim")!.textContent = text;
      document.querySelector("#capture-terminal .log")!.append(line);
      const frames = ["✻", "✽", "✶", "✳", "✢", "·"];
      let index = 0;
      const timer = setInterval(() => {
        if (!line.isConnected) return clearInterval(timer);
        index = (index + 1) % frames.length;
        line.querySelector(".spinner")!.textContent = frames[index] ?? "✻";
      }, 120);
    }, label);
  }

  /** 도구 호출 한 줄과 그 결과 첫 줄 */
  async tool(name: string, args: string, result: string): Promise<void> {
    await this.page.evaluate(
      ({ name, args, result }) => {
        document.querySelectorAll("#capture-terminal .pending").forEach((line) => line.remove());
        const call = document.createElement("div");
        call.className = "line";
        call.innerHTML = `<span class="dot">●</span> <span class="tool"></span><span class="args"></span>\n<span class="result"></span>`;
        call.querySelector(".tool")!.textContent = `devnote - ${name} (MCP)`;
        call.querySelector(".args")!.textContent = args === "" ? "" : `(${args})`;
        call.querySelector(".result")!.textContent = `⎿  ${result}`;
        document.querySelector("#capture-terminal .log")!.append(call);
      },
      { name, args, result },
    );
  }

  /** AI 의 말 한 덩이 */
  async say(text: string): Promise<void> {
    await this.page.evaluate((value) => {
      document.querySelectorAll("#capture-terminal .pending").forEach((line) => line.remove());
      const line = document.createElement("div");
      line.className = "line";
      line.style.margin = "4px 0";
      line.innerHTML = `<span class="dot text">●</span> <span></span>`;
      line.querySelector("span:last-child")!.textContent = value;
      document.querySelector("#capture-terminal .log")!.append(line);
    }, text);
  }

  /** 창을 닫는다(사라지는 움직임 뒤 지운다) */
  async close(): Promise<void> {
    await this.page.evaluate(() => document.getElementById("capture-terminal")?.classList.remove("shown"));
    await this.page.waitForTimeout(320);
    await this.page.evaluate(() => {
      document.getElementById("capture-terminal")?.remove();
      document.getElementById("capture-terminal-style")?.remove();
    });
  }
}
