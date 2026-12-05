/**
 * The hooks pages read data with, and the actions they change it with. Reads are cached with
 * TanStack Query (shared between components, refetched after changes); actions call the backend,
 * then refresh what they touched. Likes and follows change on screen at once and roll back if the
 * backend refuses.
 *
 *   const { data: me } = useMe();
 *   const designs = useDesigns({ sort: 'new' });          // infinite list: designs.items, loadMore()
 *   await actions.setLike(design, true);                   // throws StoreError with a message to show
 */
import { useMemo } from 'react';
import { QueryClient, useInfiniteQuery, useQuery } from '@tanstack/react-query';
import type { Backend, Design, DesignPatch, DesignQuery, NewDesign, SignUp } from './backend';
import { StoreError, type DesignRecord, type User } from './schema';
import { resolveBundled } from './seed';

let backend: Backend;

export const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 30_000,
      refetchOnWindowFocus: false,
      // a refused request (permission, missing row) won't succeed by asking again
      retry: (n, e) => !(e instanceof StoreError) && n < 2,
    },
  },
});

/** Called once by store/index.ts with the backend to use. */
export function setBackend(b: Backend) {
  backend = b;
  b.subscribe(() => void queryClient.invalidateQueries());
}

export function getBackend(): Backend {
  return backend;
}

const keys = {
  me: ['me'] as const,
  users: ['users'] as const,
  profile: (handle: string) => ['profile', handle.toLowerCase()] as const,
  design: (id: string) => ['design', id] as const,
  file: (d: DesignRecord) => ['file', d.id, d.updatedAt] as const,
  designs: (q: DesignQuery, limit: number) => ['designs', q, limit] as const,
  comments: (id: string) => ['comments', id] as const,
  myLikes: ['myLikes'] as const,
  myFollows: ['myFollows'] as const,
  username: (h: string) => ['username', h] as const,
};

// ------------------------------------------------------------------------------------------------
// reads

export function useMe() {
  return useQuery({ queryKey: keys.me, queryFn: () => backend.me() });
}

export function useUsers(enabled = true) {
  return useQuery({ queryKey: keys.users, queryFn: () => backend.users(), enabled });
}

export function useProfile(handle: string) {
  return useQuery({ queryKey: keys.profile(handle), queryFn: () => backend.profile(handle) });
}

export function useDesign(id: string | null | undefined) {
  return useQuery({ queryKey: keys.design(id ?? ''), queryFn: () => backend.design(id!), enabled: !!id });
}

/** A design's file without asking the server, when it's bundled or kept inline; else undefined. */
export function fileNow(d: DesignRecord): unknown {
  if (d.source.type === 'inline') return d.source.data;
  if (d.source.type === 'bundled') return resolveBundled(d.source.id);
  return undefined;
}

/** A design's file (step design JSON or FOLD). Bundled and inline files are there at once. */
export function useDesignFile(d: DesignRecord | null | undefined) {
  const now = d ? fileNow(d) : undefined;
  return useQuery({
    queryKey: d ? keys.file(d) : ['file', ''],
    queryFn: () => backend.designFile(d!),
    enabled: !!d,
    initialData: now,
    staleTime: Infinity,
  });
}

/** A list of designs, a page at a time: items so far, loadMore(), and whether there's more. */
export function useDesigns(q: DesignQuery, { limit = 24, enabled = true }: { limit?: number; enabled?: boolean } = {}) {
  const r = useInfiniteQuery({
    queryKey: keys.designs(q, limit),
    queryFn: ({ pageParam }) => backend.designs(q, pageParam, limit),
    initialPageParam: null as string | null,
    getNextPageParam: (last) => last.next,
    enabled,
  });
  const items = useMemo(() => r.data?.pages.flatMap((p) => p.items) ?? [], [r.data]);
  return {
    items,
    loading: r.isPending && enabled,
    error: r.error as Error | null,
    hasMore: !!r.hasNextPage,
    loadingMore: r.isFetchingNextPage,
    loadMore: () => void r.fetchNextPage(),
    retry: () => void r.refetch(),
  };
}

export function useComments(designId: string) {
  return useQuery({ queryKey: keys.comments(designId), queryFn: () => backend.comments(designId) });
}

export function useMyLikes() {
  return useQuery({ queryKey: keys.myLikes, queryFn: () => backend.myLikes() });
}

export function useMyFollows() {
  return useQuery({ queryKey: keys.myFollows, queryFn: () => backend.myFollows() });
}

/** What's wrong with a username (format, taken), or null. Null while the name is too short to check. */
export function useUsernameProblem(handle: string, check: boolean) {
  const h = handle.trim().toLowerCase();
  return useQuery({ queryKey: keys.username(h), queryFn: () => backend.usernameProblem(h), enabled: check && h.length > 0, staleTime: 5_000 });
}

// ------------------------------------------------------------------------------------------------
// actions

