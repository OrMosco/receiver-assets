# receiver-admin

Internal admin for the receivership site. Version 1 manages **original ads** (מודעות מקוריות): upload a newspaper photo, PDF, link, or text; record where and when it was published; and link it to the listings it contains.

Decision of 19/10/2026: the original ad is kept for internal review only. Nothing in this app is shown on the public site, and the public site cannot read any of it.

This is a separate Next.js app from `/web`, with its own Vercel project, on the same Supabase database.

## How access works

- Sign-in is a one-time code sent by email (Supabase Auth). The login never creates users.
- After sign-in, the user must be in `admin_users` (migration 010). Anyone else sees "אין הרשאה".
- The app holds only the **anon key**. Every read and write runs as the signed-in user, and the database checks `is_admin()` itself: row policies on `source_documents` and `property_sources`, and `SECURITY DEFINER` functions for every write (migration 015). There is no `service_role` key in this app.
- Files go straight from the browser to the private `ad-sources` bucket with the admin's session, so a large newspaper photo does not pass through a Vercel function. The bucket accepts JPG, PNG, WEBP, HEIC, and PDF up to 20MB, named `YYYY/MM/<sha256>.<ext>`. The same file is stored once.
- Nothing is deleted. A document is archived with a reason, and a link is unlinked. Every change lands in `audit_log` with the admin's user id.

## One-time Supabase setup

1. Apply migration 015 (`npm run migrate` from the repo root). Confirm the private bucket `ad-sources` exists under Storage. If the migration printed a notice that it could not create it, create a **private** bucket with that name and the policies described in the notice.
2. **Authentication → Sign In / Providers → Email:** keep Email enabled. Turn **off** "Allow new users to sign up".
3. **Authentication → Email Templates → Magic Link:** the email must contain the code. Put `{{ .Token }}` in the body, for example `קוד הכניסה שלך: {{ .Token }}`.
4. **Authentication → Users → Add user:** create Or's user with his email (no password needed).
5. **SQL editor**, as the owner:

   ```sql
   INSERT INTO admin_users (user_id, email)
   SELECT id, email FROM auth.users WHERE email = '<or@…>';
   ```

6. **Authentication → URL Configuration:** add the admin site URL (and `http://localhost:3001` for local work).

Supabase's built-in mail sender is rate-limited. For more than a few logins an hour, set a custom SMTP under Authentication → SMTP.

## Local development

```bash
cd admin
cp .env.example .env.local   # paste the project URL and anon key
npm install
npm run dev                  # http://localhost:3001
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server on port 3001 |
| `npm run lint` | ESLint, including the `design-system/no-arbitrary-values` rule (a copy of the one in `/web`) |
| `npm run typecheck` | Route types and `tsc` |
| `npm test` | Unit tests for file rules (type, size, object name) |
| `npm run build` | Production build |

## Design tokens

The admin app does **not** share tokens with `/web`. `src/app/globals.css` has its own older copy: teal primary `#0d7377` (web uses violet `#3530d2`) and Heebo only. The only shared piece is the lint rule above, copied into `eslint.config.mjs`. Whether admin moves to the web palette is an open decision; until then, do not copy tokens or components between the apps. See the UI section of `/AGENTS.md`.

## Vercel

New project from this repo, **Root Directory `admin`**, Next.js preset, Node 20+. Env vars: `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` only. Turn on Deployment Protection for previews. The app sends `X-Robots-Tag: noindex` and `X-Frame-Options: DENY` on every response.

## Screens

| Route | What it does |
| --- | --- |
| `/login` | Email, then the one-time code |
| `/` | Ads as cards with a thumbnail, filters by source type and text, tabs for all / not linked to a listing / archived |
| `/sources/new` | Upload a file, or save text or a link, with source, publication, date, page, and notes |
| `/sources/[id]` | The ad beside its details. Link it to listings in any status (search by address, city, firm, or gush), unlink, edit details, archive |

## Not in version 1

The approval queue, editing listing fields, review flags, and accuracy metrics. The database side for linking ads to listings is in place, so the queue can show the ad beside the fields when it is built.
