// End-to-end isolation through the REAL auth server (password + authenticator code) and the REAL
// database API, exactly as a browser would call them. Uses FAKE users created and removed here.
import { afterAll, beforeAll, describe, expect, test } from "vitest";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { Client } from "pg";
import { randomUUID } from "node:crypto";
import { config } from "dotenv";
import { totp } from "./helpers/totp";

config({ path: ".env.local", quiet: true });
const URL_ = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const ANON = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!;
const svc = createClient(URL_, process.env.SUPABASE_SERVICE_ROLE_KEY!, { auth: { persistSession: false } });
const PW = `Fake-${randomUUID()}-Aa1`;
const tag = randomUUID().slice(0, 8);
const pg = new Client({ host: "127.0.0.1", user: "postgres", password: process.env.LOCAL_PG_SUPERUSER_PASSWORD ?? "postgres", database: process.env.LOCAL_DB_NAME });

const people: Record<string, { id: string; email: string; client?: SupabaseClient; aal1?: SupabaseClient; secret?: string }> = {};
const clientIds: Record<string, string> = {};

async function makeUser(key: string, role: string, clientId: string | null) {
  const email = `fake-e2e-${key}-${tag}@example.invalid`;
  const { data, error } = await svc.auth.admin.createUser({ email, password: PW, email_confirm: true });
  if (error) throw error;
  await svc.from("profiles").insert({ user_id: data.user.id, role, client_id: clientId }).throwOnError();
  people[key] = { id: data.user.id, email };
}

async function signIn(key: string, withMfa: boolean) {
  const sb = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
  const { error } = await sb.auth.signInWithPassword({ email: people[key].email, password: PW });
  if (error) throw error;
  if (!withMfa) return sb;
  const { data: f, error: e1 } = await sb.auth.mfa.enroll({ factorType: "totp", friendlyName: `fake-${key}` });
  if (e1) throw e1;
  const { error: e2 } = await sb.auth.mfa.challengeAndVerify({ factorId: f.id, code: totp(f.totp.secret) });
  if (e2) throw e2;
  people[key].secret = f.totp.secret;
  return sb;
}

beforeAll(async () => {
  await pg.connect();
  for (const k of ["A", "B"]) {
    clientIds[k] = (await pg.query("insert into public.clients (display_name) values ($1) returning id", [`FAKE e2e ${k} ${tag}`])).rows[0].id;
  }
  await makeUser("admin", "admin", null);
  await makeUser("A", "client", clientIds.A);
  await makeUser("B", "client", clientIds.B);
  await makeUser("R", "accountant", null);
  for (const [k, amt] of [["A", "1234.56"], ["B", "7777.77"]] as const) {
    await pg.query(
      "insert into public.ledger_entries (client_id, entry_type, amount, value_date, created_by, description) values ($1, 'capital_in', $2, '2026-11-01', $3, 'FAKE')",
      [clientIds[k], amt, people.admin.id],
    );
  }
  people.A.aal1 = await signIn("A", false);
  people.A.client = await signIn("A", true);
  people.B.client = await signIn("B", true);
  people.admin.client = await signIn("admin", true);
  await signIn("R", true); // has an authenticator; used by the password-change test
}, 60000);

afterAll(async () => {
  // Test clean-up only: bypass the append-only trigger to remove this file's FAKE rows.
  const ids = Object.values(clientIds);
  await pg.query("begin");
  await pg.query("set local session_replication_role = replica");
  await pg.query("delete from public.ledger_entries where client_id = any($1)", [ids]);
  await pg.query("delete from public.audit_log where row_id = any($1) or details->>'client_id' = any($2)", [ids, ids]);
  await pg.query("delete from public.profiles where client_id = any($1) or user_id = $2", [ids, people.admin?.id]);
  await pg.query("delete from public.clients where id = any($1)", [ids]);
  await pg.query("commit");
  for (const p of Object.values(people)) await svc.auth.admin.deleteUser(p.id);
  await pg.end();
});

describe("through the real auth server and database API", () => {
  test("client A sees only A's entries, even when asking for B's", async () => {
    const all = await people.A.client!.from("ledger_entries").select("client_id, amount::text").in("client_id", Object.values(clientIds));
    expect(all.error).toBeNull();
    expect(all.data).toEqual([{ client_id: clientIds.A, amount: "1234.56" }]); // exact, as text
    const theirs = await people.A.client!.from("ledger_entries").select("id").eq("client_id", clientIds.B);
    expect(theirs.data).toEqual([]);
    const bal = await people.A.client!.from("client_balances").select("client_id, balance::text");
    expect(bal.data).toEqual([{ client_id: clientIds.A, balance: "1234.56" }]);
  });

  test("control: client B sees B's own entry", async () => {
    const r = await people.B.client!.from("ledger_entries").select("client_id").eq("client_id", clientIds.B);
    expect(r.data).toEqual([{ client_id: clientIds.B }]);
  });

  test("control: admin sees both clients", async () => {
    const r = await people.admin.client!.from("ledger_entries").select("client_id").in("client_id", Object.values(clientIds));
    expect(new Set(r.data!.map((x) => x.client_id))).toEqual(new Set(Object.values(clientIds)));
  });

  test("password alone (no authenticator code) reads nothing", async () => {
    const r = await people.A.aal1!.from("ledger_entries").select("id");
    expect(r.error).toBeNull();
    expect(r.data).toEqual([]);
  });

  test("a signed-in client cannot write; admin (control) can", async () => {
    const row = { client_id: clientIds.A, entry_type: "capital_in", amount: "1.00", value_date: "2026-11-02" };
    const c = await people.A.client!.from("ledger_entries").insert(row);
    expect(c.error?.message).toMatch(/row-level security/);
    const a = await people.admin.client!.from("ledger_entries").insert(row);
    expect(a.error).toBeNull();
  });

  test("anonymous API key alone reads nothing", async () => {
    const anon = createClient(URL_, ANON, { auth: { persistSession: false } });
    const r = await anon.from("ledger_entries").select("id");
    expect(r.error?.message).toMatch(/permission denied/);
  });

  test("with an authenticator set up, the password changes only after its code (aal2); control: then it does", async () => {
    // This is why a reset link asks for the 6-digit code before the new password.
    const sb = createClient(URL_, ANON, { auth: { persistSession: false, autoRefreshToken: false } });
    expect((await sb.auth.signInWithPassword({ email: people.R.email, password: PW })).error).toBeNull();
    const before = await sb.auth.updateUser({ password: `${PW}-new` });
    expect(before.error?.code).toBe("insufficient_aal");
    const { data: f } = await sb.auth.mfa.listFactors();
    // Wait for a fresh 30-second window: a code cannot be used twice.
    await new Promise((res) => setTimeout(res, 30000 - (Date.now() % 30000) + 500));
    expect((await sb.auth.mfa.challengeAndVerify({ factorId: f!.totp[0].id, code: totp(people.R.secret!) })).error).toBeNull();
    const after = await sb.auth.updateUser({ password: `${PW}-new` });
    expect(after.error).toBeNull();
  }, 45000);
});
