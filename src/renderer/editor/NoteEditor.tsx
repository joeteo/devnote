import { isEditedPhoto } from "@shared/scene/index.js";
import type { Editor } from "@tiptap/core";
import { EditorContent, useEditor } from "@tiptap/react";
import { useCallback, useEffect, useMemo, useRef, useState, lazy, Suspense, type RefObject } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import type { TreeNoteNode } from "@shared/ipc/contract.js";
import { errorMessageOf, reportError, reportNotice } from "../shell/notice-store.js";
import { useWorkspaceStore } from "../shell/workspace-store.js";
import { rememberNoteView, type NoteView } from "../shell/note-view-memory.js";
import { TextSelection } from "@tiptap/pm/state";
import * as treeActions from "../tree/tree-actions.js";
import { categoryTrail, findNoteById, folderOfIntro } from "../tree/tree-model.js";
import { useTreeStore } from "../tree/tree-store.js";
import { AutosaveScheduler } from "./autosave.js";
import { Breadcrumb } from "./Breadcrumb.js";
import { CloseConflictDialog, type CloseConflictChoice } from "./CloseConflictDialog.js";
import { RiskyFileDialog, type RiskyFileChoice } from "./RiskyFileDialog.js";
import type { FileLinkServices } from "./file-link.js";
import { absolutePathOfLink } from "./file-link-status.js";
import { EditorToolbar } from "./EditorToolbar.js";
import { ExternalChangeBar } from "./ExternalChangeBar.js";
import { UnreadableNoteBar } from "./UnreadableNoteBar.js";
import { figureIdAt, type FigureId } from "./figure-id.js";
import { copyFigureImage } from "./figure-copy.js";
import { ContextMenu, MENU_SEPARATOR, type ContextMenuEntry } from "../ui/ContextMenu.js";
import { copyLinkReference, copyReference, labeledId } from "../shell/copy-reference.js";
import { documentProblem } from "@shared/schema/index.js";
import { useExternalNoteChange } from "./external-change.js";
import { useNoteReload } from "./note-reload.js";
import { useHistoryDialogs } from "../history/history-store.js";
import { editorExtensions } from "./extensions.js";
import { composeNoteDocument, parseNoteDocument, type NoteDocument } from "./note-document.js";
import { articleAttributeOf, registerOpenNote, withArticleAttribute } from "./article-attribute.js";
import { ensureHeadingId, headingEntriesIn, headingPosAt } from "./heading-id.js";
import { registerOpenNoteHeadings } from "./heading-link-target.js";
import { pageOf, pageViewOf, setNotePage, setNotePageView } from "./page-orientation.js";
import { setPageBreakEnabled } from "./page-break.js";
import { noteWidthOf } from "@shared/render/note-width.js";
import { RuleActions } from "./rule-color.js";
import { PageBoundaries } from "./page-boundaries.js";
import { NoteTitle } from "./NoteTitle.js";
import { FavoriteMark } from "../favorites/FavoriteMark.js";
import { TableContextMenu, tableMenuAnchor } from "./TableContextMenu.js";
import { TableSelectionBar } from "./TableSelectionBar.js";
import { SelectionFormatBar } from "./SelectionFormatBar.js";
import { copyNoteForTistory, offersTistoryCopy } from "./tistory-html.js";
import { refreshNoteLinks } from "./link.js";
import { LinkPopover } from "./LinkPopover.js";
import { ButtonLookPicker } from "./ButtonLookPicker.js";
import { linkAt, setLinkButton } from "./link-editing.js";
import { FootnoteList } from "./FootnoteList.js";
import { Backlinks } from "./Backlinks.js";
import { FolderContents } from "./FolderContents.js";
import { FootnotePopover } from "./FootnotePopover.js";
import { MathPopover } from "./MathPopover.js";
import { scrollToHeading, useOutline } from "./useOutline.js";
import { useEditorCommands } from "./editor-commands.js";
import { FindBar } from "./FindBar.js";
import { registerCommand } from "../shell/commands.js";
import { useBodyZoomWheel } from "../shell/zoom.js";
import type { MarkdownResult } from "./markdown-export.js";
import "katex/dist/katex.min.css";
import { LinkPreview } from "./LinkPreview.js";
import type { NoteLinkServices } from "./note-link-services.js";
import { registerNoteDropTarget } from "./note-drop.js";
import { searchNotes } from "../tree/note-search.js";
import { buildNoteLink, parseNoteLinkTarget, type HeadingId, type NoteId } from "@shared/vault-model/index.js";
import { registerPendingSave } from "./pending-saves.js";
import { useSaveStatusStore } from "./save-status-store.js";
import { editorToStoredHtml, storedToEditorHtml } from "./schema-bridge.js";
import { keepOpenDetails, restoreOpenDetails } from "./details.js";
import type { ImportedImage } from "./figure.js";
import { toPngBytes } from "./image-file.js";
import { ImageHoverActions, type FigureTarget } from "./ImageHoverActions.js";
import { ImageViewer } from "./ImageViewer.js";
/** 이미지 편집기(엔진 포함)는 처음 열 때 읽는다 */
const ImageEditor = lazy(() => import("../image-editor/ImageEditor.js").then((module) => ({ default: module.ImageEditor })));
import { useImageEditing } from "./useImageEditing.js";
import { useDiagramEditing } from "./useDiagramEditing.js";
import { DiagramHoverActions, type DiagramTarget } from "./DiagramHoverActions.js";
import { DiagramViewer } from "./DiagramViewer.js";
import { ScreenBoundary } from "../ui/ScreenBoundary.js";
import { DiagramKindPicker } from "../diagram/DiagramKindPicker.js";
const DiagramEditor = lazy(() => import("../diagram/DiagramEditor.js").then((module) => ({ default: module.DiagramEditor })));
import "@shared/render/note-content.css";
import "./editor.css";
import { focusEditorNow } from "./focus-now.js";
import { orderedListAround, orderedListAt } from "./list-start.js";
import { editorText } from "./messages/index.js";

const AUTOSAVE = { debounceMs: 2000, maxWaitMs: 15000 } as const;

