import { describe, expect, it } from "vitest";
import { enclosingFragment, fragmentHeader, FRAGMENT_CHOICES, renameFragment, unwrapFragment, wrapLine, wrapLines, wrappableRange } from "../../src/renderer/diagram/sequence-fragment.js";

const BASE = ["sequenceDiagram", "  participant A", "  participant B", "  A->>B: 요청", "  B-->>A: 응답"].join("\n");
const LOOP = FRAGMENT_CHOICES[0]!;

describe("시퀀스 조각", () => {
  it("메시지 한 줄을 한국어 제목의 조각으로 감싸고, 풀면 처음 코드로 돌아온다", () => {
    const wrapped = wrapLine(BASE, 3, LOOP);
    expect(wrapped).toBe(["sequenceDiagram", "  participant A", "  participant B", "  loop 반복", "    A->>B: 요청", "  end", "  B-->>A: 응답"].join("\n"));
    const fragment = enclosingFragment(wrapped, 4);
    expect(fragment).toEqual({ header: 3, end: 5 });
    expect(unwrapFragment(wrapped, fragment!)).toBe(BASE);
  });

  it("조각 밖 메시지는 조각이 없다", () => {
    const wrapped = wrapLine(BASE, 3, LOOP);
    expect(enclosingFragment(wrapped, 6)).toBeNull();
    expect(enclosingFragment(BASE, 3)).toBeNull();
  });

  it("연달아 있지 않은 메시지 여럿도 첫 줄부터 마지막 줄까지 한 조각으로 감싼다", () => {
    const code = [...BASE.split("\n"), "  Note over A: 대기", "  A->>B: 다시"].join("\n");
    expect(wrappableRange(code, [6, 3])).toEqual({ first: 3, last: 6 });
    expect(wrapLines(code, 3, 6, FRAGMENT_CHOICES[1]!)).toBe(
      ["sequenceDiagram", "  participant A", "  participant B", "  opt 조건", "    A->>B: 요청", "    B-->>A: 응답", "    Note over A: 대기", "    A->>B: 다시", "  end"].join("\n"),
    );
  });

  it("조각 안이거나 범위 안에 조각이 있으면 여럿을 감싸지 않는다(한 겹)", () => {
    const wrapped = wrapLine(BASE, 3, LOOP);
    expect(wrappableRange(wrapped, [4])).toBeNull();
    expect(wrappableRange(wrapped, [3, 6])).toBeNull();
  });

  it("조각 제목을 읽고 바꾼다", () => {
    const wrapped = wrapLine(BASE, 3, LOOP);
    const fragment = enclosingFragment(wrapped, 4)!;
    expect(fragmentHeader(wrapped, fragment)).toEqual({ keyword: "loop", title: "반복" });
    expect(renameFragment(wrapped, fragment, " 재시도 3회 ").split("\n")[3]).toBe("  loop 재시도 3회");
  });

  it("코드로 쓴 여러 줄 조각과 else 가지도 찾고 푼다", () => {
    const code = ["sequenceDiagram", "  alt 응답 있음", "    A->>B: 요청", "  else 시간 초과", "    A->>A: 재시도", "  end", "  B-->>A: 끝"].join("\n");
    expect(enclosingFragment(code, 4)).toEqual({ header: 1, end: 5 });
    expect(enclosingFragment(code, 2)).toEqual({ header: 1, end: 5 });
    expect(unwrapFragment(code, { header: 1, end: 5 })).toBe(["sequenceDiagram", "  A->>B: 요청", "  A->>A: 재시도", "  B-->>A: 끝"].join("\n"));
  });
});
