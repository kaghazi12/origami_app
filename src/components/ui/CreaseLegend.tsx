import React from 'react';
import { cn } from './cn';

export type CreaseKind = 'valley' | 'mountain' | 'edge' | 'flat';

/**
 * Diagram notation, the one used everywhere (SVG drawings, the editor, the legend, and the 3D crease
 * lines in OrigamiModernCanvas): valley dashed, mountain dash-dot, edge and flat solid. The pattern
 * tells the creases apart without colour, for colour-blind folders and in print.
 *
 * Dash lengths are in multiples of `unit` (usually the stroke width or a fraction of the model).
 */
export const CREASE_STYLE: Record<CreaseKind, { color: string; dash: number[] | null }> = {
  valley: { color: 'var(--color-valley)', dash: [3, 2] },
  mountain: { color: 'var(--color-mountain)', dash: [3, 1.2, 0.5, 1.2] },
  edge: { color: 'var(--color-border-crease)', dash: null },
  flat: { color: 'var(--color-ink-faint)', dash: null },
};

export function creaseDash(kind: CreaseKind, unit: number): string | undefined {
  const d = CREASE_STYLE[kind].dash;
  return d ? d.map((x) => x * unit).join(' ') : undefined;
}

/** A short line in a crease's style, for legends. */
export const CreaseLineSample: React.FC<{ kind: CreaseKind; width?: number; className?: string }> = ({ kind, width = 64, className }) => {
  const w = kind === 'flat' ? 1 : 2;
  return (
    <svg width={width} height={6} viewBox={`0 0 ${width} 6`} className={cn('shrink-0', className)} aria-hidden="true">
      <line x1="0" y1="3" x2={width} y2="3" stroke={CREASE_STYLE[kind].color} strokeWidth={w} strokeDasharray={creaseDash(kind, 2.4)} />
    </svg>
  );
};

/** The legend under crease patterns: mountain, valley, paper edge. */
export const CreaseLegend: React.FC<{ className?: string; kinds?: CreaseKind[] }> = ({ className, kinds = ['mountain', 'valley', 'edge'] }) => (
  <ul className={cn('flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted', className)} aria-label="Legend">
    {kinds.map((k) => (
      <li key={k} className="flex items-center gap-1.5">
        <CreaseLineSample kind={k} width={26} />
        {k === 'edge' ? 'Paper edge' : k === 'flat' ? 'Flat' : k === 'valley' ? 'Valley' : 'Mountain'}
      </li>
    ))}
  </ul>
);