export interface NotePaneProps {
  /** 이 칸에 열린 노트 */
  readonly noteId: string;
  /** 작업 중인 칸. 툴바·명령·목차가 이 칸을 따른다 */
  readonly active: boolean;
  /** 본문이 두 칸으로 나뉘어 있다 */
  readonly split: boolean;
  /** 서식 툴바를 그릴 자리(두 칸 위에 하나). 작업 중인 칸만 그린다 */
  readonly toolbarSlot: HTMLElement | null;
}

/** 칸 하나의 노트를 트리에서 찾아 편집기를 띄운다. 노트는 ID 로 찾으므로 이동·이름 바꾸기에도 그대로 열려 있다. */
export function NoteEditor({ noteId, ...pane }: NotePaneProps) {
  const note = useTreeStore((state) => findNoteById(state.index, noteId));

  if (note === null) {
    return (
      <div className="editor-empty">
        <p className="empty-state">{editorText().noNoteOpen}</p>
      </div>
    );
  }
  return <NoteLoader key={note.id} note={note} pane={pane} />;
}

type PaneState = Omit<NotePaneProps, "noteId">;

function NoteLoader({ note, pane }: { readonly note: TreeNoteNode; readonly pane: PaneState }) {
  const [loaded, setLoaded] = useState<{ readonly html: string; readonly document: NoteDocument; readonly problem: string | null } | null>(null);
  const [failure, setFailure] = useState<string | null>(null);

  // 처음 열 때 한 번만 읽는다. 이후 위치가 바뀌어도 편집 중인 내용이 진실이다.
  const initialLocation = useRef(note);
  useEffect(() => {
    let cancelled = false;
    const { categoryPath, fileName } = initialLocation.current;
    window.devnote.vault
      .readNote(categoryPath, fileName)
      .then((html) => {
        if (cancelled) return;
        const parsed = parseNoteDocument(html);
        if (parsed === null) setFailure(editorText().noteFormatUnreadable);
        // 저장 형식에 맞지 않으면(밖에서 고친 파일) 편집기가 모르는 부분을 버리므로 읽기 전용으로 연다
        else setLoaded({ html, document: parsed, problem: documentProblem(html) });
      })
      .catch((cause: unknown) => {
        if (!cancelled) setFailure(errorMessageOf(cause));
      });
    return () => {
      cancelled = true;
    };
  }, []);

  if (failure !== null) {
    return (
      <div className="editor-empty">
        <p className="empty-state error">{editorText().openNoteFailed(failure)}</p>
      </div>
    );
  }
  if (loaded === null) return <div className="editor-empty" />;
  return <NoteEditorBody note={note} pane={pane} document={loaded.document} fileHtml={loaded.html} problem={loaded.problem} />;
}

interface NoteEditorBodyProps {
  readonly note: TreeNoteNode;
  readonly pane: PaneState;
  readonly document: NoteDocument;
  /** 처음 읽은 파일 내용 그대로. 바깥 변경과 자기 쓰기를 가린다. */
  readonly fileHtml: string;
  /** 저장 형식에 맞지 않는 내용. 사용자가 고르기 전에는 읽기 전용이다 */
  /** 저장 형식에 맞지 않으면 그 이유. 읽기 전용으로 연다 */
  readonly problem: string | null;
}

