/**
 * The Backend on this browser's localStorage (db.ts): the app with no Supabase keys, development
 * and tests. No passwords: you make a profile or continue as any profile in this browser.
 */
import type { Backend, CommentView, Design, DesignPatch, DesignQuery, NewDesign, Page, Profile, SignUp } from './backend';
import type { Db } from './db';
import { StoreError, type Comment, type DesignRecord, type User } from './schema';

export class LocalBackend implements Backend {
  readonly kind = 'local' as const;
  readonly passwords = false;
  /** Deleted comments, for undo (the local store deletes them outright). */
  private deleted = new Map<string, Comment>();

  constructor(private readonly db: Db) {}

  subscribe(onChange: () => void) {
    return this.db.subscribe(onChange);
  }

  private view(d: DesignRecord): Design {
    const original = d.remixOf ? this.db.design(d.remixOf) : null;
    return {
      ...d,
      author: this.db.user(d.authorId),
      likeCount: this.db.likeCount(d.id),
      commentCount: this.db.commentCount(d.id),
      ...(original ? { remixOfTitle: original.title } : {}),
    };
  }

  // ---------------------------------------------------------------- accounts
  async me() {
    return this.db.me;
  }
  async users() {
    return this.db.users();
  }
  async usernameProblem(handle: string) {
    return this.db.usernameProblem(handle, this.db.me?.id);
  }
  async signUp(p: SignUp) {
    return this.db.createUser({ handle: p.handle, name: p.name, color: p.color });
  }
  async signIn(id: string): Promise<User> {
    if (!this.db.user(id)) throw new StoreError('That profile doesn’t exist any more.');
    this.db.signIn(id);
    return this.db.me!;
  }
  async signOut() {
    this.db.signOut();
  }
  async changePassword(): Promise<void> {
    throw new StoreError('Profiles in this browser have no passwords.');
  }
  async updateProfile(patch: Partial<Pick<User, 'handle' | 'name' | 'bio' | 'color'>>) {
    return this.db.updateProfile(patch);
  }
  async profile(handle: string): Promise<Profile | null> {
    const u = this.db.userByHandle(handle);
    if (!u) return null;
    return { ...u, designCount: this.db.designs({ authorId: u.id }).length, followerCount: this.db.followerCount(u.id), followingCount: this.db.followingCount(u.id), likesReceived: this.db.likesReceived(u.id) };
  }

  // ---------------------------------------------------------------- designs
  async design(id: string) {
    const d = this.db.design(id);
    return d ? this.view(d) : null;
  }
  async designFile(d: DesignRecord) {
    return this.db.fileOf(d);
  }
  async designs(q: DesignQuery, cursor?: string | null, limit = 24): Promise<Page<Design>> {
    const me = this.db.me;
    let list = this.db.designs({
      authorId: q.authorId,
      includeDrafts: q.includeDrafts || q.draftsOnly,
      kind: q.kind,
      query: q.query,
      sort: q.sort,
      followedBy: q.followedBy,
      likedBy: q.likedBy,
    });
    if (q.draftsOnly) list = list.filter((d) => d.status === 'draft' && d.authorId === me?.id);
    if (q.remixOf) list = list.filter((d) => d.remixOf === q.remixOf);
    const start = cursor ? parseInt(cursor, 10) || 0 : 0;
    const items = list.slice(start, start + limit).map((d) => this.view(d));
    return { items, next: start + limit < list.length ? String(start + limit) : null };
  }
  async createDesign(p: NewDesign) {
    return this.view(this.db.createDesign(p as Parameters<Db['createDesign']>[0]));
  }
  async updateDesign(id: string, patch: DesignPatch) {
    return this.view(this.db.updateDesign(id, patch));
  }
  async publish(id: string) {
    const d = this.db.design(id);
    if (d && !d.title.trim()) throw new StoreError('Give the design a title first.');
    return this.view(this.db.publish(id));
  }
  async unpublish(id: string) {
    return this.view(this.db.unpublish(id));
  }
  async deleteDesign(id: string) {
    this.db.deleteDesign(id);
  }
  async remix(id: string) {
    return this.view(this.db.remix(id));
  }

  // ---------------------------------------------------------------- likes, comments, follows
  async myLikes() {
    const me = this.db.me;
    if (!me) return new Set<string>();
    return new Set(this.db.designs({ likedBy: me.id }).map((d) => d.id));
  }
  async myFollows() {
    const me = this.db.me;
    return new Set(me ? this.db.followingIds(me.id) : []);
  }
  async setLike(designId: string, liked: boolean) {
    if (this.db.likedByMe(designId) !== liked) this.db.toggleLike(designId);
  }
  async setFollow(userId: string, following: boolean) {
    if (this.db.isFollowing(userId) !== following) this.db.toggleFollow(userId);
  }
  async comments(designId: string): Promise<CommentView[]> {
    return this.db.comments(designId).map((c) => ({ ...c, author: this.db.user(c.authorId) }));
  }
  async addComment(designId: string, text: string) {
    const c = this.db.addComment(designId, text);
    return { ...c, author: this.db.user(c.authorId) };
  }
  async deleteComment(id: string) {
    const c = this.db.deleteComment(id);
    if (c) this.deleted.set(id, c);
  }
  async restoreComment(id: string) {
    const c = this.deleted.get(id);
    if (!c) throw new StoreError('That comment was deleted too long ago to bring back.');
    this.db.restoreComment(c);
    this.deleted.delete(id);
  }
}
