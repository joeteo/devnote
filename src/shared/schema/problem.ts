import { schemaText } from "./messages/index.js";
import { validateDocument } from "./validate.js";

/** 저장 형식 검사 결과를 한 줄로. 맞으면 null, 아니면 첫 이유와 나머지 수("허용되지 않은 태그: font 외 2곳") */
export function documentProblem(html: string): string | null {
  const result = validateDocument(html);
  if (result.ok) return null;
  const [first] = result.violations;
  const rest = result.violations.length - 1;
  const text = schemaText();
  return text.problemSummary(first?.detail ?? text.unknownProblem, rest);
}
