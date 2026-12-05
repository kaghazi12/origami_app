-- The site's data: profiles, designs (and their files), likes, comments, follows.
--
-- This is the server's version of src/store/db.ts. The same rules apply (see
-- origami-fold-engine/tests/store.test.ts and supabase/tests/database/):
--   * sign in to change anything; you change only your own profile, designs and likes
--   * drafts are private to their author
--   * comments only on published designs; you delete your own, or any on your own design
--   * no following yourself; text and file sizes are limited (LIMITS in src/store/schema.ts)
--
-- Browsers use the anon / authenticated roles through the Data API. Those roles get only the
-- columns they may write (column grants), and row-level security decides which rows. Counters,
-- publishing, remixing and comment deletion change through the triggers and functions below.

-- ------------------------------------------------------------------------------------------------
-- types and helpers

create type public.design_kind as enum ('steps', 'pattern');
create type public.design_status as enum ('draft', 'published');
create type public.difficulty as enum ('beginner', 'intermediate', 'advanced', 'expert');

/** A short random id for links: 12 URL-safe characters. */
create function public.new_id() returns text
language sql volatile
set search_path = ''
as $$ select translate(encode(extensions.gen_random_bytes(9), 'base64'), '+/', '-_') $$;

/** Tags as one string, for the search index (generated columns need an immutable function). */
create function public.tags_text(tags text[]) returns text
language sql immutable
set search_path = ''
as $$ select coalesce(array_to_string(tags, ' '), '') $$;

-- ------------------------------------------------------------------------------------------------
-- profiles: one per account, created with the account (trigger on auth.users below)

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9][a-z0-9._-]{1,23}$'),
  name text not null check (char_length(btrim(name)) between 1 and 40),
  bio text not null default '' check (char_length(bio) <= 280),
  color text not null default '#2f56c8' check (color ~ '^#[0-9a-fA-F]{6}$'),
  created_at timestamptz not null default now(),
  follower_count integer not null default 0,
  following_count integer not null default 0,
  likes_received integer not null default 0
);

-- ------------------------------------------------------------------------------------------------
-- designs: everything a card or a list needs. The file itself is in design_files (or bundled).

create table public.designs (
  id text primary key default public.new_id() check (id ~ '^[A-Za-z0-9_-]{1,64}$'),
  kind public.design_kind not null,
  title text not null default '' check (char_length(title) <= 80),
  description text not null default '' check (char_length(description) <= 1000),
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  credit text check (credit is null or char_length(credit) <= 80),
  difficulty public.difficulty,
  tags text[] not null default '{}' check (cardinality(tags) <= 8),
  status public.design_status not null default 'draft',
  -- one of the designs that ship with the app ('step:crane', 'pattern:box'); its file isn't stored
  bundled_id text check (bundled_id is null or bundled_id ~ '^(step|pattern):[A-Za-z0-9_.-]+$'),
  -- step count (steps) or crease count (pattern), for cards
  size integer not null default 0 check (size between 0 and 100000),
  front text check (front is null or front ~ '^#[0-9a-fA-F]{6}$'),
  back text check (back is null or back ~ '^#[0-9a-fA-F]{6}$'),
  -- a small SVG of the model, made when it's published, so lists never load files
  thumbnail text check (thumbnail is null or octet_length(thumbnail) <= 40000),
  remix_of text references public.designs (id) on delete set null,
  like_count integer not null default 0,
  comment_count integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  search tsvector generated always as (
    setweight(to_tsvector('english'::regconfig, title), 'A') ||
    setweight(to_tsvector('english'::regconfig, public.tags_text(tags)), 'A') ||
    setweight(to_tsvector('english'::regconfig, coalesce(credit, '')), 'B') ||
    setweight(to_tsvector('english'::regconfig, description), 'C')
  ) stored
);

create index designs_newest on public.designs (status, published_at desc, id);
create index designs_popular on public.designs (status, like_count desc, id);
create index designs_author on public.designs (author_id, updated_at desc);
create index designs_remix_of on public.designs (remix_of) where remix_of is not null;
create index designs_search on public.designs using gin (search);

