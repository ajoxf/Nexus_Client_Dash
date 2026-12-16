# Nordstar Access (client dashboard)

Private web dashboard where each client signs in (email, password and an authenticator-app code) and
sees their own capital account: money paid in, withdrawals, interest payouts and balance.
Staff (admin and accountant) record those movements by hand.

Read `CLAUDE.md` for scope and the hard rules.

## Local development

Needs Node 22, Docker and a local PostgreSQL 16.

```bash
npm install
scripts/local/stack.sh reset   # local DB + auth server + API, throwaway secrets in .env.local
npm test                       # unit + database access-control tests
npm run dev                    # http://127.0.0.1:3000
```