function NoteEditorBody({ note, pane, document, fileHtml, problem: initialProblem }: NoteEditorBodyProps) {
  const text = editorText();
  const noteId = note.id;
  const { active, split, toolbarSlot } = pane;
  const renaming = useRef(false);
  /** article 속성(ID·만든 시각)의 출처. 바깥 내용을 불러오면 바뀐다. */
  const baseDocument = useRef(document);
  const [page, setPage] = useState(() => pageOf(document));
  const [pageView, setPageView] = useState(() => pageViewOf(document));
  const knownHtml = useRef(fileHtml);
  const [conflict, setConflict] = useState<{ readonly document: NoteDocument; readonly html: string } | null>(null);
  const conflicted = useRef(false);
  /** 저장이 "파일이 밖에서 바뀌었다" 로 돌아왔을 때. 저장 예약보다 뒤에 정의되는 상태를 써서 ref 로 둔다 */
  const foundChangedOnDisk = useRef<(html: string) => void>(() => undefined);
  const [tableMenu, setTableMenu] = useState<{ readonly x: number; readonly y: number } | null>(null);
  /** 그림(이미지·다이어그램) 우클릭 메뉴 */
  const [figureMenu, setFigureMenu] = useState<{ readonly x: number; readonly y: number; readonly figure: FigureId; readonly edited: boolean } | null>(null);
  const [listMenu, setListMenu] = useState<{ readonly x: number; readonly y: number; readonly continued: number | null } | null>(null);
  const [ruleMenu, setRuleMenu] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const [headingMenu, setHeadingMenu] = useState<{ readonly x: number; readonly y: number; readonly pos: number } | null>(null);
  const [wholeNoteMenu, setWholeNoteMenu] = useState<{ readonly x: number; readonly y: number } | null>(null);
  const [ruleColorRequest, setRuleColorRequest] = useState(0);
  const [numberingOpen, setNumberingOpen] = useState(false);
  const [readOnly, setReadOnly] = useState(initialProblem !== null);
  const [askClose, setAskClose] = useState<((choice: CloseConflictChoice) => void) | null>(null);
  /** 파일 링크 우클릭 메뉴 */
  /** 링크 우클릭 메뉴. file 은 파일 링크의 data-file */
  const [linkMenu, setLinkMenu] = useState<{ readonly x: number; readonly y: number; readonly file: string | null; readonly pos: number } | null>(null);
  /** 열기 전에 물을 파일 링크(허용 목록 밖의 종류) */
  const [riskyFile, setRiskyFile] = useState<string | null>(null);
  const [fileLinks] = useState(() => createFileLinkServices(setRiskyFile));
  const index = useTreeStore((state) => state.index);
  // 폴더 노트는 제목이 곧 그 폴더 이름이라 위치 표시는 부모 폴더까지만 보인다(같은 이름이 두 줄 보이지 않게)
  const trail = useMemo(() => {
    const full = categoryTrail(index, note.categoryPath);
    return folderOfIntro(index, note) === null ? full : full.slice(0, -1);
  }, [index, note]);

  const [linkEditing, setLinkEditing] = useState(false);
  const [noteLinks] = useState(() => createNoteLinkServices(noteId, () => setLinkEditing(true)));
  /** 고치고 있는 각주 참조의 위치 */
  const [footnoteAt, setFootnoteAt] = useState<number | null>(null);
  /** 고치고 있는 수식의 위치 */
  const [mathAt, setMathAt] = useState<number | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  useBodyZoomWheel(scrollRef);
  const sheetRef = useRef<HTMLElement>(null);
  const untitled = useWorkspaceStore((state) => state.untitledNoteId === note.id);
  /** 확대 뷰로 보고 있는 이미지 */
  const [viewing, setViewing] = useState<FigureTarget | null>(null);
  /** 크게 보고 있는 다이어그램 */
  const [viewingDiagram, setViewingDiagram] = useState<DiagramTarget | null>(null);
  /** 편집기 확장이 더블클릭에서 부른다. 편집기가 생긴 뒤에 채운다. */
  const editImageRef = useRef<(pos: number) => void>(() => undefined);
  const editDiagramRef = useRef<(pos: number) => void>(() => undefined);
  /** 다이어그램 종류 고르기 창 */
  const [pickingDiagram, setPickingDiagram] = useState(false);

  const editor = useEditor({
    extensions: editorExtensions({
      placeholder: text.bodyPlaceholder,
      interactive: true,
      noteLinks,
      fileLinks,
      editFootnote: setFootnoteAt,
      editMath: setMathAt,
      copyMarkdown,
      importImage: importImageFile,
      createCanvas,
      editImage: (pos) => editImageRef.current(pos),
      editDiagram: (pos) => editDiagramRef.current(pos),
      pickDiagramKind: () => setPickingDiagram(true),
    }),
    // Chromium 맞춤법 검사는 한국어 조사와 명령어에 밑줄을 긋는다. 개발 노트에서는 방해가 된다.
    editorProps: { attributes: { spellcheck: "false", class: "note-content" } },
    content: storedToEditorHtml(document.bodyHtml),
    editable: initialProblem === null,
    onUpdate: () => scheduler.markDirty(),
  });

  // 앱이 켜져 있는 동안 이 노트에서 펼쳐 두었던 접기 글을 다시 펼친다
  useEffect(() => keepOpenDetails(editor.view, noteId), [editor, noteId]);

  // 바꿀 때 update 를 내지 않는다(내면 고친 것으로 보고 자동 저장한다)
  useEffect(() => {
    if (editor.isEditable === readOnly) editor.setEditable(!readOnly, false);
  }, [editor, readOnly]);

  const scheduler = useMemo(
    () =>
      new AutosaveScheduler(async () => {
        const status = useSaveStatusStore.getState();
        const current = findNoteById(useTreeStore.getState().index, noteId);
        if (current === null || editor.isDestroyed) return;

        const html = composeNoteDocument(
          { ...baseDocument.current, title: current.title },
          editorToStoredHtml(editor.getHTML()),
        );
        try {
          const reply = await window.devnote.vault.saveEditedNote(current.categoryPath, current.fileName, html, knownHtml.current);
          if (reply.ok) {
            knownHtml.current = reply.html;
            status.setSaved(new Date());
          } else if ("changedOnDisk" in reply) {
            // 지워졌으면 트리가 편집기를 닫는다. 지운 사람의 뜻이라 다시 만들지 않는다
            if (reply.changedOnDisk !== null) foundChangedOnDisk.current(reply.changedOnDisk);
          } else status.setFailed(reply.violations[0]?.detail ?? editorText().validationFailed);
        } catch (cause) {
          status.setFailed(errorMessageOf(cause));
        }
      }, AUTOSAVE),
    // editor 는 이 컴포넌트가 사는 동안 바뀌지 않는다.
    [editor],
  );

  /** 창을 닫기 전. 바깥 변경과 부딪힌 상태면 사용자에게 묻는다. 최신 상태를 보도록 ref 로 둔다. */
  const prepareToClose = useRef<() => Promise<boolean>>(async () => true);

  useEffect(() => {
    useSaveStatusStore.getState().reset();
    const unregister = registerPendingSave({
      flush: () => scheduler.flush(),
      prepareToClose: () => prepareToClose.current(),
    });
    return () => {
      // 노트를 바꾸거나 닫을 때 기다리지 않고 바로 저장한다. 내용은 호출 순간 떠 간다
      void scheduler.flush().catch(() => undefined);
      unregister();
      scheduler.dispose();
    };
  }, [scheduler, noteId]);

  useOutline(editor, scrollRef, active);
  const editLink = useCallback(() => setLinkEditing(true), []);
  const openNumbering = useCallback(() => {
    if (orderedListAt(editor.state) !== null) setNumberingOpen(true);
  }, [editor]);
  useEditorCommands(editor, { editLink, openNumbering }, active);

  /** 노트 안 찾기. 열 때 고른 글자(한 줄)로 채운다 */
  const [find, setFind] = useState<{ readonly initial: string; readonly request: number; readonly replacing: boolean } | null>(null);
  // 제목 링크로 열렸으면 그 제목으로 간다. 모든 노트 검색 결과로 열렸으면 찾기 줄 없이 그 낱말을 칠하고 고른 줄로 간다.
  // 초점은 검색 결과 목록에 둔다(↑↓ 로 계속 고른다). 편집기를 누르거나 글을 고치면 칠한 것이 사라진다
  const revealRequest = useWorkspaceStore((state) => (state.reveal?.noteId === noteId ? state.reveal.request : 0));
  useEffect(() => {
    const reveal = useWorkspaceStore.getState().takeReveal(noteId);
    if (reveal === null) return;
    setFind(null);
    if (reveal.kind === "heading") {
      revealHeading(editor, scrollRef, reveal.headingId);
      return;
    }
    if (reveal.kind === "view") {
      restoreView(editor, scrollRef, reveal.view);
      return;
    }
    editor.commands.revealMatches(reveal.needles, reveal.line, reveal.occurrence);
    requestAnimationFrame(() => editor.view.dom.querySelector(".find-match.current")?.scrollIntoView({ block: "center" }));
  }, [editor, noteId, revealRequest]);
  // 뒤로·앞으로에서 되살릴 수 있게 보던 자리를 적어 둔다
  useEffect(() => {
    const container = scrollRef.current;
    if (container === null) return;
    const remember = (): void => {
      const { anchor, head } = editor.state.selection;
      rememberNoteView(noteId, { scrollTop: container.scrollTop, anchor, head });
    };
    container.addEventListener("scroll", remember, { passive: true });
    editor.on("selectionUpdate", remember);
    return () => {
      container.removeEventListener("scroll", remember);
      editor.off("selectionUpdate", remember);
    };
  }, [editor, noteId]);
  useEffect(() => {
    if (!active) return;
    const open = (replacing: boolean) => (): void => {
      const { from, to } = editor.state.selection;
      const picked = editor.state.doc.textBetween(from, to, " ");
      const initial = picked.includes("\n") || picked.length > 100 ? "" : picked;
      setFind((current) => ({ initial, request: (current?.request ?? 0) + 1, replacing }));
    };
    const stops = [
      registerCommand({ id: "note.find", title: text.findInNote, shortcut: "Ctrl+F", run: open(false) }),
      registerCommand({ id: "note.replace", title: text.replaceInNote, shortcut: "Ctrl+H", run: open(true) }),
      registerCommand({ id: "note.versions", title: text.versionHistory, run: () => useHistoryDialogs.getState().showVersions(noteId) }),
    ];
    return () => {
      for (const stop of stops) stop();
    };
  }, [editor, noteId, active]);

  // 제목 링크를 걸 때 이 노트의 제목 ID 는 편집기가 주고 저장한다(설계서 4.6절)
  useEffect(
    () =>
      registerOpenNoteHeadings(noteId, {
        headings: () => ({ headings: headingEntriesIn(editor.state.doc), readOnly }),
        assign: async (index, headingText) => {
          const entry = headingEntriesIn(editor.state.doc)[index];
          if (entry === undefined || entry.text !== headingText) return null;
          if (entry.id !== null || readOnly) return entry.id;
          const id = ensureHeadingId(editor.view, entry.pos);
          scheduler.markDirty();
          await scheduler.flush();
          return id;
        },
      }),
    [editor, noteId, readOnly, scheduler],
  );

  // article 속성(페이지 방향·AI 에게 숨기기). 열린 노트는 여기서 바꿔 자동 저장으로 쓴다
  useEffect(
    () =>
      registerOpenNote(noteId, async (name, value) => {
        if (articleAttributeOf(baseDocument.current, name) === value) return;
        baseDocument.current = withArticleAttribute(baseDocument.current, name, value);
        setPage(pageOf(baseDocument.current));
        setPageView(pageViewOf(baseDocument.current));
        scheduler.markDirty();
        await scheduler.flush();
      }),
    [noteId, scheduler],
  );

  // 페이지 방향 명령(명령 팔레트)
  useEffect(() => {
    const turn = (next: "portrait" | "landscape"): void => void setNotePage(note, next);
    const stopCommand = !active
      ? () => undefined
      : registerCommand(
          page === "landscape"
            ? { id: "note.page", title: text.toPortraitPage, run: () => turn("portrait") }
            : { id: "note.page", title: text.toLandscapePage, run: () => turn("landscape") },
        );
    return stopCommand;
  }, [note, page, active]);

  useEffect(() => setPageBreakEnabled(editor, pageView), [editor, pageView]);

  // 페이지 구분 표시 명령(명령 팔레트)
  useEffect(() => {
    if (!active) return undefined;
    return registerCommand({ id: "note.pageView", title: pageView ? text.hidePageView : text.showPageView, run: () => void setNotePageView(note, !pageView) });
  }, [note, pageView, active]);

  const imageEditing = useImageEditing(editor, noteId);
  const diagramEditing = useDiagramEditing(editor);
  const overlayOpen = imageEditing.session !== null || diagramEditing.session !== null;
  useEffect(() => {
    useWorkspaceStore.getState().setOverlayOpen(noteId, overlayOpen);
    return () => useWorkspaceStore.getState().setOverlayOpen(noteId, false);
  }, [noteId, overlayOpen]);
  editDiagramRef.current = (pos) => {
    setViewingDiagram(null);
    diagramEditing.begin(pos);
  };
  editImageRef.current = (pos) => {
    setViewing(null);
    void imageEditing.begin(pos);
  };

  // 트리가 바뀌면(노트를 지우거나 되살리면) 깨진 링크 표시를 다시 계산한다
  useEffect(() => useTreeStore.subscribe((state, previous) => state.index !== previous.index && refreshNoteLinks(editor)), [editor]);

  // 트리에서 노트를 끌어다 놓으면 그 자리에 노트 링크를 넣는다
  useEffect(
    () =>
      registerNoteDropTarget((noteIds, point) => {
        const hit = editor.view.dom.contains(window.document.elementFromPoint(point.x, point.y))
          ? editor.view.posAtCoords({ left: point.x, top: point.y })
          : null;
        if (hit === null) return false;
        const index = useTreeStore.getState().index;
        const notes = noteIds.map((id) => findNoteById(index, id)).filter((found) => found !== null);
        if (notes.length === 0) return false;
        const content = notes.flatMap((found, position) => [
          ...(position > 0 ? [{ type: "text", text: ", " }] : []),
          { type: "text", text: found.title, marks: [{ type: "link", attrs: { href: buildNoteLink(found.id as NoteId) } }] },
        ]);
        editor.chain().focus().setTextSelection(hit.pos).insertContent(content).run();
        return true;
      }),
    [editor],
  );

  /** 제목 우클릭 "링크 복사". 노트에 붙이면 제목 글자의 링크, 노트 밖에는 "제목 (n_…#h_…)" 이다(설계서 9절 "제목 링크") */
  const copyHeadingLink = async (pos: number): Promise<void> => {
    const heading = editor.state.doc.nodeAt(pos);
    const existing = heading?.attrs["id"];
    const headingId = typeof existing === "string" ? existing : readOnly ? null : ensureHeadingId(editor.view, pos);
    if (heading === null || headingId === null) {
      reportNotice({ level: "info", text: text.headingLinkFailed });
      return;
    }
    if (existing !== headingId) {
      scheduler.markDirty();
      await scheduler.flush();
    }
    const href = buildNoteLink(noteId as NoteId, headingId as HeadingId);
    const headingText = heading.textContent.replace(/\s+/g, " ").trim();
    const linkText = text.headingLinkText(noteLinks.titleOf(noteId) ?? "", headingText);
    copyLinkReference(labeledId(linkText, href.slice("note://".length)), href, linkText);
  };

  const showDocument = (next: NoteDocument): void => {
    baseDocument.current = next;
    setPage(pageOf(next));
    setPageView(pageViewOf(next));
    editor.commands.setContent(imageEditing.withRevisions(storedToEditorHtml(next.bodyHtml)), { emitUpdate: false });
    restoreOpenDetails(editor.view);
  };

  /** 밖에서 바뀐 내용을 보인다. 저장 형식에 맞지 않으면 읽기 전용으로 바꾼다 */
  const showExternal = (next: NoteDocument, html: string): void => {
    showDocument(next);
    if (documentProblem(html) !== null) setReadOnly(true);
  };

  // 버전 기록에서 되돌렸다. 다시 읽은 것도 편집 한 번이라 Ctrl+Z 로 무를 수 있다
  useNoteReload(noteId, (html, restoredImages) => {
    const next = parseNoteDocument(html);
    if (next === null) return;
    imageEditing.forget(restoredImages);
    knownHtml.current = html;
    showExternal(next, html);
  });

  /** 저장을 멈추고 바깥 내용과 내 내용 중 고르게 한다 */
  const askToChoose = (external: NoteDocument, html: string): void => {
    if (!conflicted.current) {
      conflicted.current = true;
      scheduler.suspend();
    }
    setConflict({ document: external, html });
  };

  // 저장하려 보니 파일이 밖에서 바뀌어 있었다(감시 알림이 늦었다). 내 변경은 쌓아 두고 고르게 한다
  foundChangedOnDisk.current = (html) => {
    knownHtml.current = html;
    const external = parseNoteDocument(html);
    if (external === null) {
      // 읽지 못하는 바깥 내용은 바깥 변경 알림 때처럼 알리기만 하고 내 내용으로 저장한다
      reportNotice({ level: "warn", text: editorText().externalChangeUnreadable });
      scheduler.markDirty();
      return;
    }
    askToChoose(external, html);
    scheduler.markDirty();
  };

  // 저장하지 않은 변경이 없으면 바로 다시 읽고, 있으면 저장을 멈추고 사용자에게 고르게 한다.
  useExternalNoteChange(noteId, knownHtml, (external, html) => {
    // 이름을 바꾸는 동안에는 앱이 파일을 옮기고 제목을 고쳐 쓴다. 끝나면 파일을 다시 읽어 맞춘다(rename)
    if (renaming.current) return;
    if (conflicted.current || scheduler.hasPendingChanges) {
      askToChoose(external, html);
      return;
    }
    showExternal(external, html);
    reportNotice({ level: "info", text: text.externalChangeLoaded });
  });

  const resolveConflict = (keep: "external" | "mine"): void => {
    if (conflict === null) return;
    conflicted.current = false;
    setConflict(null);
    if (keep === "external") {
      scheduler.discard();
      showExternal(conflict.document, conflict.html);
      scheduler.resume();
      return;
    }
    scheduler.resume();
    void scheduler.flush();
  };

  prepareToClose.current = async () => {
    if (!conflicted.current) {
      await scheduler.flush();
      return true;
    }
    const choice = await new Promise<CloseConflictChoice>((resolve) => setAskClose(() => resolve));
    setAskClose(null);
    if (choice === "cancel") return false;
    if (choice === "keepMine") {
      resolveConflict("mine");
      await scheduler.flush();
    }
    return true;
  };

  const rename = async (title: string): Promise<void> => {
    if (renaming.current) return;
    renaming.current = true;
    try {
      await scheduler.flush();
      // 파일 위치가 바뀌는 동안 자동 저장이 옛 위치에 쓰지 않게 멈춘다.
      scheduler.suspend();
      try {
        const index = useTreeStore.getState().index;
        const current = findNoteById(index, noteId);
        // 폴더 노트의 제목은 폴더 이름이다. 폴더 이름을 바꾸면 main 이 폴더 노트 제목도 함께 바꾼다
        const folder = current === null ? null : folderOfIntro(index, current);
        if (folder !== null) await treeActions.renameCategory(folder, title);
        else if (current !== null) await treeActions.renameNote(current, title);
        // 앱이 새 제목으로 고쳐 쓴 파일이 이 노트가 아는 내용이다. 그래야 늦게 온 파일 알림을 바깥 변경으로 보지 않는다
        const renamed = findNoteById(useTreeStore.getState().index, noteId);
        if (renamed !== null) knownHtml.current = await window.devnote.vault.readNote(renamed.categoryPath, renamed.fileName);
      } finally {
        scheduler.resume();
      }
    } catch (cause) {
      reportError(text.renameFailed, cause);
    } finally {
      renaming.current = false;
    }
  };

  /** 버튼 모양 링크의 메뉴는 누른 자리가 아니라 버튼 바로 아래에 연다 */
  const openButtonMenu = (pos: number, file: string | null): void => {
    const { node } = editor.view.domAtPos(pos + 1);
    const box = (node instanceof Element ? node : node.parentElement)?.closest("a[data-button]")?.getBoundingClientRect();
    if (box !== undefined) setLinkMenu({ x: box.left, y: box.bottom + 4, file, pos });
  };

  const linkMenuHeader = (pos: number) => {
    const value = readOnly ? null : (linkAt(editor, pos)?.button ?? null);
    return value === null ? undefined : <ButtonLookPicker editor={editor} pos={pos} value={value} />;
  };

  const linkMenuItems = (pos: number, file: string | null): readonly ContextMenuEntry[] => {
    const link = readOnly ? null : linkAt(editor, pos);
    return [
      ...(file === null ? [] : [{ label: text.revealInFolder, run: () => revealFileLink(file) }, { label: text.copyPath, run: () => copyReference(absolutePathOfLink(file)) }, MENU_SEPARATOR] as const),
      ...(link === null
        ? []
        : [
            {
              label: text.editLink,
              run: () => {
                editor.commands.setTextSelection({ from: link.from, to: link.to });
                editLink();
              },
            },
            link.button === null
              ? {
                  label: text.showAsButton,
                  run: () => {
                    setLinkButton(editor, pos, "");
                    // 바로 모양을 고르게 그 버튼의 메뉴를 연다
                    openButtonMenu(pos, file);
                  },
                }
              : { label: text.showAsText, run: () => setLinkButton(editor, pos, null) },
          ]),
    ];
  };

  return (
    <div
      className={split ? (active ? "editor-pane split active" : "editor-pane split") : "editor-pane"}
      // 누르거나 초점이 들면 작업 중인 칸이 된다. 툴바를 눌러 초점이 빠져도 그대로다
      onMouseDownCapture={() => useWorkspaceStore.getState().activate(noteId)}
      onFocusCapture={() => useWorkspaceStore.getState().activate(noteId)}
    >
      {active &&
        toolbarSlot !== null &&
        createPortal(
          <EditorToolbar editor={editor} onEditLink={() => setLinkEditing(true)} numberingOpen={numberingOpen} onNumberingOpenChange={setNumberingOpen} />,
          toolbarSlot,
        )}
      {split && (
        <button
          type="button"
          className="pane-close"
          aria-label={text.closePane}
          title={text.closePane}
          onClick={() => useWorkspaceStore.getState().closeNotes(new Set([noteId]))}
        >
          <X size={15} aria-hidden />
        </button>
      )}
      {find !== null && (
        <FindBar editor={editor} initial={find.initial} focusRequest={find.request} replacing={find.replacing} onClose={() => setFind(null)} />
      )}
      {readOnly && <UnreadableNoteBar note={note} onEdit={() => setReadOnly(false)} />}
      {conflict !== null && (
        <ExternalChangeBar onLoadExternal={() => resolveConflict("external")} onKeepMine={() => resolveConflict("mine")} />
      )}
      <div className="editor-scroll" ref={scrollRef} data-page={page === "landscape" ? "landscape" : undefined}>
        <article className="note-sheet" ref={sheetRef}>
          <ImageHoverActions editor={editor} sheetRef={sheetRef} onZoom={setViewing} onEdit={(pos) => editImageRef.current(pos)} />
          <DiagramHoverActions editor={editor} sheetRef={sheetRef} onZoom={setViewingDiagram} onEdit={(pos) => editDiagramRef.current(pos)} />
          <RuleActions editor={editor} sheetRef={sheetRef} openRequest={ruleColorRequest} readOnly={readOnly} />
          <TableSelectionBar editor={editor} sheetRef={sheetRef} readOnly={readOnly} />
          <SelectionFormatBar editor={editor} sheetRef={sheetRef} readOnly={readOnly} onEditLink={editLink} />
          <PageBoundaries editor={editor} sheetRef={sheetRef} title={note.title} orientation={page} enabled={pageView} />
          <Breadcrumb trail={trail} />
          <div className="note-title-row">
            <NoteTitle
              title={note.title}
              untitled={untitled}
              onRename={(title) => void rename(title)}
              onEnter={() => focusEditorNow(editor, "start")}
              onTitled={() => useWorkspaceStore.getState().titled()}
            />
            <FavoriteMark noteId={note.id} />
          </div>
          <EditorContent
            editor={editor}
            className="note-body"
            onContextMenu={(event) => {
              // 한국어 화면에서 노트 전체를 골랐을 때(Ctrl+A)만 티스토리용 복사 메뉴를 띄운다
              if (offersTistoryCopy(editor)) {
                event.preventDefault();
                setWholeNoteMenu({ x: event.clientX, y: event.clientY });
                return;
              }
              // 파일 링크는 표 안에서도 링크 메뉴가 먼저다(폴더에서 보기·경로 복사)
              const link = event.target instanceof Element ? event.target.closest("a[href]") : null;
              const file = link?.getAttribute("data-file") ?? null;
              const openLinkMenu = (element: Element): void => {
                event.preventDefault();
                const pos = editor.view.posAtDOM(element, 0);
                if (element.hasAttribute("data-button") && !readOnly) openButtonMenu(pos, file);
                else setLinkMenu({ x: event.clientX, y: event.clientY, file, pos });
              };
              if (link !== null && file !== null) {
                openLinkMenu(link);
                return;
              }
              const anchor = tableMenuAnchor(editor, event.nativeEvent);
              if (anchor !== null) {
                event.preventDefault();
                setTableMenu(anchor);
                return;
              }
              if (link !== null && !readOnly && editor.view.dom.contains(link)) {
                openLinkMenu(link);
                return;
              }
              // 구분선: 고르고 "선 색" 메뉴
              const rule = event.target instanceof HTMLElement && event.target.tagName === "HR" ? editor.view.posAtDOM(event.target, 0) : null;
              if (rule !== null && !readOnly) {
                event.preventDefault();
                editor.chain().focus().setNodeSelection(rule).run();
                setRuleMenu({ x: event.clientX, y: event.clientY });
                return;
              }
              const figure = figureIdAt(editor, event.target);
              if (figure !== null) {
                event.preventDefault();
                const { clientX: x, clientY: y } = event;
                // 원본 이미지 복사는 편집한 사진에만 둔다. 장면을 읽은 뒤 메뉴를 띄운다
                const edited = figure.kind === "image" ? window.devnote.vault.readScene(figure.id).then(isEditedPhoto, () => false) : Promise.resolve(false);
                void edited.then((isEdited) => setFigureMenu({ x, y, figure, edited: isEdited }));
                return;
              }
              const headingPos = headingPosAt(editor, event.target);
              if (headingPos !== null) {
                event.preventDefault();
                setHeadingMenu({ x: event.clientX, y: event.clientY, pos: headingPos });
                return;
              }
              // 번호 목록 안: 번호 매기기 메뉴. 누른 자리가 고른 범위 밖이면 커서를 그리로 옮긴다
              const hit = editor.view.posAtCoords({ left: event.clientX, top: event.clientY });
              const place = hit === null ? null : orderedListAround(editor.state.doc.resolve(hit.pos));
              if (hit === null || place === null || readOnly) return;
              event.preventDefault();
              const { from, to } = editor.state.selection;
              if (hit.pos < from || hit.pos > to) editor.commands.setTextSelection(hit.pos);
              setListMenu({ x: event.clientX, y: event.clientY, continued: place.continued });
            }}
          />
          <FootnoteList editor={editor} onEdit={setFootnoteAt} />
        </article>
        <FolderContents noteId={noteId} />
        <Backlinks noteId={noteId} />
      </div>
      {/* 우클릭 메뉴를 미리보기가 가리지 않게 한다 */}
      {linkMenu === null && <LinkPreview editor={editor} />}
      {mathAt !== null && <MathPopover key={mathAt} editor={editor} pos={mathAt} onClose={() => setMathAt(null)} />}
      {footnoteAt !== null && <FootnotePopover key={footnoteAt} editor={editor} pos={footnoteAt} onClose={() => setFootnoteAt(null)} />}
      {linkEditing && <LinkPopover editor={editor} services={noteLinks} onClose={() => setLinkEditing(false)} />}
      {tableMenu !== null && (
        <TableContextMenu editor={editor} x={tableMenu.x} y={tableMenu.y} onClose={() => setTableMenu(null)} />
      )}
      {headingMenu !== null && (
        <ContextMenu
          x={headingMenu.x}
          y={headingMenu.y}
          items={[{ label: text.copyHeadingLink, run: () => void copyHeadingLink(headingMenu.pos) }]}
          onClose={() => setHeadingMenu(null)}
        />
      )}
      {wholeNoteMenu !== null && (
        <ContextMenu x={wholeNoteMenu.x} y={wholeNoteMenu.y} items={[{ label: text.copyForTistory, run: () => copyNoteForTistory(editor) }]} onClose={() => setWholeNoteMenu(null)} />
      )}
      {figureMenu !== null && (
        <ContextMenu
          x={figureMenu.x}
          y={figureMenu.y}
          items={[
            { label: figureMenu.figure.kind === "image" ? text.copyImage : text.copyAsImage, run: () => copyFigureImage(figureMenu.figure) },
            ...(figureMenu.edited ? [{ label: text.copyOriginalImage, run: () => copyFigureImage(figureMenu.figure, "original") }] : []),
            MENU_SEPARATOR,
            {
              label: text.copyId,
              run: () => {
                const { id, caption } = figureMenu.figure;
                // 예전 노트의 다이어그램은 열 때 ID 를 받고 저장할 때 파일에 들어간다. AI 가 찾을 수 있게 바로 저장한다
                if (!readOnly && !knownHtml.current.includes(id)) {
                  scheduler.markDirty();
                  void scheduler.flush();
                }
                copyReference(labeledId(caption, id));
              },
            },
          ]}
          onClose={() => setFigureMenu(null)}
        />
      )}
      {linkMenu !== null && <ContextMenu key={`${linkMenu.x}-${linkMenu.y}`} x={linkMenu.x} y={linkMenu.y} header={linkMenuHeader(linkMenu.pos)} items={linkMenuItems(linkMenu.pos, linkMenu.file)} onClose={() => setLinkMenu(null)} />}
      {riskyFile !== null && (
        <RiskyFileDialog
          path={absolutePathOfLink(riskyFile)}
          onChoose={(choice: RiskyFileChoice) => {
            const file = riskyFile;
            setRiskyFile(null);
            if (choice === "open") openFileLink(file, true, setRiskyFile);
            else if (choice === "reveal") revealFileLink(file);
          }}
        />
      )}
      {ruleMenu !== null && (
        <ContextMenu
          x={ruleMenu.x}
          y={ruleMenu.y}
          items={[{ label: text.lineColorMenu, run: () => setRuleColorRequest((count) => count + 1) }]}
          onClose={() => setRuleMenu(null)}
        />
      )}
      {listMenu !== null && (
        <ContextMenu
          x={listMenu.x}
          y={listMenu.y}
          items={[
            ...(listMenu.continued === null ? [] : [{ label: text.continueNumbering, run: () => editor.chain().focus().continuePreviousList().run() }]),
            { label: text.setListStart, run: () => setNumberingOpen(true) },
          ]}
          onClose={() => setListMenu(null)}
        />
      )}
      {viewing !== null && <ImageViewer target={viewing} onClose={() => setViewing(null)} onEdit={(pos) => editImageRef.current(pos)} />}
      {viewingDiagram !== null && (
        <DiagramViewer target={viewingDiagram} onClose={() => setViewingDiagram(null)} onEdit={(pos) => editDiagramRef.current(pos)} />
      )}
      {imageEditing.session !== null && (
        <Suspense fallback={null}>
          <ImageEditor
          key={imageEditing.session.imageId}
          imageId={imageEditing.session.imageId}
          caption={imageEditing.session.caption}
          scene={imageEditing.session.scene}
          noteWidth={noteWidthOf(page)}
          onSave={imageEditing.save}
          onClose={imageEditing.close}
          onError={reportError}
        />
        </Suspense>
      )}
      {pickingDiagram && (
        <DiagramKindPicker
          onClose={() => {
            setPickingDiagram(false);
            focusEditorNow(editor);
          }}
          onPick={(kind) => {
            setPickingDiagram(false);
            diagramEditing.beginNew(kind.sample);
          }}
        />
      )}
      {diagramEditing.session !== null && (
        <ScreenBoundary failMessage={text.diagramEditorFailed} onFail={diagramEditing.close}>
          <Suspense fallback={<div className="diagram-editor" aria-hidden />}>
            <DiagramEditor
              source={diagramEditing.session.source}
              caption={diagramEditing.session.caption}
              onDone={diagramEditing.finish}
            />
          </Suspense>
        </ScreenBoundary>
      )}
      {askClose !== null && <CloseConflictDialog title={note.title} onChoose={askClose} />}
    </div>
  );
}

