/** 저장 파일 한 개를 편집 단위로 나눈다. article 속성 · 제목(h1) · 본문. */

export interface NoteDocument {
  readonly articleAttributes: readonly (readonly [string, string])[];
  readonly title: string;
  readonly bodyHtml: string;
}

export function parseNoteDocument(html: string): NoteDocument | null {
  const parsed = new DOMParser().parseFromString(html, "text/html");
  const article = parsed.querySelector("article");
  if (article === null) return null;

  const heading = Array.from(article.children).find((child) => child.tagName === "H1") ?? null;
  const body = Array.from(article.childNodes)
    .filter((node) => node !== heading)
    .map((node) => (node instanceof Element ? node.outerHTML : node.textContent ?? ""))
    .join("");

  return {
    articleAttributes: Array.from(article.attributes).map((attribute) => [attribute.name, attribute.value] as const),
    title: heading?.textContent?.trim() ?? "",
    bodyHtml: body,
  };
}

export function composeNoteDocument(note: NoteDocument, bodyHtml: string): string {
  const article = document.createElement("article");
  for (const [name, value] of note.articleAttributes) article.setAttribute(name, value);

  const heading = document.createElement("h1");
  heading.textContent = note.title;
  article.appendChild(heading);

  const template = document.createElement("template");
  template.innerHTML = bodyHtml;
  article.appendChild(template.content);

  return article.outerHTML;
}
