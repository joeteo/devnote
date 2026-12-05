import { COMPOSITE_FILE, CURRENT_SCHEMA_VERSION, ORIGINAL_FILE, assetFile, type TreeCategory } from "@main/vault/index.js";
import { IMAGE_ID_PATTERN, DIAGRAM_ID_PATTERN, NOTE_ID_PATTERN, validateDocument } from "@shared/schema/index.js";
import type { ImageId } from "@shared/vault-model/index.js";
import { existsSync } from "node:fs";
import { ToolError, type ToolSpec } from "../protocol.js";
import { optionalNumber, optionalString, requiredString } from "../tool-args.js";
import { FOLDER_SCHEMA, NOTE_ID_SCHEMA, type ToolContext } from "../tool-context.js";
import { describeNote, folderTitleOf, loadTree, normalizeFolderPath, requireFolder, requireNote, type VaultTree } from "../vault-notes.js";
import { diagramsOf, imagesOf, splitNote } from "../note-parts.js";
import type { OpenedVault } from "../vault-access.js";
import { STYLE_GUIDE } from "../style-guide.js";

/** 읽기 도구: 작성 규칙, 트리, 검색, ID 찾기, 노트 읽기 */

function treeLines(tree: VaultTree, folder: TreeCategory, indent: string, into: string[]): void {
  for (const child of folder.children) {
    if (child.kind === "note") {
      const intro = folder.introNoteId === child.id ? " · 폴더 노트" : "";
      into.push(`${indent}- ${child.title} (${child.id}${intro})`);
      continue;
    }
    into.push(`${indent}[폴더] ${child.title} — 경로: ${child.path} (노트 ${child.noteCount})`);
    treeLines(tree, child, `${indent}  `, into);
  }
}

/** 이 문자열을 담은 노트들. ID 찾기에 쓴다 */
async function notesContaining(vault: OpenedVault, tree: VaultTree, needle: string): Promise<{ readonly id: string; readonly html: string }[]> {
  const found: { id: string; html: string }[] = [];
  const notes = [...tree.notes.values()];
  for (let start = 0; start < notes.length; start += 50) {
    const batch = notes.slice(start, start + 50);
    const files = await Promise.all(batch.map((note) => vault.session.readNote(note.categoryPath, note.fileName).catch(() => "")));
    files.forEach((html, index) => {
      const note = batch[index];
      if (note !== undefined && html.includes(needle)) found.push({ id: note.id, html });
    });
  }
  return found;
}

/** 합성 결과(composite.png), 없으면 원본 */
export function imageFileOf(vault: OpenedVault, imageId: string): string | null {
  for (const name of [COMPOSITE_FILE, ORIGINAL_FILE] as const) {
    const path = assetFile(vault.session.layout, imageId as ImageId, name);
    if (existsSync(path)) return path;
  }
  return null;
}

async function findId(context: ToolContext, rawId: string): Promise<string> {
  const id = /\b(n|dg|img)_[0-9a-f]{12}\b/.exec(rawId)?.[0] ?? rawId.trim();
  const vault = await context.vault.open();
  const tree = await loadTree(vault.session);
  if (NOTE_ID_PATTERN.test(id)) {
    const note = requireNote(tree, id);
    return `노트 ${describeNote(tree, note)}\n폴더 경로: ${note.categoryPath}\n수정: ${note.updated ?? "모름"}`;
  }
  if (DIAGRAM_ID_PATTERN.test(id)) {
    const places = await notesContaining(vault, tree, `data-id="${id}"`);
    const lines: string[] = [];
    for (const place of places) {
      const note = requireNote(tree, place.id);
      for (const diagram of diagramsOf(place.html).filter((item) => item.id === id)) {
        lines.push(
          `다이어그램 ${id} — 노트 ${describeNote(tree, note)} 의 ${diagram.order}번째 다이어그램${diagram.caption === "" ? "" : `, 캡션 "${diagram.caption}"`}`,
          "```mermaid",
          diagram.code,
          "```",
        );
      }
    }
    if (lines.length === 0) throw new ToolError(`다이어그램 ${id} 를 찾지 못했습니다. 노트에서 지워졌거나 아직 저장되지 않았을 수 있습니다.`);
    if (places.length > 1) lines.push("같은 ID 가 여러 노트에 있습니다(복사한 노트). 고칠 때 edit_diagram 에 note_id 를 함께 주세요.");
    return lines.join("\n");
  }
  if (IMAGE_ID_PATTERN.test(id)) {
    const places = await notesContaining(vault, tree, `data-img="${id}"`);
    const path = imageFileOf(vault, id);
    const lines = [`이미지 ${id}`, `파일: ${path ?? "(찾지 못함)"}`];
    for (const place of places) {
      const note = requireNote(tree, place.id);
      for (const image of imagesOf(place.html).filter((item) => item.id === id)) {
        lines.push(`- 노트 ${describeNote(tree, note)}${image.caption === "" ? "" : `, 캡션 "${image.caption}"`}`);
      }
    }
    if (places.length === 0) lines.push("이 이미지를 쓰는 노트가 없습니다.");
    return lines.join("\n");
  }
  throw new ToolError(`알 수 없는 ID 입니다: ${id}. DevNote ID 는 n_(노트)·dg_(다이어그램)·img_(이미지) 로 시작합니다.`);
}