/** 제목 링크의 제목을 화면 위쪽에 보인다. 그 제목이 없으면 노트 처음을 보이고 알린다(설계서 8절 "깨진 링크") */
function revealHeading(editor: Editor, scrollRef: RefObject<HTMLDivElement | null>, headingId: string): void {
  let found: number | null = null;
  editor.state.doc.descendants((node, pos) => {
    if (found !== null) return false;
    if (node.type.name !== "heading") return true;
    if (node.attrs["id"] === headingId) found = pos;
    return false;
  });
  requestAnimationFrame(() => {
    const container = scrollRef.current;
    if (container === null) return;
    if (found === null) {
      container.scrollTo({ top: 0 });
      reportNotice({ level: "info", text: editorText().headingTargetMissing });
    } else if (scrollToHeading(editor, container, found, "instant")) flashHeading(editor, found);
  });
}

/** 뒤로·앞으로로 돌아온 노트를 떠날 때의 스크롤·커서로 되돌린다. 글이 줄었으면 끝에 맞춘다 */
function restoreView(editor: Editor, scrollRef: RefObject<HTMLDivElement | null>, view: NoteView): void {
  const size = editor.state.doc.content.size;
  try {
    const selection = TextSelection.between(editor.state.doc.resolve(Math.min(view.anchor, size)), editor.state.doc.resolve(Math.min(view.head, size)));
    editor.view.dispatch(editor.state.tr.setSelection(selection).setMeta("addToHistory", false));
  } catch {
    // 커서를 둘 수 없는 자리면 스크롤만 되살린다
  }
  requestAnimationFrame(() => scrollRef.current?.scrollTo({ top: view.scrollTop }));
}

