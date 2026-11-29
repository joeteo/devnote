import { visibleArea, type Point, type Scene, type SceneRect, type Shape, type TextShape } from "@shared/scene/index.js";

/**
 * 장면 그리기. 편집 화면과 합성 결과(composite.png)가 이 함수 하나를 쓴다. 보이는 대로 저장된다.
 * 좌표는 원본 이미지 기준이고, 보이는 범위(자르기)의 왼쪽 위가 캔버스 원점이다.
 */

export const TEXT_FONT_FAMILY = '"Pretendard Variable", Pretendard, "Noto Sans KR", sans-serif';

export interface DrawOptions {
  /** 그릴 범위. 기본은 장면의 보이는 범위(자르기). */
  readonly area?: SceneRect;
  /** 원본 1px 이 캔버스 몇 px 인가. 합성은 1. */
  readonly scale?: number;
}

/** 캔버스를 범위 × 배율 크기로 맞추고 장면을 그린다. */
export function drawScene(canvas: HTMLCanvasElement | OffscreenCanvas, image: CanvasImageSource, scene: Scene, options: DrawOptions = {}): void {
  const area = options.area ?? visibleArea(scene);
  const scale = options.scale ?? 1;
  canvas.width = Math.max(1, Math.round(area.w * scale));
  canvas.height = Math.max(1, Math.round(area.h * scale));
  const context = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (context === null) return;
  context.setTransform(scale, 0, 0, scale, -area.x * scale, -area.y * scale);
  context.imageSmoothingQuality = "high";
  context.drawImage(image, 0, 0);
  for (const shape of scene.shapes) drawShape(context, shape, scale);
}

function withAlpha(context: CanvasRenderingContext2D, alpha: number, draw: () => void): void {
  context.save();
  context.globalAlpha = alpha;
  draw();
  context.restore();
}

export function drawShape(context: CanvasRenderingContext2D, shape: Shape, scale: number): void {
  context.lineCap = "round";
  context.lineJoin = "round";
  switch (shape.type) {
    case "rect":
      if (shape.fill !== null) withAlpha(context, shape.fillOpacity ?? 1, () => {
        context.fillStyle = shape.fill as string;
        context.fillRect(shape.x, shape.y, shape.w, shape.h);
      });
      if (shape.stroke !== null) {
        context.strokeStyle = shape.stroke;
        context.lineWidth = shape.width;
        context.strokeRect(shape.x, shape.y, shape.w, shape.h);
      }
      return;
    case "ellipse":
      context.beginPath();
      context.ellipse(shape.cx, shape.cy, shape.rx, shape.ry, 0, 0, Math.PI * 2);
      if (shape.fill !== null) withAlpha(context, shape.fillOpacity ?? 1, () => {
        context.fillStyle = shape.fill as string;
        context.fill();
      });
      if (shape.stroke !== null) {
        context.strokeStyle = shape.stroke;
        context.lineWidth = shape.width;
        context.stroke();
      }
      return;
    case "line":
      strokePath(context, shape.points, shape.stroke, shape.width, false);
      return;
    case "pen":
      strokePath(context, shape.points, shape.stroke, shape.width, true);
      return;
    case "arrow":
      drawArrow(context, shape.points, shape.stroke, shape.width);
      return;
    case "highlight":
      withAlpha(context, shape.opacity, () => {
        context.fillStyle = shape.fill;
        context.fillRect(shape.x, shape.y, shape.w, shape.h);
      });
      return;
    case "text":
      drawText(context, shape);
      return;
    case "counter":
      context.beginPath();
      context.arc(shape.cx, shape.cy, shape.size, 0, Math.PI * 2);
      context.fillStyle = shape.fill;
      context.fill();
      context.fillStyle = shape.textColor;
      context.font = `700 ${shape.size * 1.15}px ${TEXT_FONT_FAMILY}`;
      context.textAlign = "center";
      context.textBaseline = "middle";
      context.fillText(String(shape.value), shape.cx, shape.cy + shape.size * 0.06);
      return;
    case "mosaic":
      pixelate(context, shape, shape.block, scale);
      return;
    case "blur":
      blurRegion(context, shape, shape.radius, scale);
      return;
  }
}

function strokePath(context: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number, smooth: boolean): void {
  const [first, ...rest] = points;
  if (first === undefined) return;
  context.beginPath();
  context.moveTo(first[0], first[1]);
  if (smooth && rest.length > 1) {
    // 점 사이 가운데를 지나는 곡선. 마우스가 찍은 점의 각이 보이지 않는다
    for (let index = 0; index < rest.length - 1; index += 1) {
      const [x, y] = rest[index] as Point;
      const [nextX, nextY] = rest[index + 1] as Point;
      context.quadraticCurveTo(x, y, (x + nextX) / 2, (y + nextY) / 2);
    }
    const last = rest[rest.length - 1] as Point;
    context.lineTo(last[0], last[1]);
  } else {
    for (const [x, y] of rest) context.lineTo(x, y);
  }
  context.strokeStyle = color;
  context.lineWidth = width;
  context.stroke();
}

/** 화살촉 크기. 굵기에 비례하되 가는 선에서도 촉이 보이게 바닥을 둔다. */
export function arrowHeadLength(width: number): number {
  return Math.max(12, width * 4.2);
}

