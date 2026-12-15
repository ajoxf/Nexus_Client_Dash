# Deploying Nexus (preview first, production only when the owner says so)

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
7. **Authentication → SMTP**: configure a real sender (the built-in one is rate-limited and not for production).
8. Run the Supabase **Security Advisor** and check it reports no exposed tables.

## 2. Vercel (web app)

1. Import the GitHub repo; framework Next.js; region close to Singapore (`sin1`).
2. Environment variables (Preview, and later Production), set in Vercel's settings, never in the repo:
   - `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (Supabase → Settings → API)
   - `SUPABASE_SERVICE_ROLE_KEY` (server-only; mark as **Sensitive**)
   - `APP_TIMEZONE=Asia/Dubai`
3. Turn on **Deployment Protection** for previews so only the owner can open them.

## 3. First admin

```bash
NEXT_PUBLIC_SUPABASE_URL=... SUPABASE_SERVICE_ROLE_KEY=... node scripts/create-first-admin.mjs
```

## 4. Before any client gets a login

- Disclaimer wording confirmed by a compliance adviser and placed in `src/app/layout.tsx`.
- Owner has checked the preview with FAKE data, then removed it (FAKE data never goes to production).
- `npm test` passes against a local stack built from the same migrations.