const HEADING_FLASH_MS = 1200;

/** 링크로 온 제목에 옅은 바탕을 잠깐 띄워 어디에 왔는지 보인다 */
function flashHeading(editor: Editor, pos: number): void {
  const element = editor.view.nodeDOM(pos);
  if (!(element instanceof HTMLElement)) return;
  element.classList.remove("heading-flash");
  void element.offsetWidth;
  element.classList.add("heading-flash");
  window.setTimeout(() => element.classList.remove("heading-flash"), HEADING_FLASH_MS);
}

/** 편집기 확장이 쓰는 노트 링크 기능. 트리·작업 공간 스토어를 그때그때 읽는다. */
function createNoteLinkServices(currentNoteId: string, editLink: () => void): NoteLinkServices {
  return {
    currentNoteId,
    search: (query) =>
      searchNotes(useTreeStore.getState().index, query).map(({ note, trail }) => ({ id: note.id, title: note.title, trail })),
    exists: (noteId) => findNoteById(useTreeStore.getState().index, noteId) !== null,
    locate: (noteId) => findNoteById(useTreeStore.getState().index, noteId),
    titleOf: (noteId) => findNoteById(useTreeStore.getState().index, noteId)?.title ?? null,
    open: (href) => {
      const target = parseNoteLinkTarget(href);
      if (target === null) {
        void window.devnote.app.openExternal(href).catch((cause: unknown) => reportError(editorText().openLinkFailed, cause));
        return;
      }
      const note = findNoteById(useTreeStore.getState().index, target.noteId);
      if (note === null) {
        reportNotice({ level: "info", text: editorText().linkTargetMissing });
        return;
      }
      // 트리 밖에서 여는 길이다. 트리에서도 펼쳐 골라 둔다
      treeActions.revealAndOpenNote(note, target.headingId === null ? undefined : { kind: "heading", headingId: target.headingId });
    },
    editLink,
  };
}