function drawArrow(context: CanvasRenderingContext2D, points: readonly Point[], color: string, width: number): void {
  const start = points[0];
  const end = points[points.length - 1];
  if (start === undefined || end === undefined) return;
  const angle = Math.atan2(end[1] - start[1], end[0] - start[0]);
  const head = Math.min(arrowHeadLength(width), Math.hypot(end[0] - start[0], end[1] - start[1]));
  const spread = Math.PI / 7;
  // 촉 끝을 넘어 선이 삐져나오지 않게 몸통을 촉 안쪽에서 멈춘다
  const shaftEnd: Point = [end[0] - Math.cos(angle) * head * 0.6, end[1] - Math.sin(angle) * head * 0.6];
  strokePath(context, [start, shaftEnd], color, width, false);
  context.beginPath();
  context.moveTo(end[0], end[1]);
  context.lineTo(end[0] - head * Math.cos(angle - spread), end[1] - head * Math.sin(angle - spread));
  context.lineTo(end[0] - head * Math.cos(angle + spread), end[1] - head * Math.sin(angle + spread));
  context.closePath();
  context.fillStyle = color;
  context.strokeStyle = color;
  context.lineWidth = Math.max(1, width * 0.5);
  context.fill();
  context.stroke();
}

/** 글자 배경의 안쪽 여백과 모서리. 크기에 맞춰 자동이다(설계서 5.4). */
export function textBox(context: CanvasRenderingContext2D, shape: TextShape): SceneRect {
  context.font = `600 ${shape.size}px ${TEXT_FONT_FAMILY}`;
  const lines = shape.text.split("\n");
  const width = Math.max(...lines.map((line) => context.measureText(line).width));
  const padding = shape.background === null ? 0 : shape.size * 0.4;
  return { x: shape.x - padding, y: shape.y - padding, w: width + padding * 2, h: lines.length * shape.size * 1.3 + padding * 2 };
}

function drawText(context: CanvasRenderingContext2D, shape: TextShape): void {
  const box = textBox(context, shape);
  if (shape.background !== null) withAlpha(context, shape.backgroundOpacity ?? 1, () => {
    context.fillStyle = shape.background as string;
    context.beginPath();
    context.roundRect(box.x, box.y, box.w, box.h, shape.size * 0.3);
    context.fill();
  });
  context.fillStyle = shape.color;
  context.textAlign = "left";
  context.textBaseline = "top";
  shape.text.split("\n").forEach((line, index) => context.fillText(line, shape.x, shape.y + index * shape.size * 1.3 + shape.size * 0.12));
}

/** 그려진 픽셀에서 영역의 캔버스 좌표. 밖으로 나간 부분은 자른다. */
function pixelRegion(context: CanvasRenderingContext2D, rect: SceneRect): { x: number; y: number; w: number; h: number } | null {
  const transform = context.getTransform();
  const x = Math.max(0, Math.floor(rect.x * transform.a + transform.e));
  const y = Math.max(0, Math.floor(rect.y * transform.d + transform.f));
  const right = Math.min(context.canvas.width, Math.ceil((rect.x + rect.w) * transform.a + transform.e));
  const bottom = Math.min(context.canvas.height, Math.ceil((rect.y + rect.h) * transform.d + transform.f));
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}

/** 블록 평균. 아래 그려진 픽셀을 실제로 바꾼다. */
function pixelate(context: CanvasRenderingContext2D, rect: SceneRect, block: number, scale: number): void {
  const region = pixelRegion(context, rect);
  if (region === null) return;
  const size = Math.max(1, Math.round(block * scale));
  const data = context.getImageData(region.x, region.y, region.w, region.h);
  const pixels = data.data;
  for (let top = 0; top < region.h; top += size) {
    for (let left = 0; left < region.w; left += size) {
      const bottom = Math.min(top + size, region.h);
      const right = Math.min(left + size, region.w);
      const sum = [0, 0, 0, 0];
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) {
          const offset = (row * region.w + column) * 4;
          for (let channel = 0; channel < 4; channel += 1) sum[channel] = (sum[channel] ?? 0) + (pixels[offset + channel] ?? 0);
        }
      }
      const count = (bottom - top) * (right - left);
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) {
          const offset = (row * region.w + column) * 4;
          for (let channel = 0; channel < 4; channel += 1) pixels[offset + channel] = Math.round((sum[channel] ?? 0) / count);
        }
      }
    }
  }
  context.putImageData(data, region.x, region.y);
}

/** 가우시안 블러. 영역 바깥 픽셀까지 끌어와 흐리게 한 뒤 영역 안에만 덮는다. */
function blurRegion(context: CanvasRenderingContext2D, rect: SceneRect, radius: number, scale: number): void {
  const region = pixelRegion(context, rect);
  if (region === null) return;
  const pad = Math.ceil(radius * scale * 2);
  const source = context.canvas;
  const sx = Math.max(0, region.x - pad);
  const sy = Math.max(0, region.y - pad);
  const sw = Math.min(source.width, region.x + region.w + pad) - sx;
  const sh = Math.min(source.height, region.y + region.h + pad) - sy;
  const scratch = new OffscreenCanvas(sw, sh);
  const scratchContext = scratch.getContext("2d");
  if (scratchContext === null) return;
  scratchContext.filter = `blur(${radius * scale}px)`;
  scratchContext.drawImage(source, sx, sy, sw, sh, 0, 0, sw, sh);
  context.save();
  context.setTransform(1, 0, 0, 1, 0, 0);
  context.beginPath();
  context.rect(region.x, region.y, region.w, region.h);
  context.clip();
  context.drawImage(scratch, sx, sy);
  context.restore();
}
