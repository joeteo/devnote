/**
 * 다이어그램 코드를 그리는 엔진(설계서 4.4절). 코드가 정한다: WaveJSON 은 늘 { 로 시작하고 Mermaid 코드는 { 로 시작하지 않는다.
 * 저장 파일의 data-diagram·data-lang 은 이 값을 적는다.
 */

export type DiagramEngine = "mermaid" | "wavedrom";

/** 앞의 빈칸과 // · /* *\/ 주석을 건너뛴 첫 글자가 { 이면 WaveDrom */
export function diagramEngineOf(source: string): DiagramEngine {
  const body = source.replace(/^(?:\s+|\/\/[^\n]*|\/\*[\s\S]*?\*\/)*/, "");
  return body.startsWith("{") ? "wavedrom" : "mermaid";
}
