// LOCAL DEVELOPMENT ONLY. Creates FAKE logins and FAKE ledger data for trying the app.
// Refuses to run against anything except the local stack. Never run against production.
import { createClient } from "@supabase/supabase-js";
import { execFileSync } from "node:child_process";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });
const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
if (!url?.startsWith("http://127.0.0.1")) throw new Error("seed-fake only runs against the local stack");
const svc = createClient(url, process.env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } });
const PASSWORD = process.env.FAKE_PASSWORD ?? "FakePassw0rd-Local";

async function user(email, role, clientId = null) {
  const { data, error } = await svc.auth.admin.createUser({ email, password: PASSWORD, email_confirm: true });
  if (error) throw new Error(`createUser failed for a FAKE user: ${error.message}`);
  const p = await svc.from("profiles").insert({ user_id: data.user.id, role, client_id: clientId });
  if (p.error) throw new Error("profile insert failed");
  return data.user.id;
}

const sql = (q) =>
  execFileSync("psql", ["-X", "-q", "-At", "-v", "ON_ERROR_STOP=1", "-h", "127.0.0.1", "-U", "postgres", "-d", process.env.LOCAL_DB_NAME, "-c", q], {
    env: { ...process.env, PGPASSWORD: process.env.LOCAL_PG_SUPERUSER_PASSWORD ?? "postgres" },
  }).toString().trim();

const admin = await user("fake-admin@example.invalid", "admin");
await user("fake-accountant@example.invalid", "accountant");

const clients = [
  ["FAKE Client Alpha", "2026-07-01", [["capital_in", "250000.00", "2026-07-01"], ["capital_in", "50000.00", "2026-09-16"], ["capital_out", "25000.00", "2026-11-11"]]],
  ["FAKE Client Bravo", "2026-08-01", [["capital_in", "100000.00", "2026-08-01"]]],
  ["FAKE Client Charlie", "2026-10-01", [["capital_in", "75000.00", "2026-10-15"]]],
];
const ids = [];
for (const [name, from, entries] of clients) {
  const id = sql(`insert into public.clients (display_name, created_by) values ('${name}', '${admin}') returning id`);
  ids.push(id);
  sql(`insert into public.interest_rates (client_id, monthly_rate, effective_from, created_by) values ('${id}', 0.01, '${from}', '${admin}')`);
  for (const [t, a, d] of entries)
    sql(`insert into public.ledger_entries (client_id, entry_type, amount, value_date, created_by, description) values ('${id}', '${t}', ${a}, '${d}', '${admin}', 'FAKE')`);
}
// FAKE interest payouts for Alpha (Jul..Oct) and Bravo (Aug..Oct).
const payout = (id, amt, month, date) =>
  sql(`insert into public.ledger_entries (client_id, entry_type, amount, value_date, interest_month, created_by, description) values ('${id}', 'interest_payout', ${amt}, '${date}', '${month}', '${admin}', 'FAKE')`);
payout(ids[0], "2500.00", "2026-07-01", "2026-08-03");
payout(ids[0], "2500.00", "2026-08-01", "2026-09-02");
payout(ids[0], "2750.00", "2026-09-01", "2026-10-02");
payout(ids[0], "3000.00", "2026-10-01", "2026-11-03");
payout(ids[1], "1000.00", "2026-08-01", "2026-09-02");
payout(ids[1], "1000.00", "2026-09-01", "2026-10-02");
payout(ids[1], "1000.00", "2026-10-01", "2026-11-03");

await user("fake-client-alpha@example.invalid", "client", ids[0]);
await user("fake-client-bravo@example.invalid", "client", ids[1]);
console.log("FAKE data seeded (local only).");
