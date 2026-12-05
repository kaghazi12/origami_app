/**
 * What the pages need from the site's data, as one async interface with two implementations:
 *
 *   LocalBackend     (localBackend.ts)    this browser's localStorage: development, tests, and the
 *                                         app with no Supabase keys
 *   SupabaseBackend  (supabaseBackend.ts) the real site: Postgres with row-level security
 *
 * Pages don't call it directly: they use the hooks in hooks.ts (cached with TanStack Query). The
 * rules (who may change what) are enforced by the backend: db.ts for local, the database for
 * Supabase (supabase/migrations). Errors a person should read are StoreErrors.
 */
import type { Comment, DesignKind, DesignRecord, DesignSource, Difficulty, User } from './schema';

/** A design as the pages see it: the record, who made it, and its counts. */
export interface Design extends DesignRecord {
  author: User | null;
  likeCount: number;
  commentCount: number;
  /** Title of the design this one was remixed from, when that's still visible. */
  remixOfTitle?: string;
}

/** A profile page: the person and their counts. */
export interface Profile extends User {
  /** Published designs. */
  designCount: number;
  followerCount: number;
  followingCount: number;
  likesReceived: number;
}

export interface CommentView extends Comment {
  author: User | null;
}

export interface DesignQuery {
  /** One person's designs. With includeDrafts (and it's you), their drafts too. */
  authorId?: string;
  includeDrafts?: boolean;
  /** Only drafts (your own; needs authorId = you). */
  draftsOnly?: boolean;
  kind?: DesignKind;
  /** Words to find in the title, description, tags or credit. */
  query?: string;
  sort?: 'new' | 'popular';
  /** Only designs by people this person follows. */
  followedBy?: string;
  /** Only designs this person liked. */
  likedBy?: string;
  /** Only remixes of this design. */
  remixOf?: string;
}

/** One page of a list, and where the next one starts (null at the end). */
export interface Page<T> {
  items: T[];
  next: string | null;
}

export interface NewDesign {
  kind: DesignKind;
  title: string;
  description?: string;
  credit?: string;
  difficulty?: Difficulty;
  tags?: string[];
  /** The file, or which bundled design it is (a server stores a copy of bundled files). */
  source: DesignSource;
  size?: number;
  front?: string;
  back?: string;
}

export type DesignPatch = Partial<Omit<NewDesign, 'kind' | 'source'>> & { kind?: DesignKind; source?: { type: 'inline'; data: unknown } };

export interface SignUp {
  handle: string;
  name: string;
  color: string;
  /** Required by backends with passwords (Supabase); ignored by the local one. */
  password?: string;
}

export interface Backend {
  readonly kind: 'local' | 'supabase';
  /** Signing in needs a password (Supabase), or you pick any profile in this browser (local). */
  readonly passwords: boolean;

  /** Called when data changes outside this tab's own calls (another tab, sign-in elsewhere). */
  subscribe(onChange: () => void): () => void;

  // ---------------------------------------------------------------- accounts
  me(): Promise<User | null>;
  /** Everyone, for the local "continue as" list. Supabase returns []. */
  users(): Promise<User[]>;
  /** What's wrong with a username, or null (format and whether it's taken). */
  usernameProblem(handle: string): Promise<string | null>;
  signUp(p: SignUp): Promise<User>;
  /** By username and password (Supabase), or by user id with no password (local). */
  signIn(handleOrId: string, password?: string): Promise<User>;
  signOut(): Promise<void>;
  changePassword(password: string): Promise<void>;
  updateProfile(patch: Partial<Pick<User, 'handle' | 'name' | 'bio' | 'color'>>): Promise<User>;
  profile(handle: string): Promise<Profile | null>;

  // ---------------------------------------------------------------- designs
  design(id: string): Promise<Design | null>;
  /** The design's file (step design JSON or FOLD). */
  designFile(d: DesignRecord): Promise<unknown>;
  designs(q: DesignQuery, cursor?: string | null, limit?: number): Promise<Page<Design>>;
  createDesign(p: NewDesign): Promise<Design>;
  updateDesign(id: string, patch: DesignPatch): Promise<Design>;
  publish(id: string, thumbnail?: string): Promise<Design>;
  unpublish(id: string): Promise<Design>;
  deleteDesign(id: string): Promise<void>;
  remix(id: string): Promise<Design>;

  // ---------------------------------------------------------------- likes, comments, follows
  /** Ids of the designs you like (empty when signed out). */
  myLikes(): Promise<Set<string>>;
  /** Ids of the people you follow (empty when signed out). */
  myFollows(): Promise<Set<string>>;
  setLike(designId: string, liked: boolean): Promise<void>;
  setFollow(userId: string, following: boolean): Promise<void>;
  comments(designId: string): Promise<CommentView[]>;
  addComment(designId: string, text: string): Promise<CommentView>;
  /** Your own, or any on your own design. restoreComment undoes it (for a while). */
  deleteComment(id: string): Promise<void>;
  restoreComment(id: string): Promise<void>;
}
