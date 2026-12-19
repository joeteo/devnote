import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { drawWaveDrom } from "./diagram-render.js";
import { cycleValues } from "./fields/timing-waves.js";
import { diagramEditorText } from "./messages/index.js";

/**
 * 편집 화면의 WaveDrom 그림. 화면 폭에 맞게 키운다(원래 크기의 2배까지).
 * 코드를 고치는 동안 읽지 못하는 코드가 되면 마지막으로 그린 그림을 두고 아래에 까닭을 보인다.
 * 레지스터: 비트 칸을 누르면 그 필드를 고르고, 끌면 그 자리에 필드를 만들고, 더블클릭하면 이름을 고친다.
 * 고른 필드의 창(panel)은 그 필드 바로 아래(모자라면 위)에 띄운다.
 * 타이밍: 고칠 수 있는 신호(timingWaves)의 칸을 누르면 0·1 을 바꾸고, 끌면 끈 칸을 같은 값으로 칠한다.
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
  /** 타이밍: 그림에서 칠할 수 있는 신호. 줄 번호 → wave */
  readonly timingWaves?: ReadonlyMap<number, string>;
  readonly onPaint?: (lane: number, from: number, to: number, value: "0" | "1") => void;
}

interface PaintBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

function bitOf(element: Element | null): SVGRectElement | null {
  return element?.closest<SVGRectElement>("rect.register-bit") ?? null;
}

export function WaveDromPreview({ code, register, selected, onSelect, onCreate, onDoubleClick, panel, toolbar, timingWaves, onPaint }: Props) {
  const drawn = useMemo(() => drawWaveDrom(code, register), [code, register]);
  const lastGood = useRef<string>("");
  if (drawn.ok) lastGood.current = drawn.svg;
  const previewRef = useRef<HTMLDivElement>(null);
  const pictureRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);
  const [room, setRoom] = useState({ width: 0, height: 0 });
  const [panelAt, setPanelAt] = useState<{ readonly left: number; readonly top: number } | null>(null);
  const [paintBox, setPaintBox] = useState<PaintBox | null>(null);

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

  /** 칸 경계(화면 x). WaveDrom 이 칸마다 긋는 눈금선으로 읽어 hscale 과 상관없다 */
  const cycleEdges = (): number[] =>
    [...new Set(Array.from(pictureRef.current?.querySelectorAll<SVGLineElement>('line[id*="gmark_"]') ?? []).map((line) => line.getBoundingClientRect().left))].sort((a, b) => a - b);

  /** 화면 자리의 타이밍 신호 줄과 칸. 칠할 수 없는 자리면 null. lane 을 주면 그 줄 안에서 가로만 본다 */
  const timingHit = (x: number, y: number, lane?: number): { readonly lane: number; readonly cycle: number; readonly box: DOMRect } | null => {
    if (timingWaves === undefined || timingWaves.size === 0) return null;
    const edges = cycleEdges();
    for (const group of Array.from(pictureRef.current?.querySelectorAll<SVGGElement>('g[id*="wavelane_draw_"]') ?? [])) {
      const at = Number(/wavelane_draw_(\d+)_\d+$/.exec(group.id)?.[1]);
      const wave = timingWaves.get(at);
      if (wave === undefined || (lane !== undefined && at !== lane)) continue;
      const box = group.getBoundingClientRect();
      if (lane === undefined && (y < box.top - 4 || y > box.bottom + 4)) continue;
      const cycle = edges.findIndex((edge, index) => index + 1 < edges.length && x >= edge && x < edges[index + 1]!);
      const clamped = lane === undefined ? cycle : x < edges[0]! ? 0 : cycle < 0 ? cycleValues(wave).length - 1 : cycle;
      if (clamped < 0 || clamped >= cycleValues(wave).length) return null;
      return { lane: at, cycle: clamped, box };
    }
    return null;
  };

  const startPaint = (first: { readonly lane: number; readonly cycle: number }): void => {
    const wave = timingWaves?.get(first.lane) ?? "";
    const value = cycleValues(wave)[first.cycle] === "1" ? "0" : "1";
    let to = first.cycle;
    const show = (): void => {
      const preview = previewRef.current?.getBoundingClientRect();
      const edges = cycleEdges();
      const hit = timingHit(edges[Math.min(first.cycle, to)]! + 1, 0, first.lane);
      if (preview === undefined || hit === null) return;
      const left = edges[Math.min(first.cycle, to)]!;
      const right = edges[Math.max(first.cycle, to) + 1] ?? left;
      setPaintBox({ left: left - preview.left, top: hit.box.top - preview.top - 3, width: right - left, height: hit.box.height + 6 });
    };
    show();
    const onMove = (move: MouseEvent): void => {
      const hit = timingHit(move.clientX, move.clientY, first.lane);
      if (hit === null || hit.cycle === to) return;
      to = hit.cycle;
      show();
    };
    window.addEventListener("mousemove", onMove);
    window.addEventListener(
      "mouseup",
      () => {
        window.removeEventListener("mousemove", onMove);
        setPaintBox(null);
        onPaint?.(first.lane, first.cycle, to, value);
      },
      { once: true },
    );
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
        const timing = timingHit(event.clientX, event.clientY);
        if (timing !== null) {
          event.preventDefault();
          startPaint(timing);
          return;
        }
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
      onMouseMove={(event) => {
        if (timingWaves === undefined || timingWaves.size === 0 || event.buttons !== 0) return;
        event.currentTarget.style.cursor = timingHit(event.clientX, event.clientY) === null ? "" : "pointer";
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
      {paintBox !== null && <div className="wavedrom-paint" style={paintBox} />}
      {panel !== undefined && panel !== null && (
        <div ref={panelRef} className="wavedrom-field-anchor" style={panelAt === null ? { left: -10000, top: 0 } : { left: panelAt.left, top: panelAt.top }}>
          {panel}
        </div>
      )}
    </div>
  );
}
