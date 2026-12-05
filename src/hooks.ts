import { useEffect, useState } from 'react';
import { useReducedMotion } from './prefs';

/**
 * True when animations should stay still: the site's motion setting (Help → Display), which by
 * default follows the operating system's "reduce motion".
 */
export function usePrefersReducedMotion(): boolean {
  return useReducedMotion();
}

/** The value, once it has stopped changing for `ms` (search boxes, so typing doesn't query each key). */
export function useDebounced<T>(value: T, ms = 300): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = window.setTimeout(() => setV(value), ms);
    return () => window.clearTimeout(t);
  }, [value, ms]);
  return v;
}
