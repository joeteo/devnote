import { parseNoteLink } from "@shared/vault-model/index.js";

/** 저장 형식이 받는 링크: note:// · https:// · http:// · mailto: (설계서 4절). */
export function isAllowedLinkHref(href: string): boolean {
  if (href.startsWith("note://")) return parseNoteLink(href) !== null;
  return /^(https?:\/\/\S+|mailto:\S+)$/i.test(href);
}

/**
 * 사람이 친 주소를 링크로 바꾼다. 주소가 아니면 null.
 * "example.com/x" 처럼 앞을 빼먹으면 https:// 를 붙인다.
 */
export function linkHrefFromInput(input: string): string | null {
  const text = input.trim();
  if (text === "" || /\s/.test(text)) return null;
  if (isAllowedLinkHref(text)) return text;
  if (/^[\w-]+(\.[\w-]+)+(:\d+)?(\/\S*)?$/.test(text)) return `https://${text}`;
  if (/^[^@\s]+@[\w-]+(\.[\w-]+)+$/.test(text)) return `mailto:${text}`;
  return null;
}
