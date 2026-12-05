import { useReducedMotion } from './prefs';

/**
 * True when animations should stay still: the site's motion setting (Help → Display), which by
 * default follows the operating system's "reduce motion".
 */
export function usePrefersReducedMotion(): boolean {
  return useReducedMotion();
}