create table public.design_files (
  design_id text primary key references public.designs (id) on delete cascade,
  data jsonb not null check (octet_length(data::text) <= 600000),
  updated_at timestamptz not null default now()
);

-- ------------------------------------------------------------------------------------------------
-- likes, comments, follows

create table public.likes (
  design_id text not null references public.designs (id) on delete cascade,
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (design_id, user_id)
);
create index likes_user on public.likes (user_id, created_at desc);

create table public.comments (
  id text primary key default public.new_id(),
  design_id text not null references public.designs (id) on delete cascade,
  author_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  text text not null check (char_length(btrim(text)) between 1 and 1000),
  created_at timestamptz not null default now(),
  -- soft delete, so "Undo" can bring a comment back (restore_comment)
  deleted_at timestamptz
);
create index comments_design on public.comments (design_id, created_at) where deleted_at is null;

create table public.follows (
  follower_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  followee_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (follower_id, followee_id),
  check (follower_id <> followee_id)
);
create index follows_followee on public.follows (followee_id);

-- ------------------------------------------------------------------------------------------------
-- who may touch which columns (row-level security below decides which rows)

revoke all on public.profiles, public.designs, public.design_files, public.likes, public.comments, public.follows from anon, authenticated;

grant select on public.profiles, public.designs, public.likes, public.comments, public.follows, public.design_files to anon, authenticated;
grant update (handle, name, bio, color) on public.profiles to authenticated;
grant insert (kind, title, description, credit, difficulty, tags, size, front, back) on public.designs to authenticated;
grant update (kind, title, description, credit, difficulty, tags, size, front, back) on public.designs to authenticated;
grant delete on public.designs to authenticated;
grant insert (design_id, data), update (data) on public.design_files to authenticated;
grant insert (design_id), delete on public.likes to authenticated;
grant insert (design_id, text) on public.comments to authenticated;
grant insert (followee_id), delete on public.follows to authenticated;

alter table public.profiles enable row level security;
alter table public.designs enable row level security;
alter table public.design_files enable row level security;
alter table public.likes enable row level security;
alter table public.comments enable row level security;
alter table public.follows enable row level security;

/** Can the caller see this design: published, or their own. */
create function public.can_read_design(design text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.designs d
    where d.id = design and (d.status = 'published' or d.author_id = (select auth.uid()))
  )
$$;

create function public.is_published(design text) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.designs d where d.id = design and d.status = 'published') $$;

create function public.owns_design(design text) returns boolean
language sql stable security definer
set search_path = ''
as $$ select exists (select 1 from public.designs d where d.id = design and d.author_id = (select auth.uid())) $$;

create policy "profiles are public" on public.profiles for select using (true);
create policy "you edit your own profile" on public.profiles for update to authenticated
  using (id = (select auth.uid())) with check (id = (select auth.uid()));

create policy "published designs and your own drafts" on public.designs for select
  using (status = 'published' or author_id = (select auth.uid()));
create policy "you add designs as yourself" on public.designs for insert to authenticated
  with check (author_id = (select auth.uid()));
create policy "you edit your own designs" on public.designs for update to authenticated
  using (author_id = (select auth.uid())) with check (author_id = (select auth.uid()));
create policy "you delete your own designs" on public.designs for delete to authenticated
  using (author_id = (select auth.uid()));

create policy "files of designs you can see" on public.design_files for select using (public.can_read_design(design_id));
create policy "files of your own designs" on public.design_files for insert to authenticated with check (public.owns_design(design_id));
create policy "you replace your own files" on public.design_files for update to authenticated
  using (public.owns_design(design_id)) with check (public.owns_design(design_id));

create policy "likes on published designs" on public.likes for select using (public.is_published(design_id));
create policy "you like published designs" on public.likes for insert to authenticated
  with check (user_id = (select auth.uid()) and public.is_published(design_id));
create policy "you take back your likes" on public.likes for delete to authenticated using (user_id = (select auth.uid()));

create policy "comments on published designs" on public.comments for select
  using (deleted_at is null and public.is_published(design_id));
