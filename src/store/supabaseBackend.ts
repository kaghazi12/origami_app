/**
 * The Backend on Supabase: Postgres through the Data API, with the rules in the database
 * (supabase/migrations: row-level security, column grants, and the functions called with rpc).
 *
 * Accounts are a username and a password. Supabase Auth needs an email, so each account has a
 * hidden one made from the username it was created with (<handle>@users.origami.invalid, never
 * mailed). Signing in looks that email up by username (login_email), so renamed people still sign
 * in with their new name. See docs/BACKEND_PLAN.md.
 */
import { createClient, type PostgrestError, type SupabaseClient } from '@supabase/supabase-js';
import type { Backend, CommentView, Design, DesignPatch, DesignQuery, NewDesign, Page, Profile, SignUp } from './backend';
import { LIMITS, StoreError, type DesignRecord, type User } from './schema';
import { resolveBundled } from './seed';

const HIDDEN_DOMAIN = 'users.origami.invalid';
const HANDLE = /^[a-z0-9][a-z0-9._-]*$/;
const PROFILE_COLS = 'id,handle,name,bio,color,created_at';
const DESIGN_COLS =
  'id,kind,title,description,author_id,credit,difficulty,tags,status,bundled_id,size,front,back,thumbnail,remix_of,like_count,comment_count,created_at,updated_at,published_at,' +
  `author:profiles!designs_author_id_fkey(${PROFILE_COLS}),original:remix_of(title)`;
const COMMENT_COLS = `id,design_id,author_id,text,created_at,author:profiles!comments_author_id_fkey(${PROFILE_COLS})`;

type Row = Record<string, unknown>;
const time = (s: unknown) => (typeof s === 'string' ? Date.parse(s) : 0);

function toUser(r: Row | null | undefined): User | null {
  if (!r) return null;
  return { id: r.id as string, handle: r.handle as string, name: r.name as string, bio: (r.bio as string) ?? '', color: r.color as string, createdAt: time(r.created_at) };
}

function toDesign(r: Row): Design {
  const original = r.original as { title?: string } | null;
  return {
    id: r.id as string,
    kind: r.kind as Design['kind'],
    title: r.title as string,
    description: (r.description as string) ?? '',
    authorId: r.author_id as string,
    credit: (r.credit as string) ?? undefined,
    difficulty: (r.difficulty as Design['difficulty']) ?? undefined,
    tags: (r.tags as string[]) ?? [],
    source: r.bundled_id ? { type: 'bundled', id: r.bundled_id as string } : { type: 'stored' },
    status: r.status as Design['status'],
    createdAt: time(r.created_at),
    updatedAt: time(r.updated_at),
    publishedAt: r.published_at ? time(r.published_at) : undefined,
    remixOf: (r.remix_of as string) ?? undefined,
    size: (r.size as number) ?? 0,
    front: (r.front as string) ?? undefined,
    back: (r.back as string) ?? undefined,
    thumbnail: (r.thumbnail as string) ?? undefined,
    author: toUser(r.author as Row),
    likeCount: (r.like_count as number) ?? 0,
    commentCount: (r.comment_count as number) ?? 0,
    ...(original?.title ? { remixOfTitle: original.title } : {}),
  };
}

/** Database errors in words a person can act on. The database's own functions already say it plainly. */
function fail(e: PostgrestError | Error | null, fallback = 'That didn’t work.'): never {
  if (!e) throw new StoreError(fallback);
  const pg = e as PostgrestError;
  const msg = e.message ?? '';
  if (/Failed to fetch|NetworkError|fetch failed/i.test(msg)) throw new Error('Can’t reach the server. Check your connection.');
  if (pg.code && ['42501', '22023', 'P0002'].includes(pg.code) && !/violates|permission denied|policy/i.test(msg)) throw new StoreError(msg);
  if (pg.code === '42501' || /row-level security|permission denied/i.test(msg)) throw new StoreError('You can’t do that.');
  if (pg.code === '23514') throw new StoreError('Something there is too long or not allowed.');
  if (pg.code === '23505') throw new StoreError('That already exists.');
  if (pg.code === 'PGRST116') throw new StoreError('That doesn’t exist any more.');
  throw new Error(msg || fallback);
}

