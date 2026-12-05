import { DIAGRAM_ID_PATTERN } from "@shared/schema/index.js";
import { ToolError, type ToolSpec } from "../protocol.js";
import { optionalBoolean, optionalString, requiredString } from "../tool-args.js";
import { FOLDER_SCHEMA, NOTE_ID_SCHEMA, writing, type ToolContext } from "../tool-context.js";
import { describeNote, folderTitleOf, loadTree, pastedId, requireFolder, requireNote } from "../vault-notes.js";
import { applyPosition, POSITION_NOTE, POSITION_PROPERTIES, readPosition, targetFolder } from "../placement.js";
import { diagramsOf, splitNote, withDiagramCode } from "../note-parts.js";
import { addedDiagramsLine, assertValidBody, saveNoteBody, saveNoteFile } from "../note-writer.js";

/** 노트 쓰기 도구. 모두 저장 관문(스키마 검사·다이어그램 검사)을 지나고, 기록에 "AI:" 로 남는다 */

function countOccurrences(text: string, needle: string): number {
  let count = 0;
  for (let at = text.indexOf(needle); at >= 0; at = text.indexOf(needle, at + needle.length)) count += 1;
  return count;
}

const BODY_SCHEMA = { type: "string", description: "본문 HTML(제목 h1 은 빼고). 형식은 get_style_guide" } as const;

