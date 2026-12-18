import type { SceneElement } from "@shared/scene/index.js";
import { imageEditorText } from "./messages/index.js";

/**
 * 가리기(설계서 5.4). 모자이크·블러는 캡처 픽셀을 실제로 바꾼다. 그 위의 표시는 뭉개지 않는다.
 * 스포트라이트는 영역 밖의 캡처를 희뿌옇게 한다(넣은 그림·표시는 그대로).
 * 영역은 customData.devnote 가 "mosaic"·"blur"·"spotlight" 인 사각형 요소이고, 세기는 customData.strength 다
 * (모자이크·블러는 원본 px, 스포트라이트는 옅게 하는 정도 %).
 */

export interface EffectRegion {
  readonly kind: "mosaic" | "blur" | "spotlight";
  readonly x: number;
  readonly y: number;
  readonly w: number;
  readonly h: number;
  readonly strength: number;
}

export function roleOf(element: SceneElement | { readonly customData?: unknown }): string | null {
  const data = (element as { readonly customData?: { readonly devnote?: unknown } }).customData;
  return typeof data?.devnote === "string" ? data.devnote : null;
}

export function isEffect(element: SceneElement): boolean {
  const role = roleOf(element);
  return role === "mosaic" || role === "blur" || role === "spotlight";
}

export function effectRegions(elements: readonly SceneElement[]): EffectRegion[] {
  return elements.flatMap((element) => {
    if (element["isDeleted"] === true) return [];
    const role = roleOf(element);
    if (role !== "mosaic" && role !== "blur" && role !== "spotlight") return [];
    const x = element["x"] as number;
    const y = element["y"] as number;
    const width = (element["width"] as number | undefined) ?? 0;
    const height = (element["height"] as number | undefined) ?? 0;
    const strength = ((element["customData"] as { strength?: number } | undefined)?.strength ?? 12) as number;
    // 끄는 방향에 따라 폭이 음수일 수 있다
    return [{ kind: role, x: Math.min(x, x + width), y: Math.min(y, y + height), w: Math.abs(width), h: Math.abs(height), strength }];
  });
}

/** 같은 영역들이면 같은 문자열. 다시 굽을지 정할 때 쓴다 */
export function effectsKey(regions: readonly EffectRegion[]): string {
  return regions.map((region) => [region.kind, region.x, region.y, region.w, region.h, region.strength].map((value) => (typeof value === "number" ? Math.round(value) : value)).join(",")).join(";");
}

type Context = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function clamp(region: EffectRegion, width: number, height: number): { x: number; y: number; w: number; h: number } | null {
  const x = Math.max(0, Math.floor(region.x));
  const y = Math.max(0, Math.floor(region.y));
  const right = Math.min(width, Math.ceil(region.x + region.w));
  const bottom = Math.min(height, Math.ceil(region.y + region.h));
  return right > x && bottom > y ? { x, y, w: right - x, h: bottom - y } : null;
}

/** 블록 평균 */
function pixelate(context: Context, region: EffectRegion, width: number, height: number): void {
  const area = clamp(region, width, height);
  if (area === null) return;
  const size = Math.max(1, Math.round(region.strength));
  const data = context.getImageData(area.x, area.y, area.w, area.h);
  const pixels = data.data;
  for (let top = 0; top < area.h; top += size) {
    for (let left = 0; left < area.w; left += size) {
      const bottom = Math.min(top + size, area.h);
      const right = Math.min(left + size, area.w);
      const sum = [0, 0, 0, 0];
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) {
          const offset = (row * area.w + column) * 4;
          for (let channel = 0; channel < 4; channel += 1) sum[channel] = (sum[channel] ?? 0) + (pixels[offset + channel] ?? 0);
        }
      }
      const count = (bottom - top) * (right - left);
      for (let row = top; row < bottom; row += 1) {
        for (let column = left; column < right; column += 1) {
          const offset = (row * area.w + column) * 4;
          for (let channel = 0; channel < 4; channel += 1) pixels[offset + channel] = Math.round((sum[channel] ?? 0) / count);
        }
      }
    }
  }
  context.putImageData(data, area.x, area.y);
}

/** 가우시안 블러. 영역 바깥 픽셀까지 끌어와 흐리게 한 뒤 영역 안에만 덮는다 */
function blur(context: Context, canvas: OffscreenCanvas, region: EffectRegion): void {
  const area = clamp(region, canvas.width, canvas.height);
  if (area === null) return;
  const pad = Math.ceil(region.strength * 2);
  const sx = Math.max(0, area.x - pad);
  const sy = Math.max(0, area.y - pad);
  const sw = Math.min(canvas.width, area.x + area.w + pad) - sx;
  const sh = Math.min(canvas.height, area.y + area.h + pad) - sy;
  const scratch = new OffscreenCanvas(sw, sh);
  const scratchContext = scratch.getContext("2d");
  if (scratchContext === null) return;
  scratchContext.filter = `blur(${region.strength}px)`;
  scratchContext.drawImage(canvas, sx, sy, sw, sh, 0, 0, sw, sh);
  context.save();
  context.beginPath();
  context.rect(area.x, area.y, area.w, area.h);
  context.clip();
  context.drawImage(scratch, sx, sy);
  context.restore();
}

/** 스포트라이트: 영역 밖을 채도를 낮추고 흰색을 섞어 옅게 한다. 여럿이면 모두 밝게 남기고 정도는 가장 센 것을 쓴다 */
function spotlight(context: Context, canvas: OffscreenCanvas, lights: readonly EffectRegion[]): void {
  if (lights.length === 0) return;
  const fade = Math.min(0.9, Math.max(...lights.map((light) => light.strength)) / 100);
  const veil = new OffscreenCanvas(canvas.width, canvas.height);
  const veilContext = veil.getContext("2d");
  if (veilContext === null) return;
  veilContext.filter = `saturate(${1 - fade})`;
  veilContext.drawImage(canvas, 0, 0);
  veilContext.filter = "none";
  veilContext.fillStyle = `rgba(255, 255, 255, ${fade})`;
  veilContext.fillRect(0, 0, canvas.width, canvas.height);
  for (const light of lights) veilContext.clearRect(light.x, light.y, light.w, light.h);
  context.drawImage(veil, 0, 0);
}

/** 원본에 가리기를 적용한 캔버스. 원본 크기 그대로다 */
export function bakeEffects(original: CanvasImageSource & { readonly width: number; readonly height: number }, regions: readonly EffectRegion[]): OffscreenCanvas {
  const canvas = new OffscreenCanvas(original.width, original.height);
  const context = canvas.getContext("2d");
  if (context === null) return canvas;
  context.drawImage(original, 0, 0);
  for (const region of regions) {
    if (region.kind === "mosaic") pixelate(context, region, canvas.width, canvas.height);
    else if (region.kind === "blur") blur(context, canvas, region);
  }
  spotlight(context, canvas, regions.filter((region) => region.kind === "spotlight"));
  return canvas;
}

export async function canvasDataUrl(canvas: OffscreenCanvas): Promise<string> {
  return blobDataUrl(await canvas.convertToBlob({ type: "image/png" }));
}

/** 그림 파일 → data URL */
export function blobDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(reader.result as string);
    reader.onerror = () => reject(reader.error ?? new Error(imageEditorText().imageReadFailed));
    reader.readAsDataURL(blob);
  });
}
