import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { drawWaveDrom } from "./diagram-render.js";
import type { TimingText } from "./fields/timing-texts.js";
import { diagramEditorText } from "./messages/index.js";

/**
 * 편집 화면의 WaveDrom 그림. 화면 폭에 맞게 키운다(원래 크기의 2배까지).
 * 코드를 고치는 동안 읽지 못하는 코드가 되면 마지막으로 그린 그림을 두고 아래에 까닭을 보인다.
 * 레지스터: 비트 칸을 누르면 그 필드를 고르고, 끌면 그 자리에 필드를 만들고, 더블클릭하면 이름을 고친다.
 * 고른 필드의 창(panel)은 그 필드 바로 아래(모자라면 위)에 띄운다.
 * 타이밍: 신호 이름과 데이터 칸 글자를 더블클릭하면 그 자리에서 고친다(onTimingText 를 줄 때).
 */

const MAX_SCALE = 2;
const PANEL_GAP = 8;

interface Props {
  readonly code: string;
  readonly register: boolean;
  readonly selected: number | null;
  /** part "access": 필드 아래 접근 글자를 눌렀다 */
  readonly onSelect: (index: number | null, part?: "access") => void;
  readonly onCreate?: (lsb: number, msb: number) => void;
  readonly onDoubleClick?: (index: number, bit: number) => void;
  readonly panel?: ReactNode;
  /** 그림 바로 위 도구 줄 */
  readonly toolbar?: ReactNode;
  /** 타이밍: 이름·데이터 글자를 고쳤다. 없으면 더블클릭해도 고치지 않는다 */
  readonly onTimingText?: (target: TimingText, text: string) => void;
}

interface TextEdit {
  readonly target: TimingText;
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
  readonly fontSize: number;
}

/** 더블클릭한 그림 글자가 가리키는 타이밍 글자. 신호 이름은 줄의 info 글자, 데이터는 그 줄 파형 안 글자의 차례 */
function timingTextOf(element: Element | null): { readonly target: TimingText; readonly text: SVGTextElement } | null {
  const text = element?.closest<SVGTextElement>("text") ?? null;
  if (text === null) return null;
  const draw = text.closest<SVGGElement>('g[id*="wavelane_draw_"]');
  if (draw !== null) {
    const lane = Number(/wavelane_draw_(\d+)_\d+$/.exec(draw.id)?.[1]);
    const index = Array.from(draw.querySelectorAll(":scope > text")).indexOf(text);
    return Number.isInteger(lane) && index >= 0 ? { target: { kind: "data", lane, index }, text } : null;
  }
  // 신호 이름은 줄 묶음(wavelane_N) 바로 아래 글자다(클래스 이름은 그림마다 앞머리가 붙어 쓰지 않는다)
  const group = text.parentElement;
  const lane = Number(/wavelane_(\d+)_\d+$/.exec(group?.id ?? "")?.[1]);
  return Number.isInteger(lane) ? { target: { kind: "name", lane, index: 0 }, text } : null;
}

function bitOf(element: Element | null): SVGRectElement | null {
  return element?.closest<SVGRectElement>("rect.register-bit") ?? null;
}

