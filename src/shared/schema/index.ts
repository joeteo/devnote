export {
  normalizeDocument,
  normalizeFragment,
  type NormalizeOptions,
} from "./normalize.js";
export {
  asNewDocument,
  createEmptyDocument,
  readDocumentMeta,
  withAiHidden,
  withTitle,
  type DocumentMeta,
  type PageOrientation,
} from "./document-meta.js";
export { validateDocument, validateFragment } from "./validate.js";
export { documentProblem } from "./problem.js";
export { headingsOf, withHeadingId, type HeadingEntry, type HeadingIdOutcome } from "./headings.js";
export { serializeFragment } from "./serialize.js";
export {
  collectFootnoteReferences,
  findFootnotesSection,
  renumberFootnotes,
  validateFootnotes,
} from "./footnotes.js";
export { normalizeStyleAttribute, parseStyleAttribute } from "./style.js";
export {
  DOCUMENT_HEADER,
  attributeValueOf,
  childNodesOf,
  findArticle,
  isElement,
  isTextNode,
  parseDocumentFragment,
  type ParsedElement,
  type ParsedNode,
} from "./parse.js";
export {
  ALLOWED_STYLE_PROPERTIES,
  BLOCK_KEYS,
  CALLOUT_KINDS,
  CELL_VERTICAL_ALIGNMENTS,
  DIAGRAM_ENGINES,
  DIAGRAM_ID_PATTERN,
  FIGURE_WIDTH_MAX,
  FIGURE_WIDTH_MIN,
  HEADING_ID_PATTERN,
  HIGHLIGHT_COLORS,
  IMAGE_ID_PATTERN,
  INLINE_KEYS,
  NOTE_ID_PATTERN,
} from "./whitelist.js";
export type {
  ChildPolicy,
  ElementRule,
  NormalizeResult,
  ValidationResult,
  Violation,
  ViolationKind,
} from "./types.js";
