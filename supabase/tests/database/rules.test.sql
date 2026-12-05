-- The site's rules, enforced by the database (the same cases as origami-fold-engine/tests/store.test.ts).
-- Run with: npx supabase test db
--
-- People act through the roles the browser uses: `set local role authenticated` plus a JWT `sub`
-- claim (what auth.uid() reads), or `anon`. `reset role` goes back to the test's own role for setup.

begin;
create extension if not exists pgtap with schema extensions;
select plan(43);

-- three accounts; the trigger on auth.users makes their profiles
insert into auth.users (id, email, raw_user_meta_data, aud, role) values
  ('00000000-0000-0000-0000-00000000000a', 'ana@users.origami.invalid', '{"handle":"ana","name":"Ana","color":"#b8232f"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000b', 'ben@users.origami.invalid', '{"handle":"ben","name":"Ben"}', 'authenticated', 'authenticated'),
  ('00000000-0000-0000-0000-00000000000c', 'cat@users.origami.invalid', '{"handle":"cat","name":"Cat"}', 'authenticated', 'authenticated');

select is((select handle || '/' || name || '/' || color from public.profiles where id = '00000000-0000-0000-0000-00000000000a'),
  'ana/Ana/#b8232f', 'an account gets its profile from the sign-up');
select throws_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data, aud, role)
     values ('00000000-0000-0000-0000-00000000000d', 'x@users.origami.invalid', '{"handle":"ana","name":"Copy"}', 'authenticated', 'authenticated') $$,
  '23505', null, 'a taken username fails the sign-up');
select throws_ok(
  $$ insert into auth.users (id, email, raw_user_meta_data, aud, role)
     values ('00000000-0000-0000-0000-00000000000e', 'y@users.origami.invalid', '{"handle":"Bad Name!","name":"Y"}', 'authenticated', 'authenticated') $$,
  '23514', null, 'a username with spaces or symbols fails the sign-up');

-- scratch table for ids made during the test
create temp table t (k text primary key, v text);
grant all on t to anon, authenticated;

-- ---------------------------------------------------------------------------------------------- signed out
set local role anon;
set local request.jwt.claims = '{"role":"anon"}';
select throws_ok($$ insert into public.designs (kind, title) values ('steps', 'Nope') $$, '42501', null, 'signed out: can''t add a design');
select is((select count(*)::int from public.profiles where handle in ('ana', 'ben', 'cat')), 3, 'signed out: profiles are public');
select ok(public.handle_available('zed'), 'signed out: a free username is available');
select ok(not public.handle_available('ANA'), 'a taken username is not available, whatever the case');
select is(public.login_email('Ana'), 'ana@users.origami.invalid', 'a username finds its sign-in email');
select is(public.login_email('nobody'), null, 'an unknown username finds nothing');

-- ---------------------------------------------------------------------------------------------- Ana makes a draft
set local role authenticated;
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
with x as (insert into public.designs (kind, title, size) values ('steps', 'Crane', 3) returning id) insert into t select 'draft', id from x;
select is((select author_id::text from public.designs where id = (select v from t where k = 'draft')),
  '00000000-0000-0000-0000-00000000000a', 'a new design is yours');
select is((select status::text from public.designs where id = (select v from t where k = 'draft')), 'draft', 'a new design starts as a draft');
select throws_ok($$ insert into public.designs (kind, title, status) values ('steps', 'Sneaky', 'published') $$,
  '42501', null, 'you can''t add a design as already published');
select throws_ok($$ update public.designs set like_count = 999 where id = (select v from t where k = 'draft') $$,
  '42501', null, 'you can''t set a like count');
select throws_ok($$ select public.publish_design((select v from t where k = 'draft')) $$,
  '22023', 'This design has no file yet.', 'no publishing without a file');
insert into public.design_files (design_id, data) values ((select v from t where k = 'draft'), '{"version":1,"steps":[1,2,3]}');
select throws_ok($$ insert into public.design_files (design_id, data)
  values ((select v from t where k = 'draft'), jsonb_build_object('x', repeat('a', 600001)))
  on conflict (design_id) do update set data = excluded.data $$, '23514', null, 'files over the size limit are refused');

-- ---------------------------------------------------------------------------------------------- Ben can't see or touch it
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*)::int from public.designs where id = (select v from t where k = 'draft')), 0, 'someone else''s draft is hidden');
select is((select count(*)::int from public.design_files where design_id = (select v from t where k = 'draft')), 0, 'and so is its file');
update public.designs set title = 'Mine now' where id = (select v from t where k = 'draft');
select throws_ok($$ select public.publish_design((select v from t where k = 'draft')) $$, '42501', null, 'you can''t publish someone else''s design');
select throws_ok($$ insert into public.likes (design_id) values ((select v from t where k = 'draft')) $$, '42501', null, 'you can''t like a draft');
select throws_ok($$ insert into public.comments (design_id, text) values ((select v from t where k = 'draft'), 'hi') $$, '42501', null, 'you can''t comment on a draft');