/** 파일 링크를 연다. 허용 목록 밖의 종류면 askRisky 로 물을 파일을 넘긴다 */
function openFileLink(file: string, confirmed: boolean, askRisky: (file: string) => void): void {
  window.devnote.files
    .open(file, confirmed)
    .then((outcome) => {
      if (outcome === "missing") reportNotice({ level: "info", text: editorText().fileMissing });
      else if (outcome === "confirm") askRisky(file);
    })
    .catch((cause: unknown) => reportError(editorText().openFileFailed, cause));
}

function revealFileLink(file: string): void {
  window.devnote.files
    .reveal(file)
    .then((found) => {
      if (!found) reportNotice({ level: "info", text: editorText().fileMissing });
    })
    .catch((cause: unknown) => reportError(editorText().openFileFailed, cause));
}

function createFileLinkServices(askRisky: (file: string) => void): FileLinkServices {
  return { open: (file) => openFileLink(file, false, askRisky) };
}

/** 붙여넣거나 고른 이미지 파일을 Vault 에 넣는다. 실패하면 알리고 그 파일만 건너뛴다. */
async function importImageFile(file: File): Promise<ImportedImage | null> {
  try {
    return await window.devnote.vault.importImage(await toPngBytes(file));
  } catch (cause) {
    reportError(editorText().insertImageFailed, cause);
    return null;
  }
}

/** 빈 캔버스를 만든다. 실패하면 알린다. */
async function createCanvas(): Promise<ImportedImage | null> {
  try {
    return await window.devnote.vault.createCanvas();
  } catch (cause) {
    reportError(editorText().insertCanvasFailed, cause);
    return null;
  }
}

/** Ctrl+Shift+C. 마크다운을 클립보드에 쓰고, 담지 못한 것이 있으면 알린다. */
function copyMarkdown({ markdown, losses }: MarkdownResult): void {
  void navigator.clipboard
    .writeText(markdown)
    .then(() => reportNotice({ level: "info", text: editorText().copiedAsMarkdown(losses) }))
    .catch((cause: unknown) => reportError(editorText().copyFailed, cause));
}
