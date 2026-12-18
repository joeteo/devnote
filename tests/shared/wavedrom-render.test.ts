import { describe, expect, it } from "vitest";
import { diagramEngineOf } from "@shared/diagram/diagram-engine.js";
import { diagramKindById, diagramKindOf } from "@shared/diagram/diagram-kinds.js";
import { readWaveJson, renderWaveDrom } from "@shared/diagram/wavedrom-render.js";

const OPTIONS = { idPrefix: "wd1-", fontFamily: "Pretendard" };

describe("다이어그램 엔진", () => {
  it("{ 로 시작하면 WaveDrom, 아니면 Mermaid 다. 앞 주석·빈칸은 건너뛴다", () => {
    expect(diagramEngineOf("{signal: []}")).toBe("wavedrom");
    expect(diagramEngineOf("  // 클럭\n/* x */ {reg: []}")).toBe("wavedrom");
    expect(diagramEngineOf("flowchart TD")).toBe("mermaid");
    expect(diagramEngineOf("%%{init: {}}%%\nflowchart TD")).toBe("mermaid");
  });

  it("종류: signal 은 타이밍, reg 는 레지스터, packet 은 패킷", () => {
    expect(diagramKindOf(diagramKindById("timing").sample)?.id).toBe("timing");
    expect(diagramKindOf(diagramKindById("register").sample)?.id).toBe("register");
    expect(diagramKindOf(diagramKindById("packet").sample)?.id).toBe("packet");
    expect(diagramKindOf("{assign: []}")).toBeNull();
  });
});

describe("WaveDrom 그리기", () => {
  it("코드를 실행하지 않고 JSON5 로만 읽는다", () => {
    expect(readWaveJson("(() => ({signal: []}))()").ok).toBe(false);
    expect(readWaveJson("{signal: [{name: 'clk', wave: 'p..'},]}").ok).toBe(true);
  });

  it("읽지 못하면 까닭을 알린다", () => {
    const missing = readWaveJson("{foo: 1}");
    expect(missing.ok).toBe(false);
    const badBits = readWaveJson("{reg: [{name: 'A', bits: 2}, {name: 'B'}]}");
    expect(badBits.ok ? "" : badBits.error).toContain("2");
  });

  it("타이밍: id 에 앞머리를 붙이고 style 을 그림 안으로 가둔다", () => {
    const result = renderWaveDrom(diagramKindById("timing").sample, OPTIONS);
    if (!result.ok) throw new Error(result.error);
    expect(result.svg).toMatch(/^<svg[^>]* id="wd1-root"/);
    expect(result.svg).not.toMatch(/ id="(?!wd1-)/);
    expect(result.svg).not.toMatch(/href="#(?!wd1-)/);
    expect(result.svg).toContain("#wd1-root text{");
    // 클래스 규칙은 클래스 이름에 앞머리를 붙인다(<use> 복제본에도 걸리게)
    expect(result.svg).toContain(".wd1-s1{");
    expect(result.svg).toMatch(/class="wd1-s1"/);
    expect(result.svg).not.toMatch(/class="s\d+"/);
    expect(result.svg).not.toContain("Helvetica");
    expect(result.svg).not.toMatch(/^<svg[^>]*height=/);
  });

  it("레지스터: 편집 화면용 그림에는 필드마다 누를 칸이 있다", () => {
    const source = "{reg: [{name: 'EN', bits: 1}, {bits: 3}, {name: 'MODE', bits: 4}]}";
    const result = renderWaveDrom(source, { ...OPTIONS, fieldHits: true });
    if (!result.ok) throw new Error(result.error);
    const hits = [...result.svg.matchAll(/data-field-index="(\d)" x="([\d.]+)"[^>]*width="([\d.]+)"/g)].map((match) => [match[1], Number(match[2]), Number(match[3])]);
    expect(hits.map((hit) => hit[0])).toEqual(["0", "1", "2"]);
    // 비트 0(EN)이 오른쪽 끝, MODE 가 왼쪽. 폭은 비트 수에 비례한다
    const [en, reserved, mode] = hits as [[string, number, number], [string, number, number], [string, number, number]];
    expect(en[1]).toBeGreaterThan(reserved[1]);
    expect(reserved[1]).toBeGreaterThan(mode[1]);
    expect(mode[2]).toBeCloseTo(en[2] * 4, 0);
    const plain = renderWaveDrom(source, OPTIONS);
    expect(plain.ok && !plain.svg.includes("data-field-index")).toBe(true);
  });
});
