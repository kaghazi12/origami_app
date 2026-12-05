/**
 * Before the site had a server, designs were kept in the browser (localStorage, db.ts). After you
 * sign in to the real site, the designs you made there can be copied into your account, as drafts.
 * Offered once per account (remembered in localStorage).
 */
import { actions } from './hooks';
import type { DbState, DesignRecord } from './schema';

const LOCAL_KEY = 'origami.db.v1';
const offeredKey = (userId: string) => `origami.imported.${userId}`;

/** Designs made in this browser by the profile that was signed in here (files only, not bundled ones). */
export function localDesigns(): DesignRecord[] {
  try {
    const raw = localStorage.getItem(LOCAL_KEY);
    if (!raw) return [];
    const state = JSON.parse(raw) as DbState;
    const me = state.sessionUserId;
    if (!me) return [];
    return Object.values(state.designs).filter((d) => d.authorId === me && d.source.type === 'inline' && d.source.data);
  } catch {
    return [];
  }
}

/** Whether to offer the import to this account (there is something, and it wasn't offered before). */
export function shouldOfferImport(userId: string): DesignRecord[] {
  try {
    if (localStorage.getItem(offeredKey(userId))) return [];
  } catch {
    return [];
  }
  return localDesigns();
}

export function markImportOffered(userId: string) {
  try {
    localStorage.setItem(offeredKey(userId), String(Date.now()));
  } catch {
    /* offered again next time */
  }
}

/** Copy them into the signed-in account as drafts. Returns how many made it. */
export async function importLocalDesigns(list: DesignRecord[]): Promise<number> {
  let done = 0;
  for (const d of list) {
    if (d.source.type !== 'inline') continue;
    await actions.createDesign({
      kind: d.kind,
      title: d.title || 'Untitled design',
      description: d.description,
      credit: d.credit,
      difficulty: d.difficulty,
      tags: d.tags,
      source: { type: 'inline', data: d.source.data },
      size: d.size,
      front: d.front,
      back: d.back,
    });
    done++;
  }
  return done;
}