export function writeTools(context: ToolContext): readonly ToolSpec[] {
  return [
    {
      name: "create_note",
      title: "노트 만들기",
      description: `폴더에 새 노트를 만든다. body 를 주면 본문까지 채운다. 만든 노트의 ID 와 새 다이어그램 ID 를 돌려준다. "이 노트 아래에 만들어 줘" 는 after 에 그 노트 ID 를 준다. ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { folder: { ...FOLDER_SCHEMA, description: "만들 폴더 경로. before·after 를 주면 빼도 된다" }, title: { type: "string", description: "노트 제목" }, body: BODY_SCHEMA, ...POSITION_PROPERTIES },
        required: ["title"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          if (title === "") throw new ToolError("title 이 비었습니다.");
          const tree = await loadTree(vault.session);
          const position = readPosition(tree, args);
          const folder = targetFolder(tree, optionalString(args, "folder"), position, "folder");
          const body = optionalString(args, "body")?.trim() ?? "";
          // 본문이 틀렸으면 빈 노트를 남기지 않게 만들기 전에 본다
          if (body !== "") await assertValidBody(body);
          const created = await vault.session.createNote(folder.path, title, "ai");
          if (!created.outcome.ok) throw new ToolError(`노트를 만들지 못했습니다: ${created.outcome.violations[0]?.detail ?? "형식 오류"}`);
          const note = { ...created.outcome.record, kind: "note" as const };
          const saved = body === "" ? "" : await saveNoteBody(vault, note, body);
          if (position !== null) await applyPosition(vault, folder.path, note.fileName, position);
          return `노트를 만들었습니다: "${note.title}" (${note.id}, 폴더: ${folderTitleOf(tree, folder.path)})${addedDiagramsLine("", saved)}`;
        }),
    },
    {
      name: "write_note",
      title: "노트 본문 바꾸기",
      description: "노트 본문 전체를 body 로 바꾼다. 제목·ID 는 그대로다. 일부만 고칠 때는 edit_note 가 낫다.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA, body: BODY_SCHEMA }, required: ["id", "body"] },
      readOnly: false,
      destructive: true,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const before = await vault.session.readNote(note.categoryPath, note.fileName);
          const saved = await saveNoteBody(vault, note, requiredString(args, "body"));
          return `본문을 저장했습니다: ${describeNote(tree, note)}${addedDiagramsLine(before, saved)}`;
        }),
    },
    {
      name: "edit_note",
      title: "노트 일부 고치기",
      description:
        "본문에서 old_text 를 찾아 new_text 로 바꾼다(read_note 본문과 글자 그대로 같아야 한다). 여러 곳이면 replace_all 을 주거나 old_text 를 더 길게 잡는다. 새로 생긴 다이어그램의 ID 를 돌려준다(다시 읽지 않아도 된다).",
      inputSchema: {
        type: "object",
        properties: {
          id: NOTE_ID_SCHEMA,
          old_text: { type: "string", description: "바꿀 부분(본문 HTML 그대로)" },
          new_text: { type: "string", description: "새 내용(HTML)" },
          replace_all: { type: "boolean", description: "모든 곳을 바꾼다(기본 false)" },
        },
        required: ["id", "old_text", "new_text"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const oldText = requiredString(args, "old_text");
          const newText = requiredString(args, "new_text");
          if (oldText === "") throw new ToolError("old_text 가 비었습니다.");
          const before = await vault.session.readNote(note.categoryPath, note.fileName);
          const body = splitNote(before).body;
          const count = countOccurrences(body, oldText);
          if (count === 0) throw new ToolError("old_text 를 본문에서 찾지 못했습니다. read_note 로 지금 본문을 읽고 글자 그대로 주세요(들여쓰기 포함).");
          const all = optionalBoolean(args, "replace_all", false);
          if (count > 1 && !all) throw new ToolError(`old_text 가 본문에 ${count}곳 있습니다. 앞뒤를 더 붙여 한 곳만 맞게 하거나 replace_all 을 주세요.`);
          const saved = await saveNoteBody(vault, note, all ? body.split(oldText).join(newText) : body.replace(oldText, () => newText));
          return `${all ? count : 1}곳을 고쳤습니다: ${describeNote(tree, note)}${addedDiagramsLine(before, saved)}`;
        }),
    },
    {
      name: "edit_diagram",
      title: "다이어그램 고치기",
      description:
        "다이어그램(dg_…)의 Mermaid 코드를 바꾼다. 종류는 가리지 않고(흐름도·시퀀스·상태도·클래스도 등) Mermaid 가 그리는지만 본다. 같은 ID 가 여러 노트에 있으면 note_id 를 함께 준다.",
      inputSchema: {
        type: "object",
        properties: {
          diagram_id: { type: "string", description: "다이어그램 ID(dg_ 로 시작)" },
          code: { type: "string", description: "새 Mermaid 코드" },
          note_id: { ...NOTE_ID_SCHEMA, description: "그 다이어그램이 든 노트(같은 ID 가 여러 노트에 있을 때만)" },
        },
        required: ["diagram_id", "code"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const diagramId = pastedId(requiredString(args, "diagram_id"), "dg");
          if (!DIAGRAM_ID_PATTERN.test(diagramId)) throw new ToolError(`다이어그램 ID 가 아닙니다: ${diagramId}`);
          const code = requiredString(args, "code").replace(/\s+$/, "");
          const tree = await loadTree(vault.session);
          const noteId = optionalString(args, "note_id");
          const candidates = noteId === undefined ? [...tree.notes.values()] : [requireNote(tree, noteId)];
          const places = [];
          for (const note of candidates) {
            const html = await vault.session.readNote(note.categoryPath, note.fileName).catch(() => "");
            if (html.includes(`data-id="${diagramId}"`)) places.push({ note, html });
          }
          const place = places[0];
          if (place === undefined) throw new ToolError(`다이어그램 ${diagramId} 를 찾지 못했습니다.`);
          if (places.length > 1) throw new ToolError(`다이어그램 ${diagramId} 가 여러 노트에 있습니다: ${places.map((item) => item.note.id).join(", ")}. note_id 를 주세요.`);
          const after = withDiagramCode(place.html, diagramId, code);
          if (after === null) throw new ToolError(`다이어그램 ${diagramId} 를 찾지 못했습니다.`);
          const saved = await saveNoteFile(vault, place.note, place.html, after);
          const diagram = diagramsOf(saved).find((item) => item.id === diagramId);
          return `다이어그램을 고쳤습니다: ${describeNote(tree, place.note)} 의 ${diagram?.order ?? "?"}번째 다이어그램`;
        }),
    },
    {
      name: "rename_note",
      title: "노트 이름 바꾸기",
      description: "노트 제목(과 파일 이름)을 바꾼다. 폴더 노트면 폴더 이름도 함께 바뀐다.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA, title: { type: "string", description: "새 제목" } }, required: ["id", "title"] },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          if (title === "") throw new ToolError("title 이 비었습니다.");
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const folder = tree.folders.get(note.categoryPath);
          if (folder !== undefined && folder.introNoteId === note.id) {
            await vault.session.renameCategory(folder.path, title);
            return `폴더 노트와 폴더 이름을 "${title}" 로 바꿨습니다.`;
          }
          const outcome = await vault.session.renameNote(note.categoryPath, note.fileName, title, "ai");
          if (!outcome.ok) throw new ToolError(`이름을 바꾸지 못했습니다: ${outcome.violations[0]?.detail ?? "형식 오류"}`);
          return `이름을 바꿨습니다: "${title}" (${note.id})`;
        }),
    },
    {
      name: "move_note",
      title: "노트 옮기기",
      description: `노트를 다른 폴더로 옮기거나 같은 폴더 안에서 자리를 바꾼다. 노트 링크와 이미지 경로는 앱이 맞춘다. "이 노트를 맨 위로" 는 at: "first" 만 준다. ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { id: NOTE_ID_SCHEMA, folder: { ...FOLDER_SCHEMA, description: "옮길 폴더 경로. 없으면 지금 폴더(또는 before·after 기준의 폴더)" }, ...POSITION_PROPERTIES },
        required: ["id"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          const position = readPosition(tree, args);
          if (position?.placement.side === "before" || position?.placement.side === "after") {
            if (position.parentPath === note.categoryPath && position.placement.anchor === note.fileName) throw new ToolError("자기 자신을 기준으로 삼을 수 없습니다.");
          }
          const folder = targetFolder(tree, optionalString(args, "folder"), position, "folder", note.categoryPath);
          if (folder.path === note.categoryPath && position === null) return "이미 그 폴더에 있습니다.";
          const fileName = folder.path === note.categoryPath ? note.fileName : (await vault.session.moveNote(note.categoryPath, note.fileName, folder.path, "ai")).fileName;
          if (position !== null) await applyPosition(vault, folder.path, fileName, position);
          return folder.path === note.categoryPath ? `자리를 바꿨습니다: "${note.title}" (${folderTitleOf(tree, folder.path)})` : `옮겼습니다: "${note.title}" → ${folderTitleOf(tree, folder.path)}`;
        }),
    },
    {
      name: "delete_note",
      title: "노트 지우기",
      description: "노트를 DevNote 휴지통으로 보낸다(30일 동안 앱에서 되살릴 수 있다). 사용자가 지우라고 했을 때만 쓴다.",
      inputSchema: { type: "object", properties: { id: NOTE_ID_SCHEMA }, required: ["id"] },
      readOnly: false,
      destructive: true,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const note = requireNote(tree, requiredString(args, "id"));
          await vault.session.trashNote(note.categoryPath, note.fileName, "ai");
          return `휴지통으로 보냈습니다: ${describeNote(tree, note)}`;
        }),
    },
    {
      name: "create_folder",
      title: "폴더 만들기",
      description: `parent 폴더 안에 새 폴더를 만들고 그 경로를 돌려준다. ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { parent: { ...FOLDER_SCHEMA, description: "부모 폴더 경로(맨 위는 빈 문자열). before·after 를 주면 빼도 된다" }, title: { type: "string", description: "폴더 이름" }, ...POSITION_PROPERTIES },
        required: ["title"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          if (title === "") throw new ToolError("title 이 비었습니다.");
          const tree = await loadTree(vault.session);
          const position = readPosition(tree, args);
          const parent = targetFolder(tree, optionalString(args, "parent"), position, "parent");
          const created = await vault.session.createCategory(parent.path, title);
          if (position !== null) await applyPosition(vault, parent.path, created.path.split("/").pop() ?? "", position);
          return `폴더를 만들었습니다: "${title}" — 경로: ${created.path}`;
        }),
    },
    {
      name: "rename_folder",
      title: "폴더 이름 바꾸기",
      description: "폴더의 보이는 이름을 바꾼다(경로는 그대로다).",
      inputSchema: { type: "object", properties: { folder: FOLDER_SCHEMA, title: { type: "string", description: "새 이름" } }, required: ["folder", "title"] },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const title = requiredString(args, "title").trim();
          const tree = await loadTree(vault.session);
          const folder = requireFolder(tree, requiredString(args, "folder"));
          if (folder.path === "" || title === "") throw new ToolError("맨 위 폴더는 이름을 바꿀 수 없고, title 은 비울 수 없습니다.");
          await vault.session.renameCategory(folder.path, title);
          return `폴더 이름을 "${title}" 로 바꿨습니다.`;
        }),
    },
    {
      name: "move_folder",
      title: "폴더 옮기기",
      description: `폴더를 안의 노트와 함께 new_parent 폴더 안으로 옮기거나 같은 부모 안에서 자리를 바꾸고, 새 경로를 돌려준다. ${POSITION_NOTE}`,
      inputSchema: {
        type: "object",
        properties: { folder: FOLDER_SCHEMA, new_parent: { ...FOLDER_SCHEMA, description: "옮길 곳(부모 폴더 경로). 없으면 지금 부모(또는 before·after 기준의 폴더)" }, ...POSITION_PROPERTIES },
        required: ["folder"],
      },
      readOnly: false,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const folder = requireFolder(tree, requiredString(args, "folder"));
          if (folder.path === "") throw new ToolError("맨 위 폴더는 옮길 수 없습니다.");
          const segments = folder.path.split("/");
          const currentParent = segments.slice(0, -1).join("/");
          const position = readPosition(tree, args);
          if ((position?.placement.side === "before" || position?.placement.side === "after") && position.parentPath === currentParent && position.placement.anchor === segments[segments.length - 1]) {
            throw new ToolError("자기 자신을 기준으로 삼을 수 없습니다.");
          }
          const parent = targetFolder(tree, optionalString(args, "new_parent"), position, "new_parent", currentParent);
          if (parent.path === folder.path || parent.path.startsWith(`${folder.path}/`)) throw new ToolError("자기 자신이나 그 안으로는 옮길 수 없습니다.");
          if (parent.path === currentParent && position === null) return "이미 그 폴더에 있습니다.";
          const path = parent.path === currentParent ? folder.path : (await vault.session.moveCategory(folder.path, parent.path, "ai")).path;
          if (position !== null) await applyPosition(vault, parent.path, path.split("/").pop() ?? "", position);
          return parent.path === currentParent ? `자리를 바꿨습니다: "${folder.title}" — 경로: ${path}` : `옮겼습니다: "${folder.title}" — 새 경로: ${path}`;
        }),
    },
    {
      name: "delete_folder",
      title: "폴더 지우기",
      description: "폴더를 안의 노트와 함께 DevNote 휴지통으로 보낸다(30일 동안 앱에서 되살릴 수 있다). 사용자가 지우라고 했을 때만 쓴다.",
      inputSchema: { type: "object", properties: { folder: FOLDER_SCHEMA }, required: ["folder"] },
      readOnly: false,
      destructive: true,
      run: (args) =>
        writing(context, async (vault) => {
          const tree = await loadTree(vault.session);
          const folder = requireFolder(tree, requiredString(args, "folder"));
          if (folder.path === "") throw new ToolError("맨 위 폴더는 지울 수 없습니다.");
          await vault.session.trashCategory(folder.path, "ai");
          return `휴지통으로 보냈습니다: 폴더 "${folder.title}" (노트 ${folder.noteCount}개)`;
        }),
    },
  ];
}

