/**
 * 손으로 그은 선의 점 다듬기(설계서 5.2). 엔진에 넘기기 전에 앱이 한 번 더 고른다.
 * 점 수는 그대로 두므로 펜의 필압 목록과 짝이 맞는다. 시작점은 움직이지 않는다(개체 위치의 기준이다).
 */

export type Point = readonly [number, number];

/** 손떨림 보정 단계: 0 약 · 1 중 · 2 강 */
export type Smoothing = 0 | 1 | 2;

/** 단계별 이동 평균 반경(점 수)과 반복 횟수 */
const RADIUS: Record<Smoothing, number> = { 0: 2, 1: 4, 2: 8 };
const PASSES = 2;

export function smoothPoints(points: readonly Point[], level: Smoothing): Point[] {
  let current: Point[] = points.map(([x, y]) => [x, y]);
  for (let pass = 0; pass < PASSES; pass += 1) current = averagePass(current, RADIUS[level]);
  return current;
}

/** 이웃 점 평균. 끝 쪽은 있는 이웃만으로 평균해 끝이 꺾여 남지 않게 한다 */
function averagePass(points: readonly Point[], radius: number): Point[] {
  const count = points.length;
  if (count < 3) return [...points];
  return points.map((point, index) => {
    if (index === 0) return point;
    const from = Math.max(0, index - radius);
    const to = Math.min(count - 1, index + radius);
    let sumX = 0;
    let sumY = 0;
    for (let at = from; at <= to; at += 1) {
      const neighbor = points[at] ?? point;
      sumX += neighbor[0];
      sumY += neighbor[1];
    }
    const size = to - from + 1;
    return [sumX / size, sumY / size];
  });
}

/** 거의 일직선에 놓인 점을 뺀다(Ramer–Douglas–Peucker). 형광펜 띠의 점 수를 줄인다 */
export function simplifyPoints(points: readonly Point[], tolerance: number): Point[] {
  if (points.length < 3) return [...points];
  const keep = new Array<boolean>(points.length).fill(false);
  keep[0] = true;
  keep[points.length - 1] = true;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length > 0) {
    const [start, end] = stack.pop() ?? [0, 0];
    const a = points[start];
    const b = points[end];
    if (a === undefined || b === undefined) continue;
    let farthest = -1;
    let distance = tolerance;
    for (let index = start + 1; index < end; index += 1) {
      const point = points[index];
      if (point === undefined) continue;
      const d = distanceToSegment(point, a, b);
      if (d > distance) {
        distance = d;
        farthest = index;
      }
    }
    if (farthest >= 0) {
      keep[farthest] = true;
      stack.push([start, farthest], [farthest, end]);
    }
  }
  return points.filter((_, index) => keep[index]);
}

function distanceToSegment(point: Point, a: Point, b: Point): number {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const lengthSquared = dx * dx + dy * dy;
  if (lengthSquared === 0) return Math.hypot(point[0] - a[0], point[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / lengthSquared));
  return Math.hypot(point[0] - (a[0] + t * dx), point[1] - (a[1] + t * dy));
}

/** Shift 로 그은 형광펜: 시작점에서 수평이나 수직(더 많이 움직인 쪽)으로 곧게 */
export function straightStroke(points: readonly Point[]): Point[] {
  const first = points[0];
  const last = points[points.length - 1];
  if (first === undefined || last === undefined) return [];
  const horizontal = Math.abs(last[0] - first[0]) >= Math.abs(last[1] - first[1]);
  return [
    [first[0], first[1]],
    horizontal ? [last[0], first[1]] : [first[0], last[1]],
  ];
}
