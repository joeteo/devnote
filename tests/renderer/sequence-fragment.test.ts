import { describe, expect, it } from "vitest";
import { enclosingFragment, FRAGMENT_CHOICES, unwrapFragment, wrapLine } from "../../src/renderer/diagram/sequence-fragment.js";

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

  it("코드로 쓴 여러 줄 조각과 else 가지도 찾고 푼다", () => {
    const code = ["sequenceDiagram", "  alt 응답 있음", "    A->>B: 요청", "  else 시간 초과", "    A->>A: 재시도", "  end", "  B-->>A: 끝"].join("\n");
    expect(enclosingFragment(code, 4)).toEqual({ header: 1, end: 5 });
    expect(enclosingFragment(code, 2)).toEqual({ header: 1, end: 5 });
    expect(unwrapFragment(code, { header: 1, end: 5 })).toBe(["sequenceDiagram", "  A->>B: 요청", "  A->>A: 재시도", "  B-->>A: 끝"].join("\n"));
  });
});
