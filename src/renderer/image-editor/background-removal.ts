/** 배경 지우기 허용 범위(0~100) 기본값 */
export const DEFAULT_TOLERANCE = 25;

/** 허용 범위 1 이 뜻하는 RGB 거리 */
const DISTANCE_PER_STEP = 2.2;
/** 경계를 반투명으로 다듬는 폭(허용 범위의 배수) */
const SOFT_BAND = 0.8;
/** 테두리에 닿지 않은 바탕 덩어리는 그림 넓이의 이만큼 이상이면 지운다(물체 안 작은 반사광은 남긴다) */
const HOLE_SHARE = 0.002;
const HOLE_MIN = 64;

/** 사용자가 누른 자리(그림 픽셀)와 할 일. 지우기는 누른 색과 이어진 곳을 지우고, 남기기는 누른 자리의 지운 덩어리를 되살린다 */
export interface BackgroundClick {
  readonly x: number;
  readonly y: number;
  readonly keep: boolean;
}

/**
 * 배경을 지운다(설계서 5.7). 테두리에서 가장 많은 색을 배경색으로 보고, 그 색과 허용 범위 안인 덩어리 중
 * 테두리에 닿았거나 충분히 큰 것을 지운다. 누른 자리는 차례로 지우거나 되살린다. 경계는 배경색이 섞인 만큼 비치게 하고 섞인 배경색을 걷어 낸다
 */
export function removeEdgeBackground(source: ImageData, tolerance: number, clicks: readonly BackgroundClick[] = []): ImageData {
  const { width, height } = source;
  const count = width * height;
  const pixels = new Uint8ClampedArray(source.data);
  const reference = borderColor(pixels, width, height);
  const limit = Math.max(1, tolerance * DISTANCE_PER_STEP);
  const colorDistance = (index: number, color: readonly number[]): number => {
    const dr = (pixels[index * 4] as number) - (color[0] as number);
    const dg = (pixels[index * 4 + 1] as number) - (color[1] as number);
    const db = (pixels[index * 4 + 2] as number) - (color[2] as number);
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };
  const transparent = (index: number): boolean => (pixels[index * 4 + 3] as number) < 16;
  const distance = new Float32Array(count);
  for (let index = 0; index < count; index += 1) distance[index] = transparent(index) ? 0 : colorDistance(index, reference);

  // 배경색 덩어리마다 번호를 매긴다(0 은 덩어리 아님)
  const region = new Int32Array(count);
  const queue = new Int32Array(count);
  const flood = (seed: number, id: number, accepts: (index: number) => boolean): { area: number; touches: boolean } => {
    let head = 0;
    let tail = 0;
    let touches = false;
    region[seed] = id;
    queue[tail++] = seed;
    while (head < tail) {
      const index = queue[head++] as number;
      const x = index % width;
      const y = (index - x) / width;
      if (x === 0 || y === 0 || x === width - 1 || y === height - 1) touches = true;
      const visit = (next: number): void => {
        if (region[next] !== id && accepts(next)) {
          region[next] = id;
          queue[tail++] = next;
        }
      };
      if (x > 0) visit(index - 1);
      if (x < width - 1) visit(index + 1);
      if (y > 0) visit(index - width);
      if (y < height - 1) visit(index + width);
    }
    return { area: tail, touches };
  };
  const removedRegions = new Set<number>();
  const holeMin = Math.max(HOLE_MIN, count * HOLE_SHARE);
  let regions = 0;
  for (let index = 0; index < count; index += 1) {
    if (region[index] !== 0 || (distance[index] as number) > limit) continue;
    regions += 1;
    const { area, touches } = flood(index, regions, (next) => region[next] === 0 && (distance[next] as number) <= limit);
    if (touches || area >= holeMin) removedRegions.add(regions);
  }
  // 누른 자리를 차례로: 남기기는 그 자리의 지운 덩어리를 되살리고, 지우기는 남은 곳에서 누른 색과 이어진 곳을 지운다
  for (const click of clicks) {
    const x = Math.round(click.x);
    const y = Math.round(click.y);
    if (x < 0 || y < 0 || x >= width || y >= height) continue;
    const seed = y * width + x;
    const id = region[seed] as number;
    const gone = id !== 0 && removedRegions.has(id);
    if (click.keep) {
      if (gone) removedRegions.delete(id);
      continue;
    }
    if (gone) continue;
    const color = [pixels[seed * 4] as number, pixels[seed * 4 + 1] as number, pixels[seed * 4 + 2] as number];
    regions += 1;
    const owner = id;
    flood(seed, regions, (next) => (region[next] === owner || !removedRegions.has(region[next] as number)) && colorDistance(next, color) <= limit);
    removedRegions.add(regions);
  }
  const removed = new Uint8Array(count);
  for (let index = 0; index < count; index += 1) if (removedRegions.has(region[index] as number)) removed[index] = 1;

  for (let index = 0; index < count; index += 1) {
    if (removed[index] === 1) {
      pixels[index * 4 + 3] = 0;
      continue;
    }
    if (!touchesRemoved(removed, index, width, height)) continue;
    // 경계 픽셀: 배경색에 가까운 만큼 비치게 하고, 섞인 배경색을 걷어 물체 색만 남긴다
    const alpha = Math.min(1, Math.max(0, ((distance[index] as number) - limit) / (limit * SOFT_BAND)));
    if (alpha >= 1) continue;
    if (alpha <= 0) {
      pixels[index * 4 + 3] = 0;
      continue;
    }
    for (let channel = 0; channel < 3; channel += 1) {
      const mixed = pixels[index * 4 + channel] as number;
      pixels[index * 4 + channel] = (mixed - (1 - alpha) * (reference[channel] as number)) / alpha;
    }
    pixels[index * 4 + 3] = Math.round((pixels[index * 4 + 3] as number) * alpha);
  }
  return new ImageData(pixels, width, height);
}