create policy "you comment on published designs" on public.comments for insert to authenticated
  with check (author_id = (select auth.uid()) and public.is_published(design_id));

create policy "follows are public" on public.follows for select using (true);
create policy "you follow others" on public.follows for insert to authenticated with check (follower_id = (select auth.uid()));
create policy "you unfollow" on public.follows for delete to authenticated using (follower_id = (select auth.uid()));

-- ------------------------------------------------------------------------------------------------
-- triggers: profile with the account, timestamps, counters

/**
 * Every account gets its profile from the sign-up's metadata (handle, name, color). A bad or taken
 * handle fails the sign-up; the app checks handle_available() first so that's rare.
 */
create function public.create_profile_for_user() returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, handle, name, color)
  values (
    new.id,
    lower(new.raw_user_meta_data ->> 'handle'),
    coalesce(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), new.raw_user_meta_data ->> 'handle'),
    coalesce(new.raw_user_meta_data ->> 'color', '#2f56c8')
  );
  return new;
end;
$$;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.create_profile_for_user();

create function public.touch_updated_at() returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;
create trigger designs_touch before update on public.designs for each row execute function public.touch_updated_at();
create trigger design_files_touch before update on public.design_files for each row execute function public.touch_updated_at();

create function public.count_likes() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  delta integer := case when tg_op = 'INSERT' then 1 else -1 end;
  row_ public.likes := case when tg_op = 'INSERT' then new else old end;
  author uuid;
begin
  update public.designs set like_count = greatest(0, like_count + delta) where id = row_.design_id returning author_id into author;
  if author is not null then
    update public.profiles set likes_received = greatest(0, likes_received + delta) where id = author;
  end if;
  return null;
end;
$$;
create trigger likes_count after insert or delete on public.likes for each row execute function public.count_likes();

create function public.count_comments() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  delta integer := 0;
  design text;
begin
  if tg_op = 'INSERT' then
    delta := case when new.deleted_at is null then 1 else 0 end; design := new.design_id;
  elsif tg_op = 'DELETE' then
    delta := case when old.deleted_at is null then -1 else 0 end; design := old.design_id;
  else
    delta := (case when new.deleted_at is null then 1 else 0 end) - (case when old.deleted_at is null then 1 else 0 end);
    design := new.design_id;
  end if;
  if delta <> 0 then
    update public.designs set comment_count = greatest(0, comment_count + delta) where id = design;
  end if;
  return null;
end;
$$;
create trigger comments_count after insert or delete or update of deleted_at on public.comments
  for each row execute function public.count_comments();

create function public.count_follows() returns trigger
language plpgsql security definer
set search_path = ''
as $$
declare
  delta integer := case when tg_op = 'INSERT' then 1 else -1 end;
  row_ public.follows := case when tg_op = 'INSERT' then new else old end;
begin
  update public.profiles set following_count = greatest(0, following_count + delta) where id = row_.follower_id;
  update public.profiles set follower_count = greatest(0, follower_count + delta) where id = row_.followee_id;
  return null;
end;
$$;
create trigger follows_count after insert or delete on public.follows for each row execute function public.count_follows();

-- ------------------------------------------------------------------------------------------------
-- functions the app calls (rpc). Each checks the caller itself; errors carry the message the app
-- shows, in the same words as src/store/db.ts.

create function public.handle_available(handle text) returns boolean
language sql stable security definer
set search_path = ''
as $$
  select not exists (
    select 1 from public.profiles p
    where p.handle = lower(btrim(handle_available.handle)) and p.id is distinct from (select auth.uid())
  )
$$;

/**
 * The hidden sign-in email of a username. Accounts sign in with a username and password; the
 * account's email is made from the username it was created with and never changes, so a renamed
 * person still signs in: the app asks for this, then signs in with it. Unknown username: null.
 */
create function public.login_email(handle text) returns text
language sql stable security definer
set search_path = ''
as $$
  select u.email from public.profiles p join auth.users u on u.id = p.id
  where p.handle = lower(btrim(login_email.handle))
$$;

