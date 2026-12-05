# Deploying: Supabase + Vercel

The app is a static site (Vercel) talking to Supabase (Postgres, accounts). Everything that needs an account of yours is below; the code needs no changes. See `BACKEND_PLAN.md` for why it's built this way.

## 1. Create the Supabase project

1. On supabase.com, create a project (any region near your users). Keep the database password somewhere safe.
2. Link this folder to it and push the database, the seed and the sign-in settings:

```bash
npx supabase login
npx supabase link --project-ref <your-project-ref>     # the ref is in the project's URL
npx supabase db push --remote --include-seed           # tables, rules, functions + the library designs
npx supabase config push                               # sign-in settings from supabase/config.jsonc
```

`config push` shows what it will change and asks first. It must turn **email confirmations off** (accounts have a username and password only; nobody can confirm an email) and set the **minimum password length to 8**. If you'd rather click: Authentication → Sign In / Providers → Email → turn off "Confirm email", and set the minimum password length to 8.

3. Check: in the Table Editor, `designs` has 12 rows and `profiles` has the "Origami library".

## 2. Deploy on Vercel

1. On vercel.com: Add New → Project → import this GitHub repo. If the repo root isn't `origami_app`, set **Root Directory** to `origami_app`. The rest comes from `vercel.json` (Vite, `npm run build`, `dist`, every path served by `index.html`).
2. Settings → Environment Variables, for Production (and Preview if you want previews on the real data):
   - `VITE_SUPABASE_URL`: Project Settings → API → Project URL
   - `VITE_SUPABASE_PUBLISHABLE_KEY`: Project Settings → API Keys → the **publishable** key (`sb_publishable_…`)

   Never add the secret or service-role key to Vercel or to any `VITE_` variable: those reach every browser.
3. Deploy (or redeploy after adding the variables: they're baked in at build time).

Without the two variables the site still deploys, on the browser-only store (each visitor's data stays in their browser).

## 3. After it's live

- **Forgotten passwords:** there's no email, so a person can't reset their own. In Supabase: Authentication → Users → find them (their email is `<the username they signed up with>@users.origami.invalid`) → reset password, and tell them the new one. They can change it under Edit profile.
- **New database changes:** add a file to `supabase/migrations/`, test it locally (`npm run db:reset`, `npm run db:test`), then `npx supabase db push --remote`.
- **New bundled designs:** `npm run generate:seed`, then run `supabase/seed.sql` again in the SQL editor (it only adds or updates).

## Local development

```bash
npx supabase start          # Docker; first time downloads the images
npx supabase status -o env  # the URL and publishable key for .env.local
npm run dev                 # uses Supabase when .env.local has the keys
VITE_BACKEND=local npm run dev   # or the browser-only store, ignoring the keys
npm run db:test             # database rules (pgTAP)
npm run db:reset            # rebuild the local database and seed
npx supabase stop           # free the memory when done
```
