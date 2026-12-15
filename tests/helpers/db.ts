// Test helpers for the LOCAL database only. Every test runs inside a transaction that is rolled back.
import { Client } from "pg";
import { config } from "dotenv";

config({ path: ".env.local", quiet: true });

export type Actor =
  | { kind: "anon" }
  | { kind: "user"; uid: string; aal: "aal1" | "aal2" };

export type Result = { rows: Record<string, unknown>[]; error: string | null };

export async function withRollback(fn: (db: Client) => Promise<void>): Promise<void> {
  const db = new Client({
    host: "127.0.0.1",
    port: 5432,
    user: "postgres",
    password: process.env.LOCAL_PG_SUPERUSER_PASSWORD ?? "postgres",
    database: process.env.LOCAL_DB_NAME ?? "nexus",
  });
  await db.connect();
  await db.query("begin");
  try {
    await fn(db);
  } finally {
    await db.query("rollback");
    await db.end();
  }
}

let sp = 0;
/** Run one statement as the given actor, exactly as the API would (role + JWT claims). */
export async function act(db: Client, actor: Actor, sql: string, params: unknown[] = []): Promise<Result> {
  const name = `s${++sp}`;
  await db.query(`savepoint ${name}`);
  try {
    if (actor.kind === "anon") {
      await db.query("set local role anon");
      await db.query("select set_config('request.jwt.claims', $1, true)", [JSON.stringify({ role: "anon" })]);
    } else {
      await db.query("set local role authenticated");
      await db.query("select set_config('request.jwt.claims', $1, true)", [
        JSON.stringify({ sub: actor.uid, role: "authenticated", aud: "authenticated", aal: actor.aal }),
      ]);
    }
    const res = await db.query(sql, params);
    await db.query("reset role");
    await db.query("select set_config('request.jwt.claims', '', true)");
    await db.query(`release savepoint ${name}`);
    return { rows: res.rows, error: null };
  } catch (e) {
    await db.query(`rollback to savepoint ${name}`);
    await db.query("reset role");
    return { rows: [], error: (e as Error).message };
  }
}

/** Run as the database superuser (seeding / checks that bypass RLS). */
export async function su(db: Client, sql: string, params: unknown[] = []) {
  return (await db.query(sql, params)).rows;
}

/** Run as superuser expecting failure; returns the error message (transaction stays usable). */
export async function suError(db: Client, sql: string, params: unknown[] = []): Promise<string | null> {
  const name = `s${++sp}`;
  await db.query(`savepoint ${name}`);
  try {
    await db.query(sql, params);
    await db.query(`release savepoint ${name}`);
    return null;
  } catch (e) {
    await db.query(`rollback to savepoint ${name}`);
    return (e as Error).message;
  }
}
