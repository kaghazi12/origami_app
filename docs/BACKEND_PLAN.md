# Backend plan: Supabase + Vercel

Roadmap step 6 ("the site") has its whole frontend built on a browser-only store (`src/store/db.ts`, localStorage). This plan replaces that store with Supabase (Postgres, Auth, row-level security) and hosts the app on Vercel. Work happens on the `backend` branch.

## Where we start

- **The app is a static SPA** (Vite build, hash router, a Web Worker for physics). Vercel serves it as static files; there is no app server.
- **All data goes through one object, `db`** (`src/store/db.ts`), with a *synchronous* API: pages read with `useDb((d) => d.designs({...}))` and write with `db.createDesign(...)`. About 20 call sites in `src/pages` and `src/components`.
- **The rules a server must enforce already exist and are tested** (`origami-fold-engine/tests/store.test.ts`): sign in to change anything, only your own designs and comments, drafts private, comments only on published designs, no following yourself, size limits (`LIMITS` in `schema.ts`).
- **Bundled designs** are stored as references (`source: { type: 'bundled', id }`), so the library doesn't copy their files.

## The one big change: the data layer becomes asynchronous

Supabase calls are network requests, and Explore can't hold every design in memory, so `useDb` with whole-state selectors doesn't carry over as is. The plan:

1. **A `Backend` interface** (`src/store/backend.ts`), one async method per current `db` method (`listDesigns(query, cursor)`, `getDesign(id)`, `getDesignFile(id)`, `toggleLike(id)`, …), with two implementations:
   - `LocalBackend`: today's `Db` wrapped in promises. It keeps working offline and in tests, and it's what runs when no Supabase keys are set.
   - `SupabaseBackend`: the real one.
2. **TanStack Query** (`@tanstack/react-query`) for caching, deduplication, pagination and invalidation, behind hooks in `src/store/hooks.ts`: `useMe()`, `useDesign(id)`, `useDesignFile(id)`, `useDesigns(query)` (infinite list), `useProfile(handle)`, `useComments(designId)`, and mutations (`useToggleLike`, `useAddComment`, …).
3. **Optimistic updates** for likes, follows and comments (the heart fills at once and rolls back with an error toast if the server says no), so the UI keeps feeling as quick as it does now.
4. **Every page gains loading and error states.** Today data is always there; with a network it isn't. Skeleton cards on Explore, "Couldn't load this design. Try again" with a retry button.

Pages change from `useDb((d) => d.x(...))` to the hooks; the components (DesignCard, LikeButton, StepEditor…) mostly keep their props.

## Database (Postgres, in `supabase/migrations/`)

| Table | Columns (main ones) | Notes |
|---|---|---|
| `profiles` | `id uuid` = `auth.users.id`, `handle citext unique`, `name`, `bio`, `color`, `created_at`, `follower_count`, `following_count`, `likes_received` | Check constraints copy `LIMITS` and the handle rule `^[a-z0-9][a-z0-9._-]{1,23}$`. |
| `designs` | `id`, `kind`, `title`, `description`, `author_id`, `credit`, `difficulty`, `tags text[]`, `status`, `bundled_id` (null for uploaded/authored), `size`, `front`, `back`, `thumbnail` (small SVG), `remix_of` (on delete set null), `like_count`, `comment_count`, timestamps, `search tsvector` (generated) | Lists never read the file. |
| `design_files` | `design_id` (PK, on delete cascade), `data jsonb` | The design's file, only for designs that aren't bundled. A check keeps it under `LIMITS.designBytes`. Read only on the design, Learn, Crease pattern and editor pages. |
| `likes` | `design_id`, `user_id`, `created_at` (PK on both) | |
| `comments` | `id`, `design_id`, `author_id`, `text`, `created_at`, `deleted_at` | Soft delete, so the toast's **Undo** still works (it clears `deleted_at`). A scheduled job purges after a day. |
| `follows` | `follower_id`, `followee_id`, `created_at` | Check: not yourself. |

