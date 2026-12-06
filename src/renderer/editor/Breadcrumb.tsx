import type { TreeCategoryNode } from "@shared/ipc/contract.js";
import { selectOnly } from "../tree/selection.js";
import { categoryKey } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { editorText } from "./messages/index.js";

interface BreadcrumbProps {
  readonly trail: readonly TreeCategoryNode[];
}

/** 이보다 길면 가운데를 … 로 접고 양 끝을 남긴다. */
const MAX_VISIBLE = 4;

function revealInTree(category: TreeCategoryNode): void {
  const store = useTreeStore.getState();
  store.reveal(category.path);
  store.setSelection(selectOnly(categoryKey(category.path)));
}

export function Breadcrumb({ trail }: BreadcrumbProps) {
  if (trail.length === 0) return null;

  const folded = trail.length > MAX_VISIBLE;
  const head = folded ? trail.slice(0, 1) : trail;
  const hidden = folded ? trail.slice(1, -2) : [];
  const tail = folded ? trail.slice(-2) : [];

  const crumb = (category: TreeCategoryNode) => (
    <button key={category.path} type="button" className="crumb" title={category.title} onClick={() => revealInTree(category)}>
      {category.title}
    </button>
  );
  const separator = (key: string) => (
    <span key={key} className="crumb-separator" aria-hidden>
      /
    </span>
  );

  const parts = head.flatMap((category, index) => (index === 0 ? [crumb(category)] : [separator(`s-${category.path}`), crumb(category)]));
  if (folded) {
    parts.push(separator("s-fold"));
    parts.push(
      <span key="fold" className="crumb-fold" title={hidden.map((category) => category.title).join(" / ")}>
        …
      </span>,
    );
    for (const category of tail) parts.push(separator(`s-${category.path}`), crumb(category));
  }

  return (
    <nav className="breadcrumb" aria-label={editorText().folderPath}>
      {parts}
    </nav>
  );
}
