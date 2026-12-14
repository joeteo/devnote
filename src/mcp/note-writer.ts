import { createEmptyDocument, normalizeDocument, type Violation } from "@shared/schema/index.js";
import { createDiagramId, fileLinkHref } from "@shared/vault-model/index.js";
import type { TreeNote } from "@main/vault/index.js";
import { checkDiagram } from "./diagram-check.js";
import { ToolError } from "./protocol.js";
import { diagramsOf, joinNote, splitNote } from "./note-parts.js";
import type { OpenedVault } from "./vault-access.js";

/**
 * AI 가 쓴 것을 저장하는 단일 관문(설계서 11.3절). 앱과 같은 저장 관문(normalizeDocument)을 지나고,
 * 새로 쓰거나 바꾼 다이어그램이 그려지는지도 본다. 하나라도 틀리면 아무것도 쓰지 않고 고칠 곳을 돌려준다.
 */

const MAX_REPORTED = 20;

function violationReport(violations: readonly Violation[]): string {
  const lines = violations.slice(0, MAX_REPORTED).map((violation) => `- ${violation.path === "" ? "(document)" : violation.path}: ${violation.detail}`);
  const more = violations.length > MAX_REPORTED ? [`- … and ${violations.length - MAX_REPORTED} more`] : [];
  return ["The note wasn't saved. Some parts don't match the DevNote format:", ...lines, ...more, "Fix them to match the format in get_style_guide and send again."].join("\n");
}

/** 이전에 없던 코드의 다이어그램만 본다(원래 깨져 있던 것 때문에 다른 수정을 막지 않는다) */
async function assertDiagramsDraw(before: string, after: string): Promise<void> {
  const known = new Set(diagramsOf(before).map((diagram) => diagram.code));
  const problems: string[] = [];
  for (const diagram of diagramsOf(after)) {
    if (known.has(diagram.code)) continue;
    const checked = await checkDiagram(diagram.code);
    if (checked.ok === false) problems.push(`- Diagram #${diagram.order}${diagram.id === null ? "" : ` (${diagram.id})`}: ${checked.error}`);
  }
  if (problems.length > 0) {
    throw new ToolError(["The note wasn't saved. Mermaid can't render some diagrams:", ...problems].join("\n"));
  }
}

/** 파일 전체를 저장하고 저장된 내용을 돌려준다 */
export async function saveNoteFile(vault: OpenedVault, note: TreeNote, before: string, after: string): Promise<string> {
  await assertDiagramsDraw(before, after);
  const outcome = await vault.session.saveNote(note.categoryPath, note.fileName, after, "ai");
  if (!outcome.ok) throw new ToolError(violationReport(outcome.violations));
  return outcome.html;
}

/** 빈 노트에 본문을 넣은 파일 */
function checkedFile(body: string): { readonly empty: string; readonly candidate: string } | null {
  const empty = createEmptyDocument("n_000000000000", "Check", new Date().toISOString());
  if (!empty.ok) return null;
  return { empty: empty.html, candidate: joinNote(splitNote(empty.html), body.trim()) };
}

/** 저장하지 않고 본문의 형식만 검사한다 */
export function assertValidFormat(body: string): void {
  const file = checkedFile(body);
  if (file === null) return;
  const checked = normalizeDocument(file.candidate, {
    imageSource: (imageId) => `../assets/${imageId}/composite.png`,
    fileHref: (dataFile) => fileLinkHref(dataFile, ""),
    diagramIds: { create: createDiagramId },
  });
  if (!checked.ok) throw new ToolError(violationReport(checked.violations));
}

/** 저장하지 않고 본문의 형식과 다이어그램을 검사한다(새 노트를 만들기 전에) */
export async function assertValidBody(body: string): Promise<void> {
  const file = checkedFile(body);
  if (file === null) return;
  await assertDiagramsDraw(file.empty, file.candidate);
  assertValidFormat(body);
}

/** 저장하며 새로 생긴 다이어그램의 ID. 고친 뒤 노트를 다시 읽지 않아도 되게 결과에 붙인다. 없으면 빈 글 */
export function addedDiagramsLine(before: string, saved: string): string {
  if (saved === "") return "";
  const known = new Set((before === "" ? [] : diagramsOf(before)).flatMap((diagram) => (diagram.id === null ? [] : [diagram.id])));
  const added = diagramsOf(saved).filter((diagram) => diagram.id !== null && !known.has(diagram.id));
  if (added.length === 0) return "";
  return `\n${added.length === 1 ? "New diagram" : "New diagrams"}: ${added.map((diagram) => (diagram.caption === "" ? diagram.id : `${diagram.caption} (${diagram.id})`)).join(", ")}`;
}

/** 본문만 바꾼다. 제목·ID·만든 시각은 그대로 둔다 */
export async function saveNoteBody(vault: OpenedVault, note: TreeNote, body: string): Promise<string> {
  const before = await vault.session.readNote(note.categoryPath, note.fileName);
  return saveNoteFile(vault, note, before, joinNote(splitNote(before), body.trim()));
}
