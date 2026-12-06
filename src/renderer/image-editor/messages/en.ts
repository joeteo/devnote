import type { PanelKind } from "../engine.js";
import type { HighlightColorId } from "../style.js";
import type { ToolId } from "../tools.js";

const TOOL_NAMES: Readonly<Record<ToolId, string>> = {
  select: "Select",
  rect: "Rectangle",
  ellipse: "Ellipse",
  arrow: "Arrow",
  line: "Line",
  pen: "Pen",
  highlight: "Highlighter",
  text: "Text",
  counter: "Number",
  mosaic: "Pixelate",
  blur: "Blur",
  crop: "Crop",
};

/** 설정 패널 아래에 보이는 쓰는 법 */
const TOOL_HINTS: Readonly<Record<ToolId, string>> = {
  select: "Click to select. Drag on an empty area to select everything inside, or Shift-click to add or remove.",
  rect: "Drag to draw. Hold Shift for a square.",
  ellipse: "Drag to draw. Hold Shift for a circle.",
  arrow: "Drag to draw. Select it and drag the middle point to curve it.",
  line: "Drag to draw. Select it and drag the middle point to curve it. Hold Shift to snap to 15° steps.",
  pen: "Draw freely.",
  highlight: "Paints a translucent stroke so the text underneath shows through.",
  text: "Click to start typing, or drag to set the wrap width. Click an existing text box to edit it.",
  counter: "Each click places the next number. Select a number and press a digit key to change it.",
  mosaic: "Drag to choose the area to hide. Saving pixelates the original pixels.",
  blur: "Drag to choose the area to blur. Saving blurs the original pixels.",
  crop: "Drag the corner and edge handles to set the area, or drag inside the frame to move it. Click outside or press Enter to apply, Esc to cancel.",
};

const PANEL_KIND_NAMES: Readonly<Record<PanelKind, string>> = {
  shape: "Shape",
  line: "Line",
  arrow: "Arrow",
  pen: "Pen",
  highlight: "Highlighter",
  text: "Text",
  counter: "Number",
  mosaic: "Pixelate",
  blur: "Blur",
};

const HIGHLIGHT_COLOR_NAMES: Readonly<Record<HighlightColorId, string>> = {
  yellow: "Yellow",
  lime: "Lime",
  mint: "Mint",
  sky: "Sky blue",
  lavender: "Lavender",
  pink: "Pink",
  coral: "Coral",
  orange: "Orange",
};

export const en = {
  // 상단 바·배율
  editorTitle: "Image editor",
  undo: "Undo",
  undoTitle: (shortcut: string) => `Undo (${shortcut})`,
  redo: "Redo",
  redoTitle: (shortcut: string) => `Redo (${shortcut})`,
  done: "Done",
  doneTitle: (shortcut: string) => `Done (Esc · ${shortcut})`,
  zoom: "Zoom",
  resultSizeTitle: "Saved image size (pixels)",
  zoomToFit: "Zoom to fit",
  zoomOut: "Zoom out",
  zoomOutTitle: (shortcut: string) => `Zoom out (${shortcut})`,
  zoomIn: "Zoom in",
  zoomInTitle: (shortcut: string) => `Zoom in (${shortcut})`,

  // 오류
  openFailed: "Couldn't open the image.",
  saveFailed: "Couldn't save the edited image.",
  originalLoadFailed: (status: number) => `Couldn't read the original image (${status}).`,
  canvasCreateFailed: "Couldn't create the canvas.",
  imageReadFailed: "Couldn't read the image.",

  // 도구
  toolRail: "Tools",
  toolName: (tool: ToolId) => TOOL_NAMES[tool],
  toolHint: (tool: ToolId) => TOOL_HINTS[tool],

  // 설정 패널
  panel: "Properties",
  panelKindName: (kind: PanelKind) => PANEL_KIND_NAMES[kind],
  selectionTitle: (kindName: string, others: number) => `${kindName} and ${others} more`,
  apply: "Apply",
  cancel: "Cancel",
  resetCrop: "Reset",
  strokeColor: "Stroke",
  fill: "Fill",
  none: "None",
  fillTranslucent: "Translucent",
  fillSolid: "Solid",
  fillColor: "Fill color",
  thickness: "Thickness",
  lineStyle: "Line style",
  lineSolid: "Solid",
  lineDashed: "Dashed",
  lineDotted: "Dotted",
  smoothPen: "Smooth strokes",
  smoothPenTitle: "Slightly smooths the line after you finish drawing.",
  arrowheads: "Arrowheads",
  arrowheadsLabel: "Arrowheads",
  arrowOneEnd: "One end",
  arrowBothEnds: "Both ends",
  arrowheadStyle: "Arrowhead style",
  arrowheadStyleLabel: "Arrowhead style",
  arrowheadTriangle: "Filled triangle",
  arrowheadOpen: "Open arrow",
  highlightColor: "Highlight color",
  highlightColorName: (color: HighlightColorId) => HIGHLIGHT_COLOR_NAMES[color],
  textColor: "Text color",
  size: "Size",
  fontSize: "Font size",
  alignment: "Alignment",
  textAlignment: "Text alignment",
  alignLeft: "Align left",
  alignCenter: "Align center",
  alignRight: "Align right",
  verticalAlignment: "Vertical align",
  textVerticalAlignment: "Vertical alignment",
  alignTop: "Align top",
  alignMiddle: "Align middle",
  alignBottom: "Align bottom",
  background: "Background",
  border: "Border",
  nextNumber: "Next number",
  numberColor: "Number color",
  numberBackground: "Number background",
  numberBorder: "Number border",
  intensity: "Intensity",
  decrease: (label: string) => `Decrease ${label.toLowerCase()}`,
  increase: (label: string) => `Increase ${label.toLowerCase()}`,

  // 단축키 목록
  keyboardShortcuts: "Keyboard shortcuts",
  shortcutEscape: "Switch to Select · Deselect",
  shortcutDone: "Done (back to note)",
  shortcutDelete: "Delete selection",
  shortcutDuplicate: "Duplicate",
  shortcutPan: "Drag to pan",
  zoomWheelKey: (modifierKey: string) => `${modifierKey} + scroll`,
  shortcutZoom: "Zoom in · out",

  // 색 고르기
  noneLabel: (label: string) => `No ${label.toLowerCase()}`,
  customColor: "Custom color",
  saturationBrightness: (label: string) => `${label} saturation and brightness`,
  hue: (label: string) => `${label} hue`,

  // 창 닫기 확인
  quitTitle: "Quit DevNote?",
  quitSavesEdits: "Your edits to the image will be saved before quitting.",
  quitEditorOpen: "The image editor is open.",
  quit: "Quit",
};
