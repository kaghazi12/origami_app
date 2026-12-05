import type { Vec2 } from '../../engine/design';
import type { SnapTarget } from './actions';

/**
 * Keyboard drawing for the editor canvases: arrow keys jump to the nearest point (or crease, or
 * side) in that direction, Enter picks it. Coordinates are the model's, y up, so ↑ is +y.
 */
export type Dir = 'left' | 'right' | 'up' | 'down';

export const DIR_VEC: Record<Dir, Vec2> = { left: [-1, 0], right: [1, 0], up: [0, 1], down: [0, -1] };

export function dirOf(key: string): Dir | null {
  return key === 'ArrowLeft' ? 'left' : key === 'ArrowRight' ? 'right' : key === 'ArrowUp' ? 'up' : key === 'ArrowDown' ? 'down' : null;
}

/**
 * The index of the point nearest to `from` in direction `dir` (within ±60°, closer to the axis
 * preferred), or -1 when there is none that way.
 */
export function nearestInDir(points: Vec2[], from: Vec2, dir: Dir): number {
  const d = DIR_VEC[dir];
  let best = -1;
  let score = Infinity;
  points.forEach((q, i) => {
    const v: Vec2 = [q[0] - from[0], q[1] - from[1]];
    const along = v[0] * d[0] + v[1] * d[1];
    const across = Math.abs(v[0] * d[1] - v[1] * d[0]);
    if (along <= 1e-9 || across > along * 1.75) return;
    const s = along + across * 2;
    if (s < score) {
      score = s;
      best = i;
    }
  });
  return best;
}

/** The index of the point nearest to p. */
export function nearest(points: Vec2[], p: Vec2): number {
  let best = -1;
  let bd = Infinity;
  points.forEach((q, i) => {
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    if (d < bd) {
      bd = d;
      best = i;
    }
  });
  return best;
}

const key = (p: Vec2) => `${p[0].toFixed(5)},${p[1].toFixed(5)}`;

/** Every corner and edge middle of the faces, once each: the places a fold line usually goes. */
export function keyPoints(polys: Vec2[][]): SnapTarget[] {
  const seen = new Map<string, SnapTarget>();
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      seen.set(key(a), { point: a, kind: 'corner' });
    }
  }
  for (const poly of polys) {
    for (let i = 0; i < poly.length; i++) {
      const a = poly[i];
      const b = poly[(i + 1) % poly.length];
      const m: Vec2 = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      if (!seen.has(key(m))) seen.set(key(m), { point: m, kind: 'middle' });
    }
  }
  return [...seen.values()];
}

export function bounds(polys: Vec2[][]) {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const p of polys) for (const [x, y] of p) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  return { x0, y0, x1, y1 };
}

/** Where a point is on the model, in words: "top left", "centre", "bottom edge, middle"… */
export function describePlace(p: Vec2, box: { x0: number; y0: number; x1: number; y1: number }): string {
  const w = box.x1 - box.x0 || 1;
  const h = box.y1 - box.y0 || 1;
  const fx = (p[0] - box.x0) / w;
  const fy = (p[1] - box.y0) / h;
  const horiz = fx < 0.34 ? 'left' : fx > 0.66 ? 'right' : '';
  const vert = fy < 0.34 ? 'bottom' : fy > 0.66 ? 'top' : '';
  if (!horiz && !vert) return 'centre';
  if (!horiz) return `${vert} middle`;
  if (!vert) return `middle ${horiz}`;
  return `${vert} ${horiz}`;
}

export function describeTarget(t: SnapTarget, box: { x0: number; y0: number; x1: number; y1: number }): string {
  const kind = t.kind === 'corner' ? 'Corner' : t.kind === 'middle' ? 'Middle of an edge' : t.kind === 'edge' ? 'On an edge' : 'Point';
  return `${kind}, ${describePlace(t.point, box)}`;
}

/** The area-weighted centre of a polygon. */
export function centroid(poly: Vec2[]): Vec2 {
  let a = 0, cx = 0, cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const c = p[0] * q[1] - q[0] * p[1];
    a += c;
    cx += (p[0] + q[0]) * c;
    cy += (p[1] + q[1]) * c;
  }
  if (Math.abs(a) < 1e-12) {
    const n = poly.length || 1;
    return [poly.reduce((s, p) => s + p[0], 0) / n, poly.reduce((s, p) => s + p[1], 0) / n];
  }
  return [cx / (3 * a), cy / (3 * a)];
}

function area(poly: Vec2[]): number {
  let a = 0;
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    a += p[0] * q[1] - q[0] * p[1];
  }
  return Math.abs(a) / 2;
}

/** The part of a convex polygon on one side of the line a→b (side +1 left, -1 right). */
function clip(poly: Vec2[], a: Vec2, b: Vec2, side: 1 | -1): Vec2[] {
  const f = (p: Vec2) => side * ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]));
  const out: Vec2[] = [];
  for (let i = 0; i < poly.length; i++) {
    const p = poly[i], q = poly[(i + 1) % poly.length];
    const fp = f(p), fq = f(q);
    if (fp >= 0) out.push(p);
    if ((fp > 0 && fq < 0) || (fp < 0 && fq > 0)) {
      const t = fp / (fp - fq);
      out.push([p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t]);
    }
  }
  return out;
}

/**
 * Points to choose "the side that moves" with: the middle of each piece of paper on either side of
 * the fold line, so the point is on paper (the fold takes the layers under it).
 */
export function sidePoints(polys: Vec2[][], a: Vec2, b: Vec2): Vec2[] {
  const box = bounds(polys);
  const minArea = (box.x1 - box.x0) * (box.y1 - box.y0) * 1e-4;
  const seen = new Map<string, Vec2>();
  for (const poly of polys) {
    for (const side of [1, -1] as const) {
      const part = clip(poly, a, b, side);
      if (part.length < 3 || area(part) < minArea) continue;
      const c = centroid(part);
      const k = `${c[0].toFixed(3)},${c[1].toFixed(3)}`;
      if (!seen.has(k)) seen.set(k, c);
    }
  }
  return [...seen.values()];
}