- **Counters** (`like_count`, `comment_count`, follower counts, likes received) are kept by triggers, so "Most liked" sorting and profile stats are single reads.
- **Indexes:** `(status, published_at desc, id)` for Newest, `(status, like_count desc, id)` for Most liked, `author_id`, a GIN index on `search`, and `follows(follower_id)`.
- **Pagination** is keyset (cursor = last row's sort key and id), not offset.

### Row-level security (the server's version of today's rules)

| Table | Read | Write |
|---|---|---|
| profiles | everyone | update your own row; insert only your own (`id = auth.uid()`) |
| designs | published, or your own | insert as yourself (always a draft); update and delete your own; `status` changes only through `publish`/`unpublish` |
| design_files | same as its design | same as its design |
| likes | everyone, on readable designs | insert and delete your own, published designs only |
| comments | on published designs, not deleted | insert as yourself on published designs; soft delete (and undo) your own or any on your own design |
| follows | everyone | insert and delete your own |

### Server functions (Postgres RPC, run as the caller)

- `remix_design(id)`: copies the design and its file into a new draft on the server (no 600 KB round trip through the browser).
- `publish_design(id, thumbnail)` / `unpublish_design(id)`: checks title, at least one step or crease, and the file's size, then sets `status` and `published_at`.
- `handle_available(handle)`: for the username check as you type (today's `usernameProblem`).
- `login_email(handle)`: the hidden sign-in email of a username (see Sign-in).
- `delete_comment(id)` / `restore_comment(id)`: soft delete and undo (within ten minutes), by the same rules as today.
- Lists (Explore, Following, profiles, search) are plain queries on `designs`; no function needed.

## Sign-in (Supabase Auth): username and password

No email. People sign up and sign in with a username and a password, nothing else.

- **How, with Supabase:** Supabase Auth needs an email behind every password account, so the app makes a hidden one from the username: `<username>@users.origami.invalid` (`.invalid` is reserved and never delivers mail). "Confirm email" is turned off in the project, so nothing is ever sent. People only see the username.
- **Sign up:** username, password (at least 8 characters), name, paper colour, all on one form. The profile row is created right after the account (or by a trigger on `auth.users`, so the two can't get out of step).
- **Sign in:** username and password. Wrong details get one message ("That username and password don't match"), which doesn't reveal which part was wrong.
- **Signing in** asks the database for the hidden email of that username (`login_email`, a read-only function), then signs in with it.
- **Changing your username** only changes the profile. The hidden email stays the one the account was made with, and `login_email` finds it from the new name. (Changing an auth email waits for a confirmation even with confirmations off, so the email is never changed.) In the Supabase dashboard, accounts show that first email.
- **Forgotten passwords:** with no email there's no reset link. A signed-in person can change their password in their profile. Someone locked out needs an admin, who resets it in the Supabase dashboard. The sign-in page says so.
- **Spam:** Supabase limits sign-ups per IP address. A CAPTCHA (Cloudflare Turnstile, which Supabase supports) can be added if bots appear.
- **Removed:** "Continue as" (picking any profile) and the made-up sample people. The local mode keeps both for development.
- **Your drafts from before:** on first sign-in, if this browser has drafts in the old local store, offer "Bring your 3 drafts from this browser" and upload them.

## Routing: move from `#/d/<id>` to `/d/<id>`

Recommended in this phase, before links get shared. Hash links never reach a server, so Vercel can't give a shared design a link preview (title and picture), and they look odd. With path routes:

- `vercel.json` rewrites every path to `index.html` (SPA fallback).
- Old `#/…` links redirect to their path once, on load.
- A later Vercel function (`api/og/[id]`) can serve the preview image and meta tags.

`router.ts` is the only file that knows about the hash today, so the change is contained.

## Hosting on Vercel

- **Framework preset:** Vite; build `npm run build`, output `dist/`.
- **Environment variables:** `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` (public by design; RLS protects the data). The service-role key is **never** a `VITE_` variable and never reaches the browser. It's used only by the seed script and CI.
- **Local Supabase** (Docker + Supabase CLI, `npx supabase start`) for development and the database tests.
- **Two hosted Supabase projects:** *staging* for Vercel preview deployments, *production* for the main deployment. Password sign-in has no redirects, so no auth URL lists are needed.
- **Migrations:** `supabase db push` from CI (GitHub Actions) on merge, or by hand at first.

## Seed data

- A script (`scripts/seed-supabase.ts`, run with the service-role key) creates the **Origami library** account and inserts every bundled design as a published reference (`bundled_id`, no file row), with credits as today.
- The sample people (Hana, Leo) and their likes and comments stay in local mode only.

## Validation and limits

- **Database checks:** text lengths, tag count, handle format, file size, enums.
- **Client:** keeps validating files before upload (`prepareFold`, `parseDesign`) and showing friendly errors.
- **Later (phase 7):** a Vercel function that runs the engine on an uploaded file (parse, compile, time limit) before publishing, so a broken file can't be published by skipping the client.
- **Viewers** already survive broken files ("This design's file can't be opened").

## Tests

- `store.test.ts` keeps testing `LocalBackend`.
- **RLS and RPC tests** (`supabase/tests/*.sql` with pgTAP, run by `supabase test db`): the same cases as `store.test.ts` (ownership, private drafts, comments only on published designs, no self-follow, soft delete and undo). These need the Supabase CLI with Docker, or a throwaway test project.
- **A browser smoke test** (the existing puppeteer flows) against the staging deployment: sign in, create, publish, like, comment, remix, delete.

## Phases

| # | What | Done when |
|---|---|---|
| 1 | **Setup.** Supabase projects, `supabase/` folder and CLI, env vars, `@supabase/supabase-js` and `@tanstack/react-query`, `vercel.json`, path routes | The app deploys to Vercel (still local data) and old `#/` links redirect |
| 2 | **Schema.** Migrations for tables, triggers, RLS, RPCs; pgTAP tests; seed script | **Done locally.** `npm run db:test` (43 checks) passes; `npm run generate:seed` writes the library designs |
| 3 | **Data layer.** `Backend` interface, `LocalBackend`, query hooks; every page moved to the hooks with loading and error states | The app works exactly as now on `LocalBackend`, and the axe and keyboard checks still pass |
| 4 | **Supabase backend and sign-in.** `SupabaseBackend`, username and password sign-up and sign-in, change username and password, sign out, session handling | You can sign up and sign in on local Supabase and edit your profile |
| 5 | **Designs.** Drafts with autosave, publish with thumbnail, unpublish, delete, remix RPC, files on the design, Learn, Crease pattern and editor pages, import of old local drafts | The full create, publish and remix flow works across two browsers |
| 6 | **Social and feeds.** Likes, comments (with undo), follows, Explore with search, sort, Following feed, pagination ("Load more"), profile tabs | The browser smoke test passes on staging |
| 7 | **Production.** Production project, domain, auth URLs, CI migrations, docs (`CLAUDE.md`, ROADMAP) | Live on Vercel |
| later | Server-side file validation, reporting and moderation, notifications, link previews, live comments (Realtime), rate limits | |

## Decisions (confirmed)

1. Path URLs: `/d/<id>`, `/u/<handle>`, `/learn`… instead of `#/…`. Old hash links redirect.
2. Username and password only, no email (see Sign-in).
3. The local mode (`LocalBackend`) stays for development and tests.
4. Local Supabase in Docker for development and the database tests. Docker Desktop (with WSL 2) must be installed before phase 2's tests run; phase 1 doesn't need it.
