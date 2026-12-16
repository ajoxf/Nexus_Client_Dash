@AGENTS.md

# Nexus Client Dashboard

A secure web dashboard. Each client logs in (email + password + authenticator-app code) and sees
only their own capital account: money paid in, withdrawals, interest payouts, and their balance.
Staff (admin, accountant) enter those movements by hand. No trading data of any kind is in this app.

## What the app is (scope)

- **Ledger, not a trading system.** Entry types: `capital_in`, `capital_out` (withdrawal),
  `interest_payout`, and `reversal` (the only way to correct a mistake; entries are never edited or deleted).
- **Balance** = capital in − capital out. Interest payouts are shown separately and do **not** change the balance.
  There is **no balance limit**: withdrawals may exceed the balance; the ledger just records them.
- **Interest due** is calculated by the app from the rate the admin sets per client (default 12% p.a.), on the
  daily balance, a deposit counting from its own value date; zero or negative balance earns nothing.
  **Day count** (`app_settings.day_count`, admin setting, owner's decision 16 Dec 2026): `actual_365` (default) =
  balance × annual rate ÷ 365 per day (leap years still ÷ 365); `month` = balance × monthly rate ÷ days in month
  (a full month = exactly the monthly rate). Changing it recalculates every month, past ones included. Clients see their own rate and interest due/paid/outstanding.
  Rates are shown and entered **per annum** (default) or **per month**, chosen by the admin in Settings
  (`app_settings.rate_basis`). Simple, not compounded: 12% p.a. = 1% p.m. A rate is stored exactly as entered
  (`monthly_rate` or `annual_rate`); an annual rate counts as ÷ 12 per month. Payouts are entered by hand;
  the app never moves money.
- **Roles:** `admin` (everything, incl. clients, logins, rates), `accountant` (read all clients, add/reverse
  entries), `client` (read own data only).
- **Effective return** (client page and staff client page): interest earned (all months, this month to date)
  ÷ average daily capital since the first deposit, × 365 ÷ days. Simple, not compounded.
- **Fund dashboard** (`/admin/dashboard`, admin only, admin's landing page): AUM, flows, interest due/paid/payable,
  weighted rate, alerts for interest payable on finished months. Logic in `src/lib/portfolio.ts`. A total with any
  unmeasured part is "—", never a partial sum.
- **Statements:** only staff can download the CSV statement. Clients view their page only (owner's decision).
- **Currency:** USD only for now. **Timezone:** admin-configurable in Settings (stored in `app_settings`);
  default Gulf Standard Time (`Asia/Dubai`, UTC+4). Never hard-code a timezone.

## Hard rules

1. **Tests must pass before any commit.** Run `npm test` and check the exit code. Never hide it behind
   `| tail`, `| head` or `|| true`.
2. **Access is enforced in the database** (row-level security + explicit grants), not only in page code.
   Every access-control test needs a **control** (the case that should be allowed is allowed), so a test
   that blocks everything cannot pass.
3. **Unmeasured is not zero.** A figure that cannot be computed is shown as "—", never 0.00.
4. **No secrets in the repo.** Keys and database URLs live only in env vars / the hosting provider's
   secret store. `.env.example` has names only. Never log a secret.
5. **No personal details** in logs, error messages, URLs or analytics: no client names, emails or account
   numbers. Use opaque UUIDs.
6. **Money is exact:** `numeric(18,2)` in Postgres, `decimal.js` in TypeScript. Never JS `number` for money.
   Every amount carries its currency; no silent FX conversion.
7. **Every figure shows its "as of" date.** Dates are shown unambiguously, e.g. `15 Dec 2026`.
8. **No connection to trading systems, ever:** no IBKR, TT, Orient Futures or NEXUS desk API calls,
   credentials or SDKs in this repo. No strategy details (signals, positions, pairs) ever reach a client.
9. **Fake data is labelled FAKE** in its file name and contents, and is never deployed to production.
10. **Ledger is append-only.** No UPDATE/DELETE on `ledger_entries`; corrections are reversal entries.
11. **Audit log** records data changes and logins (actor id, action, target id, time; no PII).
12. **No PR, no invites to real people, no production deploy** unless the owner asks explicitly.
13. **Compliance:** the disclaimer (`src/content/disclaimer.ts`, footer + public `/disclaimer` page) is a DRAFT
    written at the owner's request (16 Dec 2026), marked DRAFT on every page. Do not add claims about licences,
    regulators or governing law; the owner's compliance adviser must approve the wording before go-live, then set
    `DISCLAIMER_STATUS = "approved"`.

## Commands

- `scripts/local/stack.sh reset` — start a local Postgres-backed stack (auth server, database API,
  gateway on 127.0.0.1:54321) with fresh throwaway secrets in `.env.local`, and apply migrations.
- `npm test` — unit tests + database access-control tests (needs the local stack).
- `node scripts/local/seed-fake.mjs` — FAKE logins and FAKE ledger data (local only; password in the script).
- `npm run dev` — the web app on http://127.0.0.1:3000.
- Deployment steps: `docs/DEPLOY.md`. First real admin: `scripts/create-first-admin.mjs`.

## Layout

- `supabase/migrations/` — schema, grants, RLS policies, triggers (source of truth for access control).
- `src/lib/money.ts`, `src/lib/interest.ts`, `src/lib/dates.ts` — pure, unit-tested logic.
- `tests/` — `*.unit.test.ts` (pure) and `*.db.test.ts` (against the local database).