/** Apply a change to a design wherever it's cached (its page, every list). */
function patchCachedDesign(id: string, fn: (d: Design) => Design) {
  queryClient.setQueryData<Design | null>(keys.design(id), (d) => (d ? fn(d) : d));
  queryClient.setQueriesData<{ pages: { items: Design[]; next: string | null }[]; pageParams: unknown[] }>({ queryKey: ['designs'] }, (data) =>
    data ? { ...data, pages: data.pages.map((p) => ({ ...p, items: p.items.map((d) => (d.id === id ? fn(d) : d)) })) } : data,
  );
}

const refresh = (...queryKeys: readonly (readonly unknown[])[]) => Promise.all(queryKeys.map((k) => queryClient.invalidateQueries({ queryKey: k })));

/** Signing in or out changes nearly everything (drafts, likes, follows): refetch it all. */
const afterSession = () => queryClient.resetQueries();

export const actions = {
  async signUp(p: SignUp): Promise<User> {
    const u = await backend.signUp(p);
    await afterSession();
    return u;
  },
  async signIn(handleOrId: string, password?: string): Promise<User> {
    const u = await backend.signIn(handleOrId, password);
    await afterSession();
    return u;
  },
  async signOut() {
    await backend.signOut();
    await afterSession();
  },
  changePassword: (password: string) => backend.changePassword(password),
  async updateProfile(patch: Partial<Pick<User, 'handle' | 'name' | 'bio' | 'color'>>) {
    const u = await backend.updateProfile(patch);
    await refresh(keys.me, ['profile'], ['designs'], ['design'], ['comments']);
    return u;
  },

  async createDesign(p: NewDesign) {
    const d = await backend.createDesign(p);
    queryClient.setQueryData(keys.design(d.id), d);
    await refresh(['designs']);
    return d;
  },
  /** Saves quietly (the editor's autosave): updates the caches without refetching every list. */
  async updateDesign(id: string, patch: DesignPatch) {
    const d = await backend.updateDesign(id, patch);
    queryClient.setQueryData(keys.design(id), d);
    patchCachedDesign(id, () => d);
    return d;
  },
  async publish(id: string, thumbnail?: string) {
    const d = await backend.publish(id, thumbnail);
    queryClient.setQueryData(keys.design(id), d);
    await refresh(['designs'], ['profile']);
    return d;
  },
  async unpublish(id: string) {
    const d = await backend.unpublish(id);
    queryClient.setQueryData(keys.design(id), d);
    await refresh(['designs'], ['profile']);
    return d;
  },
  async deleteDesign(id: string) {
    await backend.deleteDesign(id);
    queryClient.removeQueries({ queryKey: keys.design(id) });
    await refresh(['designs'], ['profile']);
  },
  async remix(id: string) {
    const d = await backend.remix(id);
    queryClient.setQueryData(keys.design(d.id), d);
    await refresh(['designs']);
    return d;
  },

  /** Like or unlike: the heart and the count change at once, and go back if it fails. */
  async setLike(design: Design, liked: boolean) {
    const before = queryClient.getQueryData<Set<string>>(keys.myLikes);
    const next = new Set(before ?? []);
    if (liked) next.add(design.id);
    else next.delete(design.id);
    queryClient.setQueryData(keys.myLikes, next);
    const delta = liked ? 1 : -1;
    patchCachedDesign(design.id, (d) => ({ ...d, likeCount: Math.max(0, d.likeCount + delta) }));
    try {
      await backend.setLike(design.id, liked);
    } catch (e) {
      queryClient.setQueryData(keys.myLikes, before);
      patchCachedDesign(design.id, (d) => ({ ...d, likeCount: Math.max(0, d.likeCount - delta) }));
      throw e;
    }
    void refresh(['profile']);
  },
  async setFollow(user: Pick<User, 'id' | 'handle'>, following: boolean) {
    const before = queryClient.getQueryData<Set<string>>(keys.myFollows);
    const next = new Set(before ?? []);
    if (following) next.add(user.id);
    else next.delete(user.id);
    queryClient.setQueryData(keys.myFollows, next);
    try {
      await backend.setFollow(user.id, following);
    } catch (e) {
      queryClient.setQueryData(keys.myFollows, before);
      throw e;
    }
    await refresh(['profile'], ['designs']);
  },

  async addComment(designId: string, text: string) {
    const c = await backend.addComment(designId, text);
    patchCachedDesign(designId, (d) => ({ ...d, commentCount: d.commentCount + 1 }));
    await refresh(keys.comments(designId));
    return c;
  },
  async deleteComment(designId: string, id: string) {
    await backend.deleteComment(id);
    patchCachedDesign(designId, (d) => ({ ...d, commentCount: Math.max(0, d.commentCount - 1) }));
    await refresh(keys.comments(designId));
  },
  async restoreComment(designId: string, id: string) {
    await backend.restoreComment(id);
    patchCachedDesign(designId, (d) => ({ ...d, commentCount: d.commentCount + 1 }));
    await refresh(keys.comments(designId));
  },
};
