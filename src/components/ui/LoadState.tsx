import React from 'react';
import { RotateCcw } from 'lucide-react';
import { Button } from './Button';
import { Callout } from './Callout';
import { cn } from './cn';

/**
 * While data loads: a thin moving line (the app's one loading signal, as in the viewers) and a
 * short label, announced politely. No spinners, no pulsing text.
 */
export const Loading: React.FC<{ label?: string; className?: string }> = ({ label = 'Loading…', className }) => (
  <div role="status" aria-live="polite" className={cn('py-16 text-center text-sm text-ink-muted', className)}>
    <div className="mx-auto mb-3 h-0.5 w-32 overflow-hidden rounded-full bg-line" aria-hidden="true">
      <div className="h-full w-2/5 animate-progress bg-accent" />
    </div>
    {label}
  </div>
);

/** Placeholder cards while a grid of designs loads (same size as DesignCard, no animation). */
export const CardSkeletons: React.FC<{ count?: number }> = ({ count = 6 }) => (
  <>
    {Array.from({ length: count }, (_, i) => (
      <li key={i} aria-hidden="true" className="overflow-hidden rounded-lg border border-line bg-surface-raised">
        <div className="aspect-[4/3] bg-viewer" />
        <div className="space-y-2 p-4">
          <div className="h-4 w-2/3 rounded-sm bg-sunken" />
          <div className="h-3 w-1/2 rounded-sm bg-sunken" />
        </div>
      </li>
    ))}
  </>
);

/** When loading failed: what happened, in words, and a way to try again. */
export const LoadError: React.FC<{ error: unknown; what?: string; onRetry?: () => void; className?: string }> = ({ error, what = 'this', onRetry, className }) => (
  <div className={cn('mx-auto max-w-md py-10', className)}>
    <Callout tone="danger" title={`Couldn’t load ${what}`}>
      {(error as Error)?.message || 'The connection failed.'} Check your connection and try again.
      {onRetry && (
        <div className="mt-3">
          <Button size="sm" icon={RotateCcw} onClick={onRetry}>
            Try again
          </Button>
        </div>
      )}
    </Callout>
  </div>
);
