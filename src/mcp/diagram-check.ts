import { diagramEngineOf } from "@shared/diagram/diagram-engine.js";
import { renderWaveDrom } from "@shared/diagram/wavedrom-render.js";
import { errorText } from "./protocol.js";

/**
 * 다이어그램 코드가 그려지는지 본다(설계서 11.3절). WaveDrom 은 앱과 같이 그려 보고, Mermaid 는 해석만 본다. 종류는 막지 않는다.
 * Mermaid 의 parse 는 글자를 다듬는 데 DOMPurify 를 쓰는데, 창이 없는 Node 에서는 DOMPurify 가 빈 껍데기다.
 * 해석만 볼 것이라 이 프로세스에서는 다듬기를 건너뛴다(그리는 것은 앱 화면이 한다).
 */

type Parse = (code: string) => Promise<unknown>;

let parser: Promise<Parse> | null = null;

async function loadParser(): Promise<Parse> {
  const purify = (await import("dompurify")).default as unknown as Record<string, unknown>;
  for (const name of ["addHook", "removeHook", "removeHooks", "removeAllHooks"]) {
    if (typeof purify[name] !== "function") purify[name] = () => undefined;
  }
  if (purify["isSupported"] !== true) purify["sanitize"] = (value: unknown) => value;
  const mermaid = (await import("mermaid")).default;
  return (code) => mermaid.parse(code);
}

export type DiagramCheck = { readonly ok: true } | { readonly ok: false; readonly error: string } | { readonly ok: "unchecked"; readonly reason: string };

export async function checkDiagram(code: string): Promise<DiagramCheck> {
  if (diagramEngineOf(code) === "wavedrom") {
    const drawn = renderWaveDrom(code, { idPrefix: "check-", fontFamily: "sans-serif" });
    return drawn.ok ? { ok: true } : { ok: false, error: `WaveDrom: ${drawn.error}` };
  }
  let parse: Parse;
  try {
    parser ??= loadParser();
    parse = await parser;
  } catch (cause) {
    parser = null;
    return { ok: "unchecked", reason: errorText(cause) };
  }
  try {
    await parse(code);
    return { ok: true };
  } catch (cause) {
    // Mermaid 오류는 "Parse error on line 3: …" 뒤에 기대한 낱말 목록이 길게 붙는다. 앞 몇 줄만
    return { ok: false, error: errorText(cause).split("\n").slice(0, 4).map((line) => (line.length > 160 ? `${line.slice(0, 160)}…` : line)).join("\n") };
  }
}