/** 한 노트에서 보일 형식 위반 수 */
const VIOLATIONS_PER_NOTE = 10;

/** 앱이 읽지 못하는(저장 형식에 맞지 않는) 노트와 고칠 곳(설계서 13절) */
async function checkNotes(context: ToolContext): Promise<string> {
  const vault = await context.vault.open();
  await vault.search.refresh();
  const broken = await vault.search.unreadable();
  const lines = [`DevNote 저장 형식 버전: ${CURRENT_SCHEMA_VERSION}`];
  if (broken.length === 0) {
    lines.push("읽지 못하는 노트가 없습니다.");
    return lines.join("\n");
  }
  lines.push(
    `읽지 못하는 노트 ${broken.length}개. 앱은 이 노트들을 읽기 전용으로 연다.`,
    "고치는 법: get_style_guide 로 지금 형식을 읽고, read_note 로 노트를 읽어 write_note 로 형식에 맞는 본문을 통째로 다시 쓴다. 형식에 없는 요소는 버리지 말고 가장 가까운 허용 요소(문단·코드 블록·표 등)로 옮겨 내용을 지킨다.",
  );
  for (const note of broken) {
    lines.push(`- ${note.title === "" ? note.fileName : note.title}${note.id === null ? " (ID 없음)" : ` (${note.id})`} — 폴더 경로: ${note.categoryPath}`);
    const html = await vault.session.readNote(note.categoryPath, note.fileName).catch(() => null);
    const result = html === null ? null : validateDocument(html);
    if (result === null || result.ok) {
      lines.push(`  · ${note.reason}`);
      continue;
    }
    for (const violation of result.violations.slice(0, VIOLATIONS_PER_NOTE)) lines.push(`  · ${violation.path}: ${violation.detail}`);
    if (result.violations.length > VIOLATIONS_PER_NOTE) lines.push(`  · 외 ${result.violations.length - VIOLATIONS_PER_NOTE}곳`);
  }
  return lines.join("\n");
}

