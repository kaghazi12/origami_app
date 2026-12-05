import { useEffect, useState } from 'react';

/**
 * The app's pages, as real paths (History API). Vercel serves index.html for every path
 * (vercel.json), and old #/… links are moved to their path once on load (redirectHashLink).
 *
 *   /                     home
 *   /learn                Learn (?design=<id> opens a shared design)
 *   /crease-pattern       Crease pattern (?pattern=<bundled id> or ?design=<id>)
 *   /explore              designs people shared
 *   /d/<id>               one design: viewer, likes, comments, remix
 *   /u/<handle>           a profile
 *   /create, /create/<id> the design editor (new, or a draft of yours)
 *   /signin
 *
 * In-app links are plain <a href="/…">; installLinkHandling() turns their clicks into navigate()
 * calls, so the page doesn't reload (new-tab clicks and downloads are left alone).
 */
export type Route = 'home' | 'learn' | 'creasePattern' | 'explore' | 'design' | 'profile' | 'create' | 'signin';

export interface RouteInfo {
  name: Route;
  /** Design id (design, create) or handle (profile). */
  id?: string;
  /** The query after '?', e.g. "design=abc" (a different query is a different page). */
  search?: string;
}

export const ROUTES = {
  home: '/',
  learn: '/learn',
  creasePattern: '/crease-pattern',
  explore: '/explore',
  create: '/create',
  signin: '/signin',
} as const;

export const href = {
  design: (id: string) => `/d/${encodeURIComponent(id)}`,
  profile: (handle: string) => `/u/${encodeURIComponent(handle)}`,
  edit: (id: string) => `/create/${encodeURIComponent(id)}`,
  learn: (designId: string) => `${ROUTES.learn}?design=${encodeURIComponent(designId)}`,
  creasePattern: (designId: string) => `${ROUTES.creasePattern}?design=${encodeURIComponent(designId)}`,
  pattern: (bundledId: string) => `${ROUTES.creasePattern}?pattern=${encodeURIComponent(bundledId)}`,
  /** Sign in, then come back here (default: the current page). */
  signin: (back: string = currentPath()) => (back && back !== '/' ? `${ROUTES.signin}?next=${encodeURIComponent(back)}` : ROUTES.signin),
};

/** The current page as a path with its query: "/d/abc", "/learn?design=abc". */
export function currentPath(): string {
  if (typeof window === 'undefined') return '/';
  return window.location.pathname + window.location.search;
}

/** A path ("/d/abc?x=1") as a route. */
export function routeFromPath(path: string): RouteInfo {
  const [p, search] = path.split('?');
  const r = routeName(p);
  return search ? { ...r, search } : r;
}

function routeName(pathname: string): RouteInfo {
  const path = pathname.replace(/^\/+/, '').replace(/\/+$/, '');
  const parts = path.split('/');
  const head = parts[0];
  const rest = decodeURIComponent(parts.slice(1).join('/'));
  if (head === 'learn') return { name: 'learn' };
  if (head === 'crease-pattern' || head === 'modern') return { name: 'creasePattern' };
  if (head === 'explore') return { name: 'explore' };
  if (head === 'signin') return { name: 'signin' };
  if (head === 'create') return { name: 'create', id: rest || undefined };
  if (head === 'd' && rest) return { name: 'design', id: rest };
  if (head === 'u' && rest) return { name: 'profile', id: rest };
  return { name: 'home' };
}

/**
 * Old links used the hash (#/d/abc, #learn, #/crease-pattern?pattern=x). Move them to their path,
 * without a new history entry. Plain in-page anchors (#comments) are left alone.
 */
export function redirectHashLink() {
  if (typeof window === 'undefined') return;
  const h = window.location.hash;
  if (!/^#\/|^#(learn|crease-pattern|modern|explore|signin|create)\b/.test(h)) return;
  const path = '/' + h.replace(/^#\/?/, '');
  window.history.replaceState(null, '', path);
}

const NAV_EVENT = 'origami:navigate';

export function useRoute(): RouteInfo {
  const [route, setRoute] = useState<RouteInfo>(() => (typeof window === 'undefined' ? { name: 'home' } : routeFromPath(currentPath())));
  useEffect(() => {
    const onChange = () => {
      const next = routeFromPath(currentPath());
      setRoute((prev) => (prev.name === next.name && prev.id === next.id && prev.search === next.search ? prev : next));
    };
    window.addEventListener('popstate', onChange);
    window.addEventListener(NAV_EVENT, onChange);
    return () => {
      window.removeEventListener('popstate', onChange);
      window.removeEventListener(NAV_EVENT, onChange);
    };
  }, []);
  return route;
}

/** Go to a page (a path from ROUTES or href). `replace` swaps the current history entry. */
export function navigate(path: string, opts: { replace?: boolean } = {}) {
  if (currentPath() === path) return;
  if (opts.replace) window.history.replaceState(null, '', path);
  else window.history.pushState(null, '', path);
  window.dispatchEvent(new Event(NAV_EVENT));
}

/**
 * Clicks on in-app links navigate without reloading. Left alone: other origins, new tab or window
 * (modifier keys, middle click, target), downloads, and links marked data-reload.
 */
export function installLinkHandling() {
  if (typeof window === 'undefined') return;
  document.addEventListener('click', (e) => {
    if (e.defaultPrevented || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    const a = (e.target as Element | null)?.closest?.('a');
    if (!a || !a.getAttribute('href')) return;
    if (a.hasAttribute('download') || a.hasAttribute('data-reload') || (a.target && a.target !== '_self')) return;
    const url = new URL(a.href, window.location.href);
    if (url.origin !== window.location.origin) return;
    if (url.pathname === window.location.pathname && url.search === window.location.search && url.hash) return; // in-page anchor
    e.preventDefault();
    navigate(url.pathname + url.search);
  });
}

/** A query value of the current page: `/crease-pattern?pattern=bird-base` → 'bird-base'. */
export function queryParam(name: string): string | null {
  if (typeof window === 'undefined') return null;
  return new URLSearchParams(window.location.search).get(name);
}

/** The full link to a page, for copying and sharing. */
export function absoluteLink(path: string): string {
  return `${window.location.origin}${path}`;
}

/** Sets the page title: "Crane · Origami", or just "Origami". */
export function usePageTitle(part?: string | null) {
  useEffect(() => {
    document.title = part ? `${part} · Origami` : 'Origami';
  }, [part]);
}
