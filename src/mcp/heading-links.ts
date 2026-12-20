import { createHeadingId } from "@shared/vault-model/index.js";
import {
  attributeValueOf,
  childNodesOf,
  findArticle,
  HEADING_ID_PATTERN,
  isElement,
  parseDocumentFragment,
  type ParsedElement,
  type ParsedNode,
} from "@shared/schema/index.js";
import { ToolError } from "./protocol.js";
import { ambiguousNumberOf, splitNote, textOf } from "./note-parts.js";
import { requireNote, type VaultTree } from "./vault-notes.js";
import type { OpenedVault } from "./vault-access.js";

/**
 * AI 가 쓴 제목 링크(설계서 11.1절 "제목 링크 쓰기"). note://n_…#제목 글자·outline 번호, 지금 쓰는 노트는 note://#제목 으로 쓴다.
 * 저장 전에 그 제목을 찾아 #h_… 로 바꾸고, ID 가 없는 제목에는 줄 ID 를 정해 둔다. 다른 노트의 ID 는 저장한 뒤 적는다(commitHeadingIds)
 */

/** 본문에서 제목 링크를 찾는다. 값은 HTML 속성 그대로(&amp; 등)다 */
const HEADING_LINK = /href="note:\/\/(n_[0-9a-f]{12})?#([^"]*)"/g;
const HEADING_OPEN = /<h([2-4])(\s[^>]*)?>/g;
const HEADING_TAGS = new Set(["h2", "h3", "h4"]);

/** 본문의 제목 하나. order 는 모든 h2~h4(접기 글 안 포함) 가운데 차례로 앱의 제목 차례(headingsOf)와 같다 */
interface HeadingCandidate {
  /** outline 번호. 맨 위 제목만 있다 */
  readonly number: number | null;
  readonly text: string;
  readonly id: string | null;
  readonly order: number;
}

export interface PendingHeadingId {
  readonly noteId: string;
  readonly order: number;
  readonly text: string;
  readonly id: string;
}

export interface ResolvedHeadingLinks {
  readonly body: string;
  /** 저장한 뒤 다른 노트에 적을 제목 ID */
  readonly pending: readonly PendingHeadingId[];
}

function decodedAttribute(value: string): string {
  return value.replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&amp;/g, "&");
}

function candidatesOf(body: string): HeadingCandidate[] {
  const article = findArticle(parseDocumentFragment(`<article><h1></h1>${body}</article>`));
  const found: HeadingCandidate[] = [];
  let number = 0;
  const walk = (node: ParsedNode, top: boolean): void => {
    for (const child of childNodesOf(node)) {
      if (!isElement(child)) continue;
      const element = child as ParsedElement;
      if (!HEADING_TAGS.has(element.tagName)) {
        walk(element, false);
        continue;
      }
      if (top) number += 1;
      found.push({ number: top ? number : null, text: textOf(element).replace(/\s+/g, " ").trim(), id: attributeValueOf(element, "data-id") ?? null, order: found.length });
    }
  };
  if (article !== null) walk(article, true);
  return found;
}

/** 제목 ID, outline 번호, 제목 글자(같은 것, 없으면 들어 있는 것) 차례로 찾는다. 없거나 여럿이면 후보를 번호와 함께 알린다 */
function pick(candidates: readonly HeadingCandidate[], wanted: string, noteLabel: string): HeadingCandidate {
  const key = wanted.trim();
  const numbered = candidates.filter((candidate) => candidate.number !== null);
  const byId = candidates.filter((candidate) => candidate.id === key);
  const byNumber = /^\d+$/.test(key) ? numbered.filter((candidate) => candidate.number === Number(key)) : [];
  const exact = candidates.filter((candidate) => candidate.text === key);
  const loose = candidates.filter((candidate) => candidate.text.toLowerCase().includes(key.toLowerCase()));
  const ambiguous = byId.length === 0 ? ambiguousNumberOf(numbered, key) : null;
  if (ambiguous !== null) throw new ToolError(`The note wasn't saved. In ${noteLabel}, ${ambiguous}`);
  const found = [byId, byNumber, exact, loose].find((list) => list.length > 0) ?? [];
  const listed = (list: readonly HeadingCandidate[]): string => list.map((candidate) => (candidate.number === null ? candidate.text : `${candidate.number}. ${candidate.text}`)).join(", ");
  if (found.length === 0) {
    const hint = candidates.length === 0 ? "That note has no headings; link to the note itself." : `Headings: ${listed(numbered.length > 0 ? numbered : candidates)}. Use the heading text or its number.`;
    throw new ToolError(`The note wasn't saved. No heading in ${noteLabel} matches the heading link "#${wanted}". ${hint}`);
  }
  if (found.length > 1) throw new ToolError(`The note wasn't saved. ${found.length} headings in ${noteLabel} match the heading link "#${wanted}": ${listed(found)}. Use the number.`);
  return found[0] as HeadingCandidate;
}

