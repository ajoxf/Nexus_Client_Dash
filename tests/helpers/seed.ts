// FAKE test data. Every name and email below is FAKE and exists only inside a rolled-back transaction.
import type { Client } from "pg";
import { su } from "./db";

export const ids = {
  admin: "a0000000-0000-4000-8000-000000000001",
  accountant: "a0000000-0000-4000-8000-000000000002",
  userA: "a0000000-0000-4000-8000-0000000000a1",
  userB: "a0000000-0000-4000-8000-0000000000b1",
  userC: "a0000000-0000-4000-8000-0000000000c1",
  stranger: "a0000000-0000-4000-8000-0000000000f1",
  clientA: "c0000000-0000-4000-8000-00000000000a",
  clientB: "c0000000-0000-4000-8000-00000000000b",
  clientC: "c0000000-0000-4000-8000-00000000000c",
};

export async function seed(db: Client) {
  const users: [string, string][] = [
    [ids.admin, "fake-dbtest-admin@example.invalid"],
    [ids.accountant, "fake-dbtest-accountant@example.invalid"],
    [ids.userA, "fake-dbtest-client-a@example.invalid"],
    [ids.userB, "fake-dbtest-client-b@example.invalid"],
    [ids.userC, "fake-dbtest-client-c@example.invalid"],
    [ids.stranger, "fake-dbtest-no-profile@example.invalid"],
  ];
  for (const [id, email] of users) {
    await su(db, "insert into auth.users (id, email, aud, role) values ($1, $2, 'authenticated', 'authenticated')", [id, email]);
  }
  await su(db, `insert into public.clients (id, display_name) values
      ($1, 'FAKE Client A'), ($2, 'FAKE Client B'), ($3, 'FAKE Client C')`, [ids.clientA, ids.clientB, ids.clientC]);
  await su(db, `insert into public.profiles (user_id, role, client_id) values
      ($1, 'admin', null), ($2, 'accountant', null), ($3, 'client', $6), ($4, 'client', $7), ($5, 'client', $8)`,
    [ids.admin, ids.accountant, ids.userA, ids.userB, ids.userC, ids.clientA, ids.clientB, ids.clientC]);
  await su(db, `insert into public.interest_rates (client_id, monthly_rate, effective_from, created_by) values
      ($1, 0.01, '2026-01-01', $4), ($2, 0.01, '2026-01-01', $4), ($3, 0.01, '2026-01-01', $4)`,
    [ids.clientA, ids.clientB, ids.clientC, ids.admin]);
  const entry = `insert into public.ledger_entries (client_id, entry_type, amount, value_date, interest_month, description, created_by)
                 values ($1, $2, $3, $4, $5, 'FAKE entry', $6)`;
  await su(db, entry, [ids.clientA, "capital_in", "100000.00", "2026-10-01", null, ids.admin]);
  await su(db, entry, [ids.clientA, "interest_payout", "1000.00", "2026-11-01", "2026-10-01", ids.admin]);
  await su(db, entry, [ids.clientB, "capital_in", "50000.00", "2026-10-15", null, ids.admin]);
  await su(db, entry, [ids.clientC, "capital_in", "25000.00", "2026-10-20", null, ids.admin]);
}

export const as = {
  admin: { kind: "user", uid: ids.admin, aal: "aal2" } as const,
  accountant: { kind: "user", uid: ids.accountant, aal: "aal2" } as const,
  clientA: { kind: "user", uid: ids.userA, aal: "aal2" } as const,
  clientA_noMfa: { kind: "user", uid: ids.userA, aal: "aal1" } as const,
  admin_noMfa: { kind: "user", uid: ids.admin, aal: "aal1" } as const,
  clientB: { kind: "user", uid: ids.userB, aal: "aal2" } as const,
  clientC: { kind: "user", uid: ids.userC, aal: "aal2" } as const,
  stranger: { kind: "user", uid: ids.stranger, aal: "aal2" } as const,
  anon: { kind: "anon" } as const,
};