function checkDesign(p: { title?: string; description?: string; tags?: string[] }) {
  if (p.title !== undefined && p.title.length > LIMITS.titleLength) throw new StoreError(`Titles can be at most ${LIMITS.titleLength} characters.`);
  if (p.description !== undefined && p.description.length > LIMITS.descriptionLength) {
    throw new StoreError(`Descriptions can be at most ${LIMITS.descriptionLength} characters.`);
  }
  if (p.tags && p.tags.length > LIMITS.tags) throw new StoreError(`Use at most ${LIMITS.tags} tags.`);
}

function checkFile(data: unknown) {
  const bytes = JSON.stringify(data ?? null).length;
  if (bytes > LIMITS.designBytes) {
    throw new StoreError(`This file is ${Math.round(bytes / 1000)} KB; designs can be at most ${LIMITS.designBytes / 1000} KB.`);
  }
}

/** Format problems with a username, before asking the server whether it's taken. */
function handleFormatProblem(h: string): string | null {
  if (h.length < 2) return 'Your username needs at least 2 characters.';
  if (h.length > LIMITS.handleLength) return `Your username can be at most ${LIMITS.handleLength} characters.`;
  if (!HANDLE.test(h)) return 'Use only lowercase letters, numbers, dots, dashes and underscores in your username.';
  return null;
}

export class SupabaseBackend implements Backend {
  readonly kind = 'supabase' as const;
  readonly passwords = true;
  private readonly sb: SupabaseClient;