function freshId(candidates: readonly HeadingCandidate[]): string {
  const taken = new Set(candidates.map((candidate) => candidate.id));
  let id: string = createHeadingId();
  while (taken.has(id)) id = createHeadingId();
  return id;
}

/** order 번째 제목 태그에 ID 를 단다. 본문은 AI 가 쓴 그대로 두고 그 태그만 고친다 */
function withHeadingIdAt(body: string, order: number, id: string): string {
  let seen = -1;
  return body.replace(HEADING_OPEN, (whole, level: string, attributes: string | undefined) => {
    seen += 1;
    return seen === order ? `<h${level}${attributes ?? ""} data-id="${id}">` : whole;
  });
}

/** selfId 는 지금 쓰는 노트의 ID(만들기 전이면 NEW_NOTE_ID) */
export async function resolveHeadingLinks(vault: OpenedVault, tree: VaultTree, selfId: string, body: string): Promise<ResolvedHeadingLinks> {
  const wanted = [...body.matchAll(HEADING_LINK)].filter((match) => match[1] === undefined || !HEADING_ID_PATTERN.test(decodedAttribute(match[2] ?? "")));
  if (wanted.length === 0) return { body, pending: [] };

  let ownBody = body;
  const others = new Map<string, HeadingCandidate[]>();
  const pending = new Map<string, PendingHeadingId>();
  const replacements = new Map<string, string>();

  for (const match of wanted) {
    const whole = match[0];
    if (replacements.has(whole)) continue;
    const noteId = match[1] ?? selfId;
    const key = decodedAttribute(match[2] ?? "");
    if (noteId === selfId) {
      const candidates = candidatesOf(ownBody);
      const target = pick(candidates, key, "this note");
      const id = target.id ?? freshId(candidates);
      if (target.id === null) ownBody = withHeadingIdAt(ownBody, target.order, id);
      replacements.set(whole, `href="note://${selfId}#${id}"`);
      continue;
    }
    const note = requireNote(tree, noteId);
    let candidates = others.get(noteId);
    if (candidates === undefined) {
      candidates = candidatesOf(splitNote(await vault.session.readNote(note.categoryPath, note.fileName)).body);
      others.set(noteId, candidates);
    }
    const target = pick(candidates, key, `"${note.title}" (${noteId})`);
    let id = target.id ?? pending.get(`${noteId}#${target.order}`)?.id ?? null;
    if (id === null) {
      id = freshId([...candidates, ...[...pending.values()].filter((item) => item.noteId === noteId).map((item) => ({ number: null, text: "", id: item.id, order: -1 }))]);
      pending.set(`${noteId}#${target.order}`, { noteId, order: target.order, text: target.text, id });
    }
    replacements.set(whole, `href="note://${noteId}#${id}"`);
  }

  return { body: ownBody.replace(HEADING_LINK, (whole) => replacements.get(whole) ?? whole), pending: [...pending.values()] };
}

/** 저장한 뒤 다른 노트의 제목에 ID 를 적는다(수정일·버전 기록 그대로). 그 사이 제목이 바뀌었으면 알린다 */
export async function commitHeadingIds(vault: OpenedVault, tree: VaultTree, pending: readonly PendingHeadingId[]): Promise<string> {
  const failed: string[] = [];
  for (const item of pending) {
    const note = tree.notes.get(item.noteId);
    const id = note === undefined ? null : await vault.session.assignHeadingId(note.categoryPath, note.fileName, item.order, item.text, item.id);
    if (id !== item.id) failed.push(`"${item.text}" in ${item.noteId}`);
  }
  if (failed.length === 0) return "";
  return `\nCouldn't mark ${failed.length === 1 ? "this heading" : "these headings"} for the link (the note changed or can't be read): ${failed.join(", ")}. Check with check_notes.`;
}

/** 만들기 전 노트의 자리 ID. 만든 뒤 실제 ID 로 바꾼다 */
export const NEW_NOTE_ID = "n_000000000000";

export function withSelfId(body: string, from: string, to: string): string {
  return body.split(`note://${from}#`).join(`note://${to}#`);
}
