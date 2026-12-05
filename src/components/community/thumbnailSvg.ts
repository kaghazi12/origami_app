/**
 * The small picture saved with a design when it's published (designs.thumbnail on the server), so
 * Explore and profiles show cards without downloading every file. Plain SVG text: the finished
 * model from above (step designs) or the crease pattern (patterns), in the same notation and
 * colours as the drawn thumbnails (DesignThumb, CreaseThumbnail). Shown only through <img>, which
 * never runs anything in an SVG.
 */
import type { DesignRecord } from '../../store';
import { theme } from '../../theme';
import { CREASE_STYLE, creaseDash } from '../ui/CreaseLegend';
import { outlineOf, type LoadedDesign } from './designFiles';

/** The server refuses thumbnails over 40 kB; leave a margin. */
const MAX_BYTES = 38_000;
const n = (x: number) => (Math.round(x * 1000) / 1000).toString();

export function makeThumbnail(d: DesignRecord, loaded: LoadedDesign | null): string | undefined {
  if (!loaded) return undefined;
  let svg: string | undefined;
  if (loaded.kind === 'steps' && loaded.compiled) {
    const out = outlineOf(loaded.compiled.final);
    const { box } = out;
    const size = Math.max(box.x1 - box.x0, box.y1 - box.y0) || 1;
    const half = size / 2 + size * 0.08;
    const cx = (box.x0 + box.x1) / 2, cy = (box.y0 + box.y1) / 2;
    const front = d.front ?? theme.paperBack;
    const back = d.back ?? theme.paperFront;
    const faces = out.faces
      .map((f) => `<path d="M${f.poly.map(([x, y]) => `${n(x)} ${n(-y)}`).join('L')}Z" fill="${f.frontUp ? front : back}"/>`)
      .join('');
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${n(cx - half)} ${n(-cy - half)} ${n(half * 2)} ${n(half * 2)}">` +
      `<g stroke="${theme.ink}" stroke-opacity="0.55" stroke-width="${n(size * 0.006)}" stroke-linejoin="round">${faces}</g></svg>`;
  } else if (loaded.kind === 'pattern' && loaded.fold) {
    const f = loaded.fold;
    const vs = f.vertices_coords ?? [];
    let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
    for (const v of vs) { x0 = Math.min(x0, v[0]); x1 = Math.max(x1, v[0]); y0 = Math.min(y0, v[1]); y1 = Math.max(y1, v[1]); }
    const size = Math.max(x1 - x0, y1 - y0) || 1;
    const groups: Record<'M' | 'V' | 'B', string[]> = { M: [], V: [], B: [] };
    (f.edges_vertices ?? []).forEach(([a, b], i) => {
      const k = f.edges_assignment?.[i];
      if (k !== 'M' && k !== 'V' && k !== 'B') return;
      const p = vs[a], q = vs[b];
      if (!p || !q) return;
      groups[k].push(`M${n((p[0] - x0) / size)} ${n((y1 - p[1]) / size)}L${n((q[0] - x0) / size)} ${n((y1 - q[1]) / size)}`);
    });
    const w = 0.004;
    const line = (d: string[], color: string, dash?: string, width = w) =>
      d.length ? `<path d="${d.join('')}" fill="none" stroke="${color}" stroke-width="${width}"${dash ? ` stroke-dasharray="${dash}"` : ''}/>` : '';
    svg =
      `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-0.04 -0.04 ${n((x1 - x0) / size + 0.08)} ${n((y1 - y0) / size + 0.08)}">` +
      `<rect width="${n((x1 - x0) / size)}" height="${n((y1 - y0) / size)}" fill="${theme.surface}"/>` +
      line(groups.V, CREASE_STYLE.valley.color, creaseDash('valley', w)) +
      line(groups.M, CREASE_STYLE.mountain.color, creaseDash('mountain', w)) +
      line(groups.B, theme.paperEdge, undefined, w * 1.25) +
      `</svg>`;
  }
  return svg && new TextEncoder().encode(svg).length <= MAX_BYTES ? svg : undefined;
}
