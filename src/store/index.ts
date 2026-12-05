/**
 * The site's data for the pages. Pages use the hooks and actions from hooks.ts, never a backend
 * directly. Which backend runs is decided at the bottom: Supabase when its keys are set, else this
 * browser's localStorage (LocalBackend). See docs/BACKEND_PLAN.md.
 */
import { Db, type StorageLike } from './db';
import { LocalBackend } from './localBackend';
import { SupabaseBackend } from './supabaseBackend';
import { setBackend } from './hooks';
import { resolveBundled, seedState } from './seed';

export * from './schema';
export * from './backend';
export * from './hooks';
export { PAPER_COLORS } from './db';
export { resolveBundled } from './seed';
export { shouldOfferImport, markImportOffered, importLocalDesigns } from './importLocal';

const KEY = 'origami.db.v1';

/** localStorage, or memory when the browser blocks it (private windows, file previews). */
function browserStorage(): StorageLike {
  try {
    const s = window.localStorage;
    s.setItem('origami.probe', '1');
    s.removeItem('origami.probe');
    return s;
  } catch {
    const m = new Map<string, string>();
    return { getItem: (k) => m.get(k) ?? null, setItem: (k, v) => void m.set(k, v), removeItem: (k) => void m.delete(k) };
  }
}

const localDb = new Db({ storage: browserStorage(), key: KEY, seed: () => seedState(), resolveBundled });
if (typeof window !== 'undefined') {
  // another tab changed it
  window.addEventListener('storage', (e) => {
    if (e.key === KEY) localDb.reloadFromStorage();
  });
}

/**
 * Supabase when its address and publishable key are set (.env.local, or the Vercel project's
 * environment), unless VITE_BACKEND=local asks for this browser's store anyway.
 */
const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
const useSupabase = !!url && !!key && import.meta.env.VITE_BACKEND !== 'local';
setBackend(useSupabase ? new SupabaseBackend(url!, key!) : new LocalBackend(localDb));
