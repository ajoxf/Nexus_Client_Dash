# Deploying Nordstar Access (preview first, production only when the owner says so)

Nothing here has been run yet. Each step needs the owner's accounts.

## 1. Supabase (database, logins, two-step verification)

1. Create a project in region **Southeast Asia (Singapore)**. Keep the database password in a password manager.
2. Apply the schema: `npx supabase link --project-ref <ref>` then `npx supabase db push`
   (or paste `supabase/migrations/*.sql` into the SQL editor, in order).
3. **Authentication → Sign In / Providers**
   - Email provider on; **Allow new users to sign up: OFF** (logins are created only by invitation).
   - Minimum password length 12; require lower, upper case and digits.
4. **Authentication → Multi-factor**: TOTP (authenticator app) **enabled**.
5. **Authentication → URL configuration**: Site URL = the app URL (e.g. the Vercel preview URL);
   add it to Redirect URLs.
6. **Authentication → Email templates**: replace *Invite user* and *Reset password* bodies with
   `supabase/templates/invite.html` and `supabase/templates/recovery.html`.
7. **Authentication → SMTP**: configure a real sender. Step by step: `docs/EMAIL.md`. The built-in sender
   only delivers to your Supabase team and a few messages an hour.
8. Run the Supabase **Security Advisor** and check it reports no exposed tables.

## 2. Vercel (web app)

1. Import the GitHub repo; framework Next.js; region close to Singapore (`sin1`).
2. Environment variables (Preview, and later Production), set in Vercel's settings, never in the repo:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase → Settings → API)
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; mark as **Sensitive**)
   - `APP_TIMEZONE=Asia/Dubai`
3. Turn on **Deployment Protection** for previews so only the owner can open them.

## 3. First admin

There is exactly one way in for the first admin: an invitation, then a database row that gives that
login the admin role. After that, the admin invites everyone else from the app (Staff logins, and
"Client login" on each client's page).

**Option A: from the Supabase dashboard (no terminal needed)**
0. First do steps 2.3 (URL Configuration) and 2.4 (email templates) in `docs/EMAIL.md`. The
   default Supabase invite link does not open the Nordstar Access set-password page.
1. Supabase → Authentication → Users → **Invite user** → your email. Supabase's built-in sender does
   deliver to members of your own Supabase team, so this works before `docs/EMAIL.md` is done.
2. Give that login the admin role. In Supabase → SQL Editor (or ask Claude to run it):
   ```sql
   insert into public.profiles (user_id, role)
   select id, 'admin' from auth.users where email = 'YOUR-EMAIL';
   ```
3. Open the invitation email → Continue → choose a password → set up the authenticator app.

**Option B: from a terminal**
```bash
NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-first-admin.mjs
```
It refuses to run if an admin already exists.

## 4. Before any client gets a login

- Disclaimer wording confirmed by a compliance adviser and placed in `src/app/layout.tsx`.
- Owner has checked the preview with FAKE data, then removed it (FAKE data never goes to production).
- `npm test` passes against a local stack built from the same migrations.