export function readTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "get_style_guide",
      title: "작성 규칙 읽기",
      description: "DevNote 노트의 HTML 형식과 작성 규칙을 돌려준다. 노트를 만들거나 크게 고치기 전에 한 번 읽는다.",
      inputSchema: { type: "object", properties: {} },
      readOnly: true,
      run: async () => STYLE_GUIDE,
    },
    {
      name: "check_notes",
      title: "읽지 못하는 노트 찾기",
      description:
        "DevNote 앱이 읽지 못하는(저장 형식에 맞지 않는) 노트와 고칠 곳을 돌려준다. 앱을 업데이트한 뒤나 파일을 다른 프로그램으로 고친 뒤 노트가 읽기 전용으로 열릴 때 쓴다. 고치는 법도 함께 알려 준다.",
      inputSchema: { type: "object", properties: {} },
      readOnly: true,
      run: async () => checkNotes(context),
    },
    {
      name: "get_tree",
      title: "노트 트리 보기",
      description: "폴더와 노트의 트리(앱 왼쪽 트리와 같은 순서). 노트 ID 와 폴더 경로를 여기서 얻는다.",
      inputSchema: { type: "object", properties: { folder: { ...FOLDER_SCHEMA, description: "이 폴더 아래만 본다. 없으면 전체" } } },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const folder = requireFolder(tree, optionalString(args, "folder") ?? "");
        const lines = [`Vault: ${vault.root}`, `[폴더] ${folder.path === "" ? "(맨 위)" : folderTitleOf(tree, folder.path)} — 경로: ${folder.path} (노트 ${folder.noteCount})`];
        treeLines(tree, folder, "  ", lines);
        return lines.join("\n");
      },
    },
    {
      name: "search_notes",
      title: "노트 검색",
      description:
        '앱의 "모든 노트에서 찾기" 와 같은 검색. 띄어 쓴 낱말은 모두 들어간 노트(AND), "…" 는 이어진 문구, 맨 앞 제목:·코드:·캡션: 은 그 칸만 찾는다.',
      inputSchema: {
        type: "object",
        properties: {
          query: { type: "string", description: "검색어" },
          folder: { ...FOLDER_SCHEMA, description: "이 폴더 아래만 찾는다. 없으면 전체" },
          limit: { type: "number", description: "최대 노트 수(기본 20)" },
        },
        required: ["query"],
      },
      readOnly: true,
      run: async (args) => {
        const query = requiredString(args, "query");
        const vault = await context.vault.open();
        const folder = optionalString(args, "folder");
        await vault.search.refresh();
        const hits = await vault.search.search(query, { ...(folder === undefined ? {} : { scope: normalizeFolderPath(folder) }), limit: Math.max(1, Math.min(100, optionalNumber(args, "limit", 20))) });
        if (hits.length === 0) return `"${query}" 에 맞는 노트가 없습니다.`;
        const lines: string[] = [];
        hits.forEach((hit, index) => {
          lines.push(`${index + 1}. ${hit.title} (${hit.id ?? "ID 없음"}) · ${hit.categoryTitles === "" ? "(맨 위)" : hit.categoryTitles}`);
          for (const line of hit.lines) lines.push(`   ${line.field === "body" ? "" : `[${line.field}] `}${line.snippet.cutBefore ? "…" : ""}${line.snippet.text}${line.snippet.cutAfter ? "…" : ""}`);
          if (hit.lines.length === 0 && hit.lead !== null) lines.push(`   ${hit.lead.text}`);
        });
        return lines.join("\n");
      },
    },
    {
      name: "find",
      title: "ID 로 찾기",
      description:
        "사용자가 앱에서 복사해 준 ID 가 무엇이고 어디 있는지 알려 준다. n_…(노트), dg_…(다이어그램: 들어 있는 노트와 Mermaid 코드), img_…(이미지: 쓰는 노트와 파일 경로).",
      inputSchema: { type: "object", properties: { id: { type: "string", description: "n_·dg_·img_ 로 시작하는 ID" } }, required: ["id"] },
      readOnly: true,
      run: async (args) => findId(context, requiredString(args, "id")),
    },
    {
      name: "read_note",
      title: "노트 읽기",
      description:
        "노트의 제목·폴더와 본문 HTML 을 돌려준다. 본문은 edit_note 의 old_text 로 그대로 쓸 수 있다. 다이어그램은 figure[data-diagram] 안 Mermaid 코드로 보인다.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA }, required: ["id"] },
      readOnly: true,
      run: async (args) => {
        const vault = await context.vault.open();
        const tree = await loadTree(vault.session);
        const note = requireNote(tree, requiredString(args, "id"));
        const html = await vault.session.readNote(note.categoryPath, note.fileName);
        return [
          `노트: "${note.title}" (${note.id})`,
          `폴더: ${folderTitleOf(tree, note.categoryPath)} (경로: ${note.categoryPath})`,
          `수정: ${note.updated ?? "모름"}`,
          "본문을 고칠 때는 edit_note(부분 바꾸기)나 write_note(전체 바꾸기)를, 제목은 rename_note 를 쓴다.",
          "----- 본문 -----",
          splitNote(html).body,
        ].join("\n");
      },
    },
  ];
}