-- ---------------------------------------------------------------------------------------------- Ana publishes
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is((select title from public.designs where id = (select v from t where k = 'draft')), 'Crane', 'others'' edits didn''t reach it');
select is((select status::text from public.publish_design((select v from t where k = 'draft'), '<svg/>')), 'published', 'publishing works');
select isnt((select published_at from public.designs where id = (select v from t where k = 'draft')), null, 'publishing stamps the time');

-- ---------------------------------------------------------------------------------------------- Ben likes, comments, follows
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*)::int from public.design_files where design_id = (select v from t where k = 'draft')), 1, 'a published design''s file is readable');
insert into public.likes (design_id) values ((select v from t where k = 'draft'));
select is((select like_count from public.designs where id = (select v from t where k = 'draft')), 1, 'a like counts');
select is((select likes_received from public.profiles where handle = 'ana'), 1, 'and counts for the designer');
select throws_ok($$ insert into public.likes (design_id, user_id) values ((select v from t where k = 'draft'), '00000000-0000-0000-0000-00000000000c') $$,
  '42501', null, 'you can''t like for someone else');
with x as (insert into public.comments (design_id, text) values ((select v from t where k = 'draft'), 'Lovely crane') returning id) insert into t select 'comment', id from x;
select is((select comment_count from public.designs where id = (select v from t where k = 'draft')), 1, 'a comment counts');
insert into public.follows (followee_id) values ('00000000-0000-0000-0000-00000000000a');
select is((select follower_count from public.profiles where handle = 'ana'), 1, 'a follow counts');
select throws_ok($$ insert into public.follows (followee_id) values ('00000000-0000-0000-0000-00000000000b') $$, '23514', null, 'you can''t follow yourself');
update public.profiles set name = 'Hacked' where handle = 'ana';

-- ---------------------------------------------------------------------------------------------- Cat can't delete Ben's comment; Ana (the designer) can, and undo it
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000c","role":"authenticated"}';
select is((select name from public.profiles where handle = 'ana'), 'Ana', 'you can''t edit someone else''s profile');
select throws_ok($$ select public.delete_comment((select v from t where k = 'comment')) $$, '42501', 'You can only delete your own comments.', 'you can''t delete others'' comments on others'' designs');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select public.delete_comment((select v from t where k = 'comment'));
select is((select count(*)::int from public.comments where design_id = (select v from t where k = 'draft')), 0, 'the designer can delete comments on their design');
select is((select comment_count from public.designs where id = (select v from t where k = 'draft')), 0, 'and the count goes down');
select public.restore_comment((select v from t where k = 'comment'));
select is((select comment_count from public.designs where id = (select v from t where k = 'draft')), 1, 'undo brings it back');
update public.profiles set bio = 'I fold cranes' where handle = 'ana';
select is((select bio from public.profiles where handle = 'ana'), 'I fold cranes', 'you edit your own profile');
update public.profiles set handle = 'anna' where id = '00000000-0000-0000-0000-00000000000a';
select is(public.login_email('anna'), 'ana@users.origami.invalid', 'after a rename the new username signs in to the same account');
update public.profiles set handle = 'ana' where id = '00000000-0000-0000-0000-00000000000a';

-- ---------------------------------------------------------------------------------------------- Ben remixes, Ana unpublishes and deletes
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
insert into t select 'remix', id from public.remix_design((select v from t where k = 'draft'));
select is((select title || '/' || status || '/' || remix_of from public.designs where id = (select v from t where k = 'remix')),
  'Crane (remix)/draft/' || (select v from t where k = 'draft'), 'a remix is your draft and remembers the original');
select is((select data from public.design_files where design_id = (select v from t where k = 'remix')), '{"version":1,"steps":[1,2,3]}'::jsonb, 'a remix copies the file');

set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
select is((select status::text from public.unpublish_design((select v from t where k = 'draft'))), 'draft', 'unpublishing works');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000b","role":"authenticated"}';
select is((select count(*)::int from public.comments), 0, 'comments on an unpublished design are hidden');
set local request.jwt.claims = '{"sub":"00000000-0000-0000-0000-00000000000a","role":"authenticated"}';
delete from public.designs where id = (select v from t where k = 'draft');
reset role;
select is((select count(*)::int from public.likes) + (select count(*)::int from public.comments), 0, 'deleting a design deletes its likes and comments');
select is((select remix_of from public.designs where id = (select v from t where k = 'remix')), null, 'remixes stay, without the link to the deleted original');

select * from finish();
rollback;