/** 지운 픽셀에 닿았는가(대각선 포함) */
function touchesRemoved(removed: Uint8Array, index: number, width: number, height: number): boolean {
  const x = index % width;
  const y = (index - x) / width;
  for (let dy = -1; dy <= 1; dy += 1) {
    for (let dx = -1; dx <= 1; dx += 1) {
      const nx = x + dx;
      const ny = y + dy;
      if ((dx !== 0 || dy !== 0) && nx >= 0 && ny >= 0 && nx < width && ny < height && removed[ny * width + nx] === 1) return true;
    }
  }
  return false;
}

/** 테두리 픽셀 중 가장 많은 색(채널당 32단계로 묶어 센 뒤 그 묶음의 평균) */
function borderColor(pixels: Uint8ClampedArray, width: number, height: number): readonly [number, number, number] {
  const buckets = new Map<number, { count: number; r: number; g: number; b: number }>();
  const add = (index: number): void => {
    if ((pixels[index * 4 + 3] as number) < 16) return;
    const r = pixels[index * 4] as number;
    const g = pixels[index * 4 + 1] as number;
    const b = pixels[index * 4 + 2] as number;
    const key = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const bucket = buckets.get(key) ?? { count: 0, r: 0, g: 0, b: 0 };
    bucket.count += 1;
    bucket.r += r;
    bucket.g += g;
    bucket.b += b;
    buckets.set(key, bucket);
  };
  for (let x = 0; x < width; x += 1) {
    add(x);
    add((height - 1) * width + x);
  }
  for (let y = 1; y < height - 1; y += 1) {
    add(y * width);
    add(y * width + width - 1);
  }
  let best: { count: number; r: number; g: number; b: number } | undefined;
  for (const bucket of buckets.values()) if (best === undefined || bucket.count > best.count) best = bucket;
  if (best === undefined) return [255, 255, 255];
  return [best.r / best.count, best.g / best.count, best.b / best.count];
}
