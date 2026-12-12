/** 배경 지우기 허용 범위(0~100) 기본값 */
export const DEFAULT_TOLERANCE = 25;

/** 허용 범위 1 이 뜻하는 RGB 거리 */
const DISTANCE_PER_STEP = 2.2;
/** 허용 범위 바깥 이만큼(배수)까지는 경계를 부드럽게 반쯤 지운다 */
const FEATHER = 1.6;

/**
 * 가장자리 색 배경을 지운다(설계서 5.7). 테두리에서 가장 많은 색을 배경색으로 보고,
 * 테두리에서 시작해 그 색과 허용 범위 안으로 이어진 곳을 투명하게 한다. 안쪽의 같은 색(이어지지 않은 곳)은 남긴다
 */
export function removeEdgeBackground(source: ImageData, tolerance: number): ImageData {
  const { width, height } = source;
  const pixels = new Uint8ClampedArray(source.data);
  const reference = borderColor(pixels, width, height);
  const limit = Math.max(1, tolerance * DISTANCE_PER_STEP);
  const channel = (index: number, offset: number): number => pixels[index * 4 + offset] as number;
  const distance = (index: number): number => {
    if (channel(index, 3) < 16) return 0;
    const dr = channel(index, 0) - reference[0];
    const dg = channel(index, 1) - reference[1];
    const db = channel(index, 2) - reference[2];
    return Math.sqrt(dr * dr + dg * dg + db * db);
  };
  const removed = new Uint8Array(width * height);
  const queue = new Int32Array(width * height);
  let head = 0;
  let tail = 0;
  const visit = (index: number): void => {
    if (removed[index] === 1 || distance(index) > limit) return;
    removed[index] = 1;
    queue[tail] = index;
    tail += 1;
  };
  for (let x = 0; x < width; x += 1) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y += 1) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (head < tail) {
    const index = queue[head] as number;
    head += 1;
    const x = index % width;
    if (x > 0) visit(index - 1);
    if (x < width - 1) visit(index + 1);
    if (index >= width) visit(index - width);
    if (index < width * (height - 1)) visit(index + width);
  }
  for (let index = 0; index < removed.length; index += 1) {
    if (removed[index] === 1) {
      pixels[index * 4 + 3] = 0;
      continue;
    }
    // 지운 곳에 닿은 경계는 배경색에 가까운 만큼 비친다
    if (!touchesRemoved(removed, index, width, height)) continue;
    const ratio = (distance(index) - limit) / (limit * (FEATHER - 1));
    if (ratio < 1) pixels[index * 4 + 3] = Math.round((pixels[index * 4 + 3] as number) * Math.max(0, ratio));
  }
  return new ImageData(pixels, width, height);
}

function touchesRemoved(removed: Uint8Array, index: number, width: number, height: number): boolean {
  const x = index % width;
  return (x > 0 && removed[index - 1] === 1) || (x < width - 1 && removed[index + 1] === 1) || (index >= width && removed[index - width] === 1) || (index < width * (height - 1) && removed[index + width] === 1);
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