create function public.publish_design(design text, thumbnail text default null) returns public.designs
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.designs;
begin
  select * into d from public.designs where id = design;
  if d.id is null or d.author_id is distinct from (select auth.uid()) then
    raise exception 'You can only publish your own designs.' using errcode = '42501';
  end if;
  if btrim(d.title) = '' then raise exception 'Give the design a title first.' using errcode = '22023'; end if;
  if d.size < 1 then
    raise exception '%', case when d.kind = 'steps' then 'Add at least one step first.' else 'This crease pattern has no creases.' end using errcode = '22023';
  end if;
  if d.bundled_id is null and not exists (select 1 from public.design_files f where f.design_id = d.id) then
    raise exception 'This design has no file yet.' using errcode = '22023';
  end if;
  update public.designs
     set status = 'published',
         published_at = coalesce(published_at, now()),
         thumbnail = coalesce(publish_design.thumbnail, public.designs.thumbnail)
   where id = d.id
   returning * into d;
  return d;
end;
$$;

create function public.unpublish_design(design text) returns public.designs
language plpgsql security definer
set search_path = ''
as $$
declare
  d public.designs;
begin
  update public.designs set status = 'draft'
   where id = design and author_id = (select auth.uid())
   returning * into d;
  if d.id is null then raise exception 'You can only unpublish your own designs.' using errcode = '42501'; end if;
  return d;
end;
$$;

/** Copy a design you can see (and its file) into your drafts. */
create function public.remix_design(design text) returns public.designs
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  src public.designs;
  copy public.designs;
begin
  if me is null then raise exception 'Sign in to do that.' using errcode = '42501'; end if;
  select * into src from public.designs where id = design and (status = 'published' or author_id = me);
  if src.id is null then raise exception 'That design doesn''t exist any more.' using errcode = 'P0002'; end if;
  insert into public.designs (kind, title, description, author_id, credit, difficulty, tags, bundled_id, size, front, back, thumbnail, remix_of)
  values (src.kind, left(src.title || ' (remix)', 80), src.description, me, src.credit, src.difficulty, src.tags,
          src.bundled_id, src.size, src.front, src.back, src.thumbnail, src.id)
  returning * into copy;
  insert into public.design_files (design_id, data)
  select copy.id, f.data from public.design_files f where f.design_id = src.id;
  return copy;
end;
$$;

/** Your own comments, or any comment on your own design. Soft: restore_comment undoes it. */
create function public.delete_comment(comment text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.comments;
begin
  select * into c from public.comments where id = comment and deleted_at is null;
  if c.id is null then return; end if;
  if c.author_id is distinct from me and not exists (select 1 from public.designs d where d.id = c.design_id and d.author_id = me) then
    raise exception 'You can only delete your own comments.' using errcode = '42501';
  end if;
  update public.comments set deleted_at = now() where id = c.id;
end;
$$;

/** Undo a deletion, by the same rules, within ten minutes. */
create function public.restore_comment(comment text) returns void
language plpgsql security definer
set search_path = ''
as $$
declare
  me uuid := (select auth.uid());
  c public.comments;
begin
  select * into c from public.comments where id = comment and deleted_at is not null;
  if c.id is null then return; end if;
  if c.author_id is distinct from me and not exists (select 1 from public.designs d where d.id = c.design_id and d.author_id = me) then
    raise exception 'You can only restore your own comments.' using errcode = '42501';
  end if;
  if c.deleted_at < now() - interval '10 minutes' then
    raise exception 'That comment was deleted too long ago to bring back.' using errcode = '22023';
  end if;
  if not public.is_published(c.design_id) then
    raise exception 'That design isn''t published any more.' using errcode = '22023';
  end if;
  update public.comments set deleted_at = null where id = c.id;
end;
$$;

revoke execute on function public.handle_available(text), public.login_email(text), public.publish_design(text, text), public.unpublish_design(text),
  public.remix_design(text), public.delete_comment(text), public.restore_comment(text) from public;
grant execute on function public.handle_available(text), public.login_email(text) to anon, authenticated;
grant execute on function public.publish_design(text, text), public.unpublish_design(text), public.remix_design(text),
  public.delete_comment(text), public.restore_comment(text) to authenticated;
