@AGENTS.md

# Nordstar Access (client dashboard)

Product name: **Nordstar Access**, at access.nordstarpro.com (owner's decision, 16 Dec 2026). The repo,
database and local containers keep their internal "nexus" names; "NEXUS" in rule 8 is the trading desk, never shown
to clients.

A secure web dashboard. Each client logs in (email + password + authenticator-app code) and sees
only their own capital account: money paid in, withdrawals, interest payouts, and their balance.
Staff (admin, accountant) enter those movements by hand. No trading data of any kind is in this app.

## What the app is (scope)

- **Ledger, not a trading system.** Entry types: `capital_in`, `capital_out` (withdrawal),
  `interest_payout`, and `reversal` (the only way to correct a mistake; entries are never edited or deleted).
  "Edit" in the app = `public.correct_entry`: a reversal of the old entry plus the new entry, in one transaction.
- **Balance** = capital in − capital out. Interest payouts are shown separately and do **not** change the balance.
  There is **no balance limit**: withdrawals may exceed the balance; the ledger just records them.
- **Interest due (staff-only guide)** is calculated by the app from the rate the admin sets per client (default 12% p.a.), on the
  daily balance, a deposit counting from its own value date; zero or negative balance earns nothing.
  **Day count** (`app_settings.day_count`, admin setting, owner's decision 16 Dec 2026): `actual_365` (default) =
  balance × annual rate ÷ 365 per day (leap years still ÷ 365); `month` = balance × monthly rate ÷ days in month
  (a full month = exactly the monthly rate). Changing it recalculates every month, past ones included. **Clients see "interest accrued"** (the same calculation,
  on their own account, to today, updated daily), "interest paid out" and "interest balance" (= accrued − paid out)
  (owner's decision 16 Dec 2026, so a client can infer their rate). RLS: a client reads only their OWN rate rows;
  staff read all. Days before a client's first rate use that first rate (interest accrues from the first deposit);
  only a client with no rate at all shows "—".
  Whether the rate itself is shown on client pages is an admin setting (`app_settings.show_rate_to_clients`, off by
  default), which each client can override (`clients.show_rate`: null = follow the default, true = show, false = hide;
  set by the admin in the client page's "Interest rate (staff only)" card, admin-only in the DB). The "How it's worked out" breakdown has a Rate column (on the admin's rate basis)
  on staff pages always, and on the client page only when `show_rate_to_clients` is on; with the column a new rate
  starts a new line, without it runs at one balance are merged. Never a "Rate changed" label.
  Rates are shown and entered **per annum** (default) or **per month**, chosen by the admin in Settings
  (`app_settings.rate_basis`). Simple, not compounded: 12% p.a. = 1% p.m. A rate is stored exactly as entered
  (`monthly_rate` or `annual_rate`); an annual rate counts as ÷ 12 per month. Payouts are entered by hand;
  the app never moves money.
- **Roles:** `admin` (everything: add/rename/close/delete clients, change login emails, add/edit/remove rates),
  `accountant` (read all clients, add/edit/reverse entries), `client` (read own data only).
- **Closing / deleting a client** (admin, client's name typed to confirm, checked again in the DB):
  `delete_client` only when the client has no entries at all; otherwise `close_client` (capital balance must be 0):
  login removed, hidden from the client list, no payable alerts, no new entries or rate changes, history kept.
- **Return (what clients see), based on interest actually PAID** (`src/lib/returns.ts`): per month = interest paid
  for that month ÷ Σ(balance × days) × days in the month (× 365 instead for the yearly figure); return to date = the
  same from the first deposit to the end of the last PAID month (last finished month if none paid). Deposits and
  withdrawals count from their own value dates. "Average" is never shown to users. Every month has a "How it's
  worked out" breakdown: each run of days at one balance, the change that started it, and the interest accrued
  on it (balance × rate × days). An unpaid or unfinished month shows "—", not 0%. Simple, not compounded.
- **Transactions are a bank statement** (owner's decision, 16 Dec 2026), client and staff: Debit / Credit / Balance.
  Deposit = credit, withdrawal = debit, "Interest accrued" = a credit line per FINISHED month, added at the month end
  (worked out, not stored); the month in progress has no line, only a note "Interest for <month> so far" under the
  table. Interest paid out = debit. Balance = capital + interest added at month ends − paid out ("Account balance",
  equal to the last Transactions balance); the capital balance is shown separately. A month whose interest cannot be measured makes
  later balances "—".
- **Edits:** staff see the full trail: the cancelled entry (struck through), the correction that cancels it (signed
  amount), and the new entry. Clients see only entries that count, with no trace of edits: an
  edited entry shows as its corrected version only; cancelled entries and corrections are left out (owner's
  decision, 16 Dec 2026).
- **Client requests** (owner's request, 26 Dec 2026; `public.requests`): a client asks for a deposit, a withdrawal or an
  interest payout (amount + optional note) on their page, and sees each request's status (awaiting approval / approved /
  rejected with the reason / cancelled). A request moves no money and changes no balance. **Only the admin** approves
  (`approve_request`: records the ledger entry with the amount and value date actually received or paid, in the same
  transaction) or rejects (`reject_request`, reason required, shown to the client). The client may cancel their own
  pending request (`cancel_request`). Pending requests show on the admin dashboard, the Clients list (staff) and the
  client's staff page; accountants see them but cannot decide. Clients insert only their own, pending, limited columns
  (RLS + column grants); every status change goes through those functions. At most 10 open requests per client;
  closing an account cancels its open requests.
- **Fund dashboard** (`/admin/dashboard`, admin only, admin's landing page): AUM, flows, interest due/paid/payable,
  weighted rate, alerts for interest payable on finished months. Logic in `src/lib/portfolio.ts`. A total with any
  unmeasured part is "—", never a partial sum.
- **Statements:** only staff can download, as PDF (`/statement/pdf`, `src/lib/statement-pdf.ts`) or CSV, for a chosen
  date range (`src/lib/statement.ts`). Same bank-statement layout as Transactions (Debit / Credit / Balance, interest
  accrued per finished month, the unfinished month given as "so far" outside the balance; full edit trail). Summary: opening, deposits, withdrawals,
  interest accrued, interest paid out, closing, and capital + interest not yet paid out at the end.
  File names carry an opaque id, never a name. Clients view their page only.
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
13. **Compliance:** no disclaimer is shown for now (owner's decision, 16 Dec 2026). A draft disclaimer page and
    footer exist in git history (commit d154577) if it is wanted again. Do not invent legal text; any disclaimer
    must be approved by the owner's compliance adviser before go-live.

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