export function WaveDromPreview({ code, register, selected, onSelect, onCreate, onDoubleClick, panel, toolbar, onTimingText }: Props) {
  const drawn = useMemo(() => drawWaveDrom(code, register), [code, register]);
  const lastGood = useRef<string>("");
  if (drawn.ok) lastGood.current = drawn.svg;
  const previewRef = useRef<HTMLDivElement>(null);
  const pictureRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [panelAt, setPanelAt] = useState<{ readonly left: number; readonly top: number } | null>(null);
  const [textEdit, setTextEdit] = useState<TextEdit | null>(null);

  useEffect(() => {
    const preview = previewRef.current;
    if (preview === null) return;
    const observer = new ResizeObserver(() => setRoom({ width: preview.clientWidth, height: preview.clientHeight }));
    observer.observe(preview);
    return () => observer.disconnect();
  }, []);

  // 그림 크기: 남는 자리에 맞추되 원래 크기의 2배를 넘지 않는다
  useLayoutEffect(() => {
    const svg = pictureRef.current?.querySelector("svg");
    if (svg === null || svg === undefined) return;
    const viewBox = svg.viewBox.baseVal;
    if (viewBox.width === 0 || room.width === 0) return;
    const scale = Math.max(0.5, Math.min(MAX_SCALE, (room.width - 64) / viewBox.width, (room.height - 96) / viewBox.height));
    svg.style.width = `${Math.round(viewBox.width * scale)}px`;
    svg.style.height = "auto";
  });

  // 고른 필드 테두리와 그 옆의 창 자리
  useLayoutEffect(() => {
    const picture = pictureRef.current;
    const preview = previewRef.current;
    if (picture === null || preview === null) return;
    for (const outline of Array.from(picture.querySelectorAll<SVGRectElement>("rect.register-field"))) {
      outline.classList.toggle("is-selected", Number(outline.dataset["fieldIndex"]) === selected);
    }
    const bits = selected === null ? [] : Array.from(picture.querySelectorAll<SVGRectElement>(`rect.register-bit[data-field-index="${selected}"]`));
    const panelBox = panelRef.current?.getBoundingClientRect();
    if (bits.length === 0 || panelBox === undefined) {
      return;
    }
    const area = preview.getBoundingClientRect();
    const boxes = bits.map((bit) => bit.getBoundingClientRect());
    const left = Math.min(...boxes.map((box) => box.left)) - area.left;
    const right = Math.max(...boxes.map((box) => box.right)) - area.left;
    const top = Math.min(...boxes.map((box) => box.top)) - area.top;
    const bottom = Math.max(...boxes.map((box) => box.bottom)) - area.top;
    // 필드 바로 아래(아래 줄은 잠시 가린다). 모자라면 필드 위
    const x = Math.max(PANEL_GAP, Math.min((left + right) / 2 - panelBox.width / 2, area.width - panelBox.width - PANEL_GAP));
    const below = bottom + PANEL_GAP + panelBox.height <= area.height;
    const y = below ? bottom + PANEL_GAP : Math.max(PANEL_GAP, top - PANEL_GAP - panelBox.height);
    if (panelAt === null || Math.abs(panelAt.left - x) > 0.5 || Math.abs(panelAt.top - y) > 0.5) setPanelAt({ left: x, top: y });
  });

  /** 누른 비트에서 끈 비트까지 칠한다. 있던 필드는 덮어쓴다 */
  const paintDrag = (from: number, to: number | null): void => {
    const low = to === null ? Infinity : Math.min(from, to);
    const high = to === null ? -Infinity : Math.max(from, to);
    const rects = Array.from(pictureRef.current?.querySelectorAll<SVGRectElement>("rect.register-bit") ?? []);
    const inRange = rects.filter((rect) => {
      const bit = Number(rect.dataset["bit"]);
      return bit >= low && bit <= high;
    });
    for (const rect of rects) rect.classList.toggle("is-dragged", inRange.includes(rect));
  };

  /** 누른 자리가 그 필드 칸 아래(접근 글자 줄)인가 */
  const onAccessRow = (index: number, x: number, y: number): boolean =>
    Array.from(pictureRef.current?.querySelectorAll<SVGRectElement>(`rect.register-field[data-field-index="${index}"]`) ?? [])
      .map((outline) => outline.getBoundingClientRect())
      .some((box) => x >= box.left && x <= box.right && y > box.bottom && y < box.bottom + box.height);

  const startDrag = (start: SVGRectElement, x: number, y: number): void => {
    const from = Number(start.dataset["bit"]);
    let to = from;
    // 끄는 동안 필드 창이 아래 줄을 가리지 않게 숨긴다
    previewRef.current?.classList.add("is-dragging");
    const onMove = (move: MouseEvent): void => {
      const hit = bitOf(document.elementFromPoint(move.clientX, move.clientY));
      if (hit === null || !pictureRef.current?.contains(hit)) return;
      to = Number(hit.dataset["bit"]);
      if (to !== from) paintDrag(from, to);
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener(
      "mouseup",
      () => {
        window.removeEventListener("mousemove", onMove);
        previewRef.current?.classList.remove("is-dragging");
        if (to === from) {
          const index = Number(start.dataset["fieldIndex"]);
          onSelect(index, onAccessRow(index, x, y) ? "access" : undefined);
          return;
        }
        paintDrag(from, null);
        onCreate?.(Math.min(from, to), Math.max(from, to));
      },
      { once: true },
    );
  };

  const text = diagramEditorText();
  return (
    <div
      ref={previewRef}
      className="wavedrom-preview"
      onMouseDown={(event) => {
        // 빈 곳을 누르면 Esc 처럼 고른 필드를 푼다. 도구 줄·필드 창은 제 일을 한다
        if (event.button !== 0 || !(event.target instanceof Element)) return;
        if (event.target.closest(".wavedrom-toolbar, .wavedrom-field-anchor") !== null) return;
        const hit = bitOf(event.target);
        if (hit !== null) {
          startDrag(hit, event.clientX, event.clientY);
          return;
        }
        // 창을 닫기 전에 치던 칸을 넣는다(칸을 떠날 때 넣기). 닫은 뒤에는 칸이 없어 친 글이 버려진다
        const typing = document.activeElement;
        if (typing instanceof HTMLElement && panelRef.current?.contains(typing) === true) typing.blur();
        onSelect(null);
      }}
      onDoubleClick={(event) => {
        if (onTimingText === undefined || !(event.target instanceof Element)) return;
        const hit = timingTextOf(event.target);
        const area = previewRef.current?.getBoundingClientRect();
        if (hit === null || area === undefined) return;
        const box = hit.text.getBoundingClientRect();
        const fontSize = parseFloat(getComputedStyle(hit.text).fontSize) * (box.height / Math.max(1, hit.text.getBBox().height));
        const width = Math.max(box.width + 24, 64);
        setTextEdit({ target: hit.target, left: box.left + box.width / 2 - width / 2 - area.left, top: box.top - area.top - 2, width, height: box.height + 4, fontSize });
      }}
    >
      <div className="wavedrom-figure">
      {toolbar}
      <div
        ref={pictureRef}
        className="wavedrom-picture"
        dangerouslySetInnerHTML={{ __html: lastGood.current }}
        onDoubleClick={(event) => {
          const hit = bitOf(event.target instanceof Element ? event.target : null);
          if (hit !== null) onDoubleClick?.(Number(hit.dataset["fieldIndex"]), Number(hit.dataset["bit"]));
        }}
      />
      </div>
      {!drawn.ok && (
        <div className="wavedrom-error" role="alert">
          <strong>{text.cannotDraw}</strong>
          <span>{drawn.error}</span>
        </div>
      )}
      {textEdit !== null && (
        <TimingTextInput
          key={`${textEdit.target.kind}:${textEdit.target.lane}:${textEdit.target.index}`}
          edit={textEdit}
          initial={timingTextValue(pictureRef.current, textEdit.target)}
          onDone={(value) => {
            setTextEdit(null);
            if (value !== null) onTimingText?.(textEdit.target, value);
          }}
        />
      )}
      {panel !== undefined && panel !== null && (
        <div ref={panelRef} className="wavedrom-field-anchor" style={panelAt === null ? { left: -10000, top: 0 } : { left: panelAt.left, top: panelAt.top }}>
          {panel}
        </div>
      )}
    </div>
  );
}

/** 그림에서 읽은 지금 글자 */
function timingTextValue(picture: HTMLElement | null, target: TimingText): string {
  const lane = Array.from(picture?.querySelectorAll<SVGGElement>(target.kind === "data" ? 'g[id*="wavelane_draw_"]' : 'g[id*="wavelane_"]:not([id*="draw"])') ?? []).find((group) =>
    new RegExp(`wavelane_${target.kind === "data" ? "draw_" : ""}${target.lane}_\\d+$`).test(group.id),
  );
  const texts = Array.from(lane?.querySelectorAll(":scope > text") ?? []);
  return (target.kind === "data" ? texts[target.index] : texts[0])?.textContent ?? "";
}

/** 그림 글자 자리에 뜨는 입력 칸. Enter·칸 떠나기로 넣고 Esc 로 버린다(편집 화면을 닫지 않게 막는다) */
function TimingTextInput({ edit, initial, onDone }: { readonly edit: TextEdit; readonly initial: string; readonly onDone: (value: string | null) => void }) {
  const [value, setValue] = useState(initial);
  const done = useRef(false);
  const finish = (result: string | null): void => {
    if (done.current) return;
    done.current = true;
    onDone(result === null || result === initial ? null : result);
  };
  return (
    <input
      className="wavedrom-text-edit"
      aria-label={diagramEditorText().editText}
      style={{ left: edit.left, top: edit.top, width: edit.width, height: edit.height, fontSize: edit.fontSize }}
      value={value}
      spellCheck={false}
      autoFocus
      onFocus={(event) => event.currentTarget.select()}
      onChange={(event) => setValue(event.target.value)}
      onMouseDown={(event) => event.stopPropagation()}
      onBlur={() => finish(value)}
      onKeyDown={(event) => {
        if (event.nativeEvent.isComposing) return;
        if (event.key === "Enter") {
          event.preventDefault();
          finish(value);
        } else if (event.key === "Escape") {
          event.preventDefault();
          event.stopPropagation();
          finish(null);
        }
      }}
    />
  );
}
