import { useSyncExternalStore } from 'react';
import { DARK_THEME, theme, type ThemeColors } from './theme';

/**
 * Display settings, kept per browser (localStorage), separate from the site's data in store/.
 * They're changed in the top bar (theme toggle) and the Help dialog (components/shell/HelpDialog.tsx)
 * and applied here and in App.tsx: colour theme, motion, text size, and paper colours that anyone
 * can tell apart.
 */
export interface Prefs {
  /** 'system' follows the operating system's colour-scheme preference. */
  theme: 'system' | 'light' | 'dark';
  /** 'system' follows the operating system's "reduce motion" setting. */
  motion: 'system' | 'reduce' | 'full';
  /** Scales every rem-based size, like browser zoom but kept for this site. */
  textSize: 'default' | 'large' | 'larger';
  /** 'contrast' replaces every design's paper with near-black and white, which differ for every kind of colour vision and in print. */
  paper: 'design' | 'contrast';
}

const KEY = 'origami.prefs.v1';
const DEFAULTS: Prefs = { theme: 'system', motion: 'system', textSize: 'default', paper: 'design' };

/** The high-contrast paper: coloured side near-black, the other side white. */
export const CONTRAST_PAPER = { front: theme.contrastPaperFront, back: theme.paperFront } as const;

function read(): Prefs {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<Prefs>;
      const t = parsed.theme === 'light' || parsed.theme === 'dark' || parsed.theme === 'system' ? parsed.theme : 'system';
      return { ...DEFAULTS, ...parsed, theme: t };
    }
  } catch {
    /* private mode or bad JSON: defaults */
  }
  return DEFAULTS;
}

let current: Prefs = typeof window === 'undefined' ? DEFAULTS : read();
const listeners = new Set<() => void>();

const systemReduced = () => typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
const systemDark = () => typeof window !== 'undefined' && window.matchMedia('(prefers-color-scheme: dark)').matches;

export function resolveTheme(p: Prefs = current): 'light' | 'dark' {
  return p.theme === 'system' ? (systemDark() ? 'dark' : 'light') : p.theme;
}

/** Put the settings on <html>: colour theme, text size, and data-motion for the CSS that stops transitions. */
export function applyPrefs(p: Prefs = current) {
  if (typeof document === 'undefined') return;
  const html = document.documentElement;
  const effectiveTheme = resolveTheme(p);
  html.dataset.theme = effectiveTheme;
  html.style.colorScheme = effectiveTheme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', effectiveTheme === 'dark' ? DARK_THEME.canvas : theme.canvas);
  html.style.fontSize = p.textSize === 'larger' ? '125%' : p.textSize === 'large' ? '112.5%' : '';
  html.dataset.motion = p.motion === 'system' ? (systemReduced() ? 'reduce' : 'full') : p.motion;
}

export function getPrefs(): Prefs {
  return current;
}

export function setPrefs(patch: Partial<Prefs>) {
  current = { ...current, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(current));
  } catch {
    /* not saved, still applied for this visit */
  }
  applyPrefs();
  listeners.forEach((l) => l());
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

if (typeof window !== 'undefined') {
  applyPrefs();
  const notify = () => {
    applyPrefs();
    listeners.forEach((l) => l());
  };
  window.matchMedia('(prefers-reduced-motion: reduce)').addEventListener('change', notify);
  window.matchMedia('(prefers-color-scheme: dark)').addEventListener('change', notify);
  // another tab changed them
  window.addEventListener('storage', (e) => {
    if (e.key !== KEY) return;
    current = read();
    notify();
  });
}

export function usePrefs(): Prefs {
  return useSyncExternalStore(subscribe, getPrefs, getPrefs);
}

/** Active colour theme after resolving 'system'. */
export function useEffectiveTheme(): 'light' | 'dark' {
  const p = usePrefs();
  return resolveTheme(p);
}

/** Reactive palette for 3D scenes and SVG drawings that can't read CSS variables. */
export function useTheme(): ThemeColors {
  return useEffectiveTheme() === 'dark' ? DARK_THEME : theme;
}

/** True when animations should stay still: the setting, or the system setting when it's "system". */
export function useReducedMotion(): boolean {
  const p = usePrefs();
  return p.motion === 'reduce' || (p.motion === 'system' && systemReduced());
}

/** A design's paper colours, or the high-contrast pair when that setting is on. */
export function usePaperColors(front: string, back: string): { front: string; back: string } {
  const p = usePrefs();
  return p.paper === 'contrast' ? { front: CONTRAST_PAPER.front, back: CONTRAST_PAPER.back } : { front, back };
}