  constructor(url: string, publishableKey: string) {
    this.sb = createClient(url, publishableKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false, storageKey: 'origami.auth' },
    });
  }

  subscribe(onChange: () => void) {
    // signing in or out here or in another tab
    const { data } = this.sb.auth.onAuthStateChange((event) => {
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT' || event === 'USER_UPDATED') onChange();
    });
    return () => data.subscription.unsubscribe();
  }

  private async myId(): Promise<string | null> {
    const { data } = await this.sb.auth.getSession();
    return data.session?.user.id ?? null;
  }

  private async requireId(): Promise<string> {
    const id = await this.myId();
    if (!id) throw new StoreError('Sign in to do that.');
    return id;
  }

  // ---------------------------------------------------------------- accounts
  async me(): Promise<User | null> {
    const id = await this.myId();
    if (!id) return null;
    const { data, error } = await this.sb.from('profiles').select(PROFILE_COLS).eq('id', id).maybeSingle();
    if (error) fail(error);
    return toUser(data);
  }

  async users(): Promise<User[]> {
    return [];
  }

  async usernameProblem(handle: string): Promise<string | null> {
    const h = handle.trim().toLowerCase();
    const format = handleFormatProblem(h);
    if (format) return format;
    const { data, error } = await this.sb.rpc('handle_available', { handle: h });
    if (error) fail(error);
    return data ? null : `@${h} is taken. Try another username.`;
  }

  async signUp(p: SignUp): Promise<User> {
    const handle = p.handle.trim().toLowerCase();
    const problem = await this.usernameProblem(handle);
    if (problem) throw new StoreError(problem);
    if (!p.name.trim()) throw new StoreError('Add your name.');
    if (!p.password || p.password.length < 8) throw new StoreError('Use at least 8 characters for your password.');
    const { data, error } = await this.sb.auth.signUp({
      email: `${handle}@${HIDDEN_DOMAIN}`,
      password: p.password,
      options: { data: { handle, name: p.name.trim().slice(0, LIMITS.nameLength), color: p.color } },
    });
    if (error) {
      if (/already registered|already exists|saving new user/i.test(error.message)) throw new StoreError(`@${handle} was just taken. Try another username.`);
      if (/password/i.test(error.message)) throw new StoreError(error.message);
      throw new Error(error.message);
    }
    if (!data.session) throw new StoreError('Your account was made, but signing in needs confirming. Ask the site’s admin.');
    const me = await this.me();
    if (!me) throw new Error('Your account was made, but its profile is missing.');
    return me;
  }

  async signIn(handle: string, password?: string): Promise<User> {
    const wrong = 'That username and password don’t match.';
    const { data: email, error } = await this.sb.rpc('login_email', { handle: handle.trim().toLowerCase() });
    if (error) fail(error);
    if (!email || !password) throw new StoreError(wrong);
    const r = await this.sb.auth.signInWithPassword({ email: email as string, password });
    if (r.error) {
      if (/invalid login|credentials/i.test(r.error.message)) throw new StoreError(wrong);
      throw new Error(r.error.message);
    }
    const me = await this.me();
    if (!me) throw new StoreError(wrong);
    return me;
  }

  async signOut() {
    const { error } = await this.sb.auth.signOut();
    if (error) throw new Error(error.message);
  }

  async changePassword(password: string) {
    if (password.length < 8) throw new StoreError('Use at least 8 characters for your password.');
    await this.requireId();
    const { error } = await this.sb.auth.updateUser({ password });
    if (error) throw new StoreError(error.message);
  }

  async updateProfile(patch: Partial<Pick<User, 'handle' | 'name' | 'bio' | 'color'>>): Promise<User> {
    const id = await this.requireId();
    const row: Row = {};
    if (patch.handle !== undefined) {
      const h = patch.handle.trim().toLowerCase();
      const me = await this.me();
      if (h !== me?.handle) {
        const problem = await this.usernameProblem(h);
        if (problem) throw new StoreError(problem);
      }
      row.handle = h;
    }
    if (patch.name !== undefined) {
      if (!patch.name.trim()) throw new StoreError('Add your name.');
      if (patch.name.length > LIMITS.nameLength) throw new StoreError(`Your name can be at most ${LIMITS.nameLength} characters.`);
      row.name = patch.name.trim();
    }
    if (patch.bio !== undefined) {
      if (patch.bio.length > LIMITS.bioLength) throw new StoreError(`Your bio can be at most ${LIMITS.bioLength} characters.`);
      row.bio = patch.bio;
    }
    if (patch.color !== undefined) row.color = patch.color;
    const { data, error } = await this.sb.from('profiles').update(row).eq('id', id).select(PROFILE_COLS).single();
    if (error) fail(error);
    return toUser(data)!;
  }

  async profile(handle: string): Promise<Profile | null> {
    const { data, error } = await this.sb
      .from('profiles')
      .select(`${PROFILE_COLS},follower_count,following_count,likes_received`)
      .eq('handle', handle.trim().toLowerCase())
      .maybeSingle();
    if (error) fail(error);
    if (!data) return null;
    const { count, error: e2 } = await this.sb.from('designs').select('id', { count: 'exact', head: true }).eq('author_id', data.id).eq('status', 'published');
    if (e2) fail(e2);
    return {
      ...toUser(data)!,
      designCount: count ?? 0,
      followerCount: data.follower_count ?? 0,
      followingCount: data.following_count ?? 0,
      likesReceived: data.likes_received ?? 0,
    };
  }

  // ---------------------------------------------------------------- designs
  async design(id: string): Promise<Design | null> {
    const { data, error } = await this.sb.from('designs').select(DESIGN_COLS).eq('id', id).maybeSingle();
    if (error) fail(error);
    return data ? toDesign(data as unknown as Row) : null;
  }

  async designFile(d: DesignRecord): Promise<unknown> {
    if (d.source.type === 'bundled') return resolveBundled(d.source.id);
    if (d.source.type === 'inline') return d.source.data;
    const { data, error } = await this.sb.from('design_files').select('data').eq('design_id', d.id).maybeSingle();
    if (error) fail(error);
    if (!data) throw new StoreError('This design has no file.');
    return data.data;
  }

  async designs(q: DesignQuery, cursor?: string | null, limit = 24): Promise<Page<Design>> {
    const me = await this.myId();
    let query = this.sb.from('designs').select(DESIGN_COLS);
    if (q.draftsOnly) {
      if (!me || q.authorId !== me) return { items: [], next: null };
      query = query.eq('status', 'draft').eq('author_id', me);
    } else if (q.includeDrafts && q.authorId && q.authorId === me) {
      query = query.eq('author_id', me);
    } else {
      query = query.eq('status', 'published');
      if (q.authorId) query = query.eq('author_id', q.authorId);
    }
    if (q.kind) query = query.eq('kind', q.kind);
    if (q.remixOf) query = query.eq('remix_of', q.remixOf);
    if (q.query?.trim()) query = query.textSearch('search', q.query.trim(), { type: 'websearch', config: 'english' });
    if (q.followedBy) {
      const { data, error } = await this.sb.from('follows').select('followee_id').eq('follower_id', q.followedBy).limit(1000);
      if (error) fail(error);
      const ids = (data ?? []).map((r) => r.followee_id as string);
      if (!ids.length) return { items: [], next: null };
      query = query.in('author_id', ids);
    }
    if (q.likedBy) {
      const { data, error } = await this.sb.from('likes').select('design_id').eq('user_id', q.likedBy).order('created_at', { ascending: false }).limit(1000);
      if (error) fail(error);
      const ids = (data ?? []).map((r) => r.design_id as string);
      if (!ids.length) return { items: [], next: null };
      query = query.in('id', ids);
    }
    if (q.sort === 'popular') query = query.order('like_count', { ascending: false });
    if (q.draftsOnly) query = query.order('updated_at', { ascending: false });
    else query = query.order('published_at', { ascending: false, nullsFirst: false }).order('updated_at', { ascending: false });
    query = query.order('id', { ascending: false });
    const start = cursor ? parseInt(cursor, 10) || 0 : 0;
    // one extra row says whether there's another page
    const { data, error } = await query.range(start, start + limit);
    if (error) fail(error);
    const rows = (data ?? []) as unknown as Row[];
    return { items: rows.slice(0, limit).map(toDesign), next: rows.length > limit ? String(start + limit) : null };
  }

  private async writeFile(id: string, data: unknown) {
    checkFile(data);
    const up = await this.sb.from('design_files').update({ data }).eq('design_id', id).select('design_id');
    if (up.error) fail(up.error);
    if (up.data?.length) return;
    const ins = await this.sb.from('design_files').insert({ design_id: id, data });
    if (ins.error) fail(ins.error);
  }

  async createDesign(p: NewDesign): Promise<Design> {
    await this.requireId();
    checkDesign(p);
    // a server keeps its own copy of a bundled file, so the draft can be changed
    const data = p.source.type === 'bundled' ? resolveBundled(p.source.id) : p.source.type === 'inline' ? p.source.data : null;
    if (data !== null && data !== undefined) checkFile(data);
    const { data: row, error } = await this.sb
      .from('designs')
      .insert({
        kind: p.kind,
        title: p.title.trim(),
        description: (p.description ?? '').trim(),
        credit: p.credit ?? null,
        difficulty: p.difficulty ?? null,
        tags: p.tags ?? [],
        size: p.size ?? 0,
        front: p.front ?? null,
        back: p.back ?? null,
      })
      .select('id')
      .single();
    if (error) fail(error);
    if (data !== null && data !== undefined) await this.writeFile(row.id, data);
    return (await this.design(row.id))!;
  }

  async updateDesign(id: string, patch: DesignPatch): Promise<Design> {
    await this.requireId();
    checkDesign(patch);
    // the file first: the record's update below stamps updated_at, which keys the file cache
    if (patch.source) await this.writeFile(id, patch.source.data);
    const row: Row = {};
    if (patch.kind !== undefined) row.kind = patch.kind;
    if (patch.title !== undefined) row.title = patch.title.trim();
    if (patch.description !== undefined) row.description = patch.description.trim();
    if ('credit' in patch) row.credit = patch.credit ?? null;
    if ('difficulty' in patch) row.difficulty = patch.difficulty ?? null;
    if (patch.tags !== undefined) row.tags = patch.tags;
    if (patch.size !== undefined) row.size = patch.size;
    if ('front' in patch) row.front = patch.front ?? null;
    if ('back' in patch) row.back = patch.back ?? null;
    if (!Object.keys(row).length && patch.source) row.size = (patch.source.data as { steps?: unknown[] })?.steps?.length ?? undefined;
    if (Object.keys(row).length) {
      const { data, error } = await this.sb.from('designs').update(row).eq('id', id).select('id');
      if (error) fail(error);
      if (!data?.length) throw new StoreError('Only the person who made this design can change it.');
    }
    const d = await this.design(id);
    if (!d) throw new StoreError('That design doesn’t exist any more.');
    return d;
  }

  async publish(id: string, thumbnail?: string): Promise<Design> {
    const { error } = await this.sb.rpc('publish_design', { design: id, thumbnail: thumbnail ?? null });
    if (error) fail(error);
    return (await this.design(id))!;
  }

  async unpublish(id: string): Promise<Design> {
    const { error } = await this.sb.rpc('unpublish_design', { design: id });
    if (error) fail(error);
    return (await this.design(id))!;
  }

  async deleteDesign(id: string) {
    await this.requireId();
    const { data, error } = await this.sb.from('designs').delete().eq('id', id).select('id');
    if (error) fail(error);
    if (!data?.length) throw new StoreError('Only the person who made this design can delete it.');
  }

  async remix(id: string): Promise<Design> {
    await this.requireId();
    const { data, error } = await this.sb.rpc('remix_design', { design: id });
    if (error) fail(error);
    return (await this.design((data as unknown as Row).id as string))!;
  }

  // ---------------------------------------------------------------- likes, comments, follows
  async myLikes(): Promise<Set<string>> {
    const me = await this.myId();
    if (!me) return new Set();
    const { data, error } = await this.sb.from('likes').select('design_id').eq('user_id', me).limit(5000);
    if (error) fail(error);
    return new Set((data ?? []).map((r) => r.design_id as string));
  }

  async myFollows(): Promise<Set<string>> {
    const me = await this.myId();
    if (!me) return new Set();
    const { data, error } = await this.sb.from('follows').select('followee_id').eq('follower_id', me).limit(5000);
    if (error) fail(error);
    return new Set((data ?? []).map((r) => r.followee_id as string));
  }

  async setLike(designId: string, liked: boolean) {
    const me = await this.requireId();
    if (liked) {
      const { error } = await this.sb.from('likes').insert({ design_id: designId });
      if (error && error.code !== '23505') fail(error);
    } else {
      const { error } = await this.sb.from('likes').delete().eq('design_id', designId).eq('user_id', me);
      if (error) fail(error);
    }
  }

  async setFollow(userId: string, following: boolean) {
    const me = await this.requireId();
    if (userId === me) throw new StoreError('You can’t follow yourself.');
    if (following) {
      const { error } = await this.sb.from('follows').insert({ followee_id: userId });
      if (error && error.code !== '23505') fail(error);
    } else {
      const { error } = await this.sb.from('follows').delete().eq('follower_id', me).eq('followee_id', userId);
      if (error) fail(error);
    }
  }

  private toComment(r: Row): CommentView {
    return {
      id: r.id as string,
      designId: r.design_id as string,
      authorId: r.author_id as string,
      text: r.text as string,
      createdAt: time(r.created_at),
      author: toUser(r.author as Row),
    };
  }

  async comments(designId: string): Promise<CommentView[]> {
    const { data, error } = await this.sb.from('comments').select(COMMENT_COLS).eq('design_id', designId).order('created_at').limit(500);
    if (error) fail(error);
    return ((data ?? []) as unknown as Row[]).map((r) => this.toComment(r));
  }

  async addComment(designId: string, text: string): Promise<CommentView> {
    await this.requireId();
    const t = text.trim();
    if (!t) throw new StoreError('Write something first.');
    if (t.length > LIMITS.commentLength) throw new StoreError(`Comments can be at most ${LIMITS.commentLength} characters.`);
    const { data, error } = await this.sb.from('comments').insert({ design_id: designId, text: t }).select(COMMENT_COLS).single();
    if (error) {
      if (/row-level security/i.test(error.message)) throw new StoreError('You can comment once the design is published.');
      fail(error);
    }
    return this.toComment(data as unknown as Row);
  }

  async deleteComment(id: string) {
    const { error } = await this.sb.rpc('delete_comment', { comment: id });
    if (error) fail(error);
  }

  async restoreComment(id: string) {
    const { error } = await this.sb.rpc('restore_comment', { comment: id });
    if (error) fail(error);
  }
}
