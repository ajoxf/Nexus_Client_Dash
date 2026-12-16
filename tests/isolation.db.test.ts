// Proves per-client isolation is enforced by the DATABASE. Every "blocked" case has a control
// ("allowed" case) so a policy that blocks everything cannot pass.
import { describe, expect, test } from "vitest";
import { act, su, withRollback } from "./helpers/db";
import { as, ids, seed } from "./helpers/seed";

const seededClients = [ids.clientA, ids.clientB, ids.clientC];
const seededUsers = [ids.admin, ids.accountant, ids.userA, ids.userB, ids.userC];
const tables = ["ledger_entries", "ledger_view", "client_balances", "clients"] as const;
const clientCol = (t: string) => (t === "clients" ? "id" : "client_id");

describe("a client reads only their own rows", () => {
  for (const t of tables) {
    test(`${t}: client A sees A only; cannot see B even when asking for B`, () =>
      withRollback(async (db) => {
        await seed(db);
        const col = clientCol(t);
        const mine = await act(db, as.clientA, `select ${col} as cid from public.${t}`);
        expect(mine.error).toBeNull();
        expect(mine.rows.length).toBeGreaterThan(0); // control: own data visible
        expect(new Set(mine.rows.map((r) => r.cid))).toEqual(new Set([ids.clientA]));

        const theirs = await act(db, as.clientA, `select 1 from public.${t} where ${col} = $1`, [ids.clientB]);
        expect(theirs.error).toBeNull();
        expect(theirs.rows).toHaveLength(0);

        // Control: B's rows really exist (seen by superuser) and B can see them.
        expect((await su(db, `select 1 from public.${t} where ${col} = $1`, [ids.clientB])).length).toBeGreaterThan(0);
        const bOwn = await act(db, as.clientB, `select ${col} as cid from public.${t}`);
        expect(new Set(bOwn.rows.map((r) => r.cid))).toEqual(new Set([ids.clientB]));
      }));
  }

  test("client balance shows the right figures for A only", () =>
    withRollback(async (db) => {
      await seed(db);
      const r = await act(db, as.clientA, "select balance, capital_in_total, interest_paid_total from public.client_balances");
      expect(r.rows).toEqual([{ balance: "100000.00", capital_in_total: "100000.00", interest_paid_total: "1000.00" }]);
    }));
});

describe("staff see every client (control for the isolation tests)", () => {
  for (const who of ["admin", "accountant"] as const) {
    test(`${who} sees all three clients' entries and balances`, () =>
      withRollback(async (db) => {
        await seed(db);
        const e = await act(db, as[who], "select distinct client_id from public.ledger_entries where client_id = any($1)", [seededClients]);
        expect(new Set(e.rows.map((r) => r.client_id))).toEqual(new Set([ids.clientA, ids.clientB, ids.clientC]));
        const b = await act(db, as[who], "select client_id from public.client_balances where client_id = any($1)", [seededClients]);
        expect(b.rows).toHaveLength(3);
      }));
  }
});

describe("two-factor is required by the database", () => {
  test("client signed in without the authenticator code (aal1) sees nothing; with it (aal2) sees own rows", () =>
    withRollback(async (db) => {
      await seed(db);
      for (const t of tables) {
        expect((await act(db, as.clientA_noMfa, `select 1 from public.${t}`)).rows).toHaveLength(0);
        expect((await act(db, as.clientA, `select 1 from public.${t}`)).rows.length).toBeGreaterThan(0);
      }
    }));

  test("admin without two-factor cannot read or write; with it can", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.admin_noMfa, "select 1 from public.ledger_entries")).rows).toHaveLength(0);
      const ins = await act(db, as.admin_noMfa,
        "insert into public.ledger_entries (client_id, entry_type, amount, value_date) values ($1, 'capital_in', 10, '2026-12-01')",
        [ids.clientA]);
      expect(ins.error).toMatch(/row-level security/);
      const ok = await act(db, as.admin,
        "insert into public.ledger_entries (client_id, entry_type, amount, value_date) values ($1, 'capital_in', 10, '2026-12-01') returning id",
        [ids.clientA]);
      expect(ok.error).toBeNull();
    }));
});

describe("anonymous visitors get nothing", () => {
  for (const t of [...tables, "profiles", "interest_rates", "audit_log"]) {
    test(`anon is denied on ${t}`, () =>
      withRollback(async (db) => {
        await seed(db);
        const r = await act(db, as.anon, `select 1 from public.${t}`);
        expect(r.error).toMatch(/permission denied/);
      }));
  }
});

describe("a signed-in user with no profile gets nothing", () => {
  test("stranger sees no rows; admin (control) does", () =>
    withRollback(async (db) => {
      await seed(db);
      for (const t of [...tables, "profiles"]) {
        expect((await act(db, as.stranger, `select 1 from public.${t}`)).rows).toHaveLength(0);
        expect((await act(db, as.admin, `select 1 from public.${t}`)).rows.length).toBeGreaterThan(0);
      }
    }));
});

describe("clients cannot write anything", () => {
  test("client cannot add a ledger entry, even to their own account; accountant (control) can", () =>
    withRollback(async (db) => {
      await seed(db);
      const sql = "insert into public.ledger_entries (client_id, entry_type, amount, value_date) values ($1, 'capital_in', 5, '2026-12-01') returning created_by";
      expect((await act(db, as.clientA, sql, [ids.clientA])).error).toMatch(/row-level security/);
      const ok = await act(db, as.accountant, sql, [ids.clientA]);
      expect(ok.error).toBeNull();
      expect(ok.rows[0].created_by).toBe(ids.accountant); // author stamped by the database
    }));

  test("client cannot rename or disable their client record; admin (control) can", () =>
    withRollback(async (db) => {
      await seed(db);
      const sql = "update public.clients set display_name = 'FAKE renamed' where id = $1 returning id";
      const r = await act(db, as.clientA, sql, [ids.clientA]);
      expect(r.rows).toHaveLength(0);
      expect((await act(db, as.admin, sql, [ids.clientA])).rows).toHaveLength(1);
    }));

  test("client cannot create a client; accountant cannot either; admin (control) can", () =>
    withRollback(async (db) => {
      await seed(db);
      const sql = "insert into public.clients (display_name) values ('FAKE new') returning id";
      expect((await act(db, as.clientA, sql)).error).toMatch(/row-level security/);
      expect((await act(db, as.accountant, sql)).error).toMatch(/row-level security/);
      expect((await act(db, as.admin, sql)).error).toBeNull();
    }));

  test("nobody with an API login can insert profiles (logins are made server-side by the admin flow)", () =>
    withRollback(async (db) => {
      await seed(db);
      for (const who of [as.clientA, as.accountant, as.admin]) {
        const r = await act(db, who, "insert into public.profiles (user_id, role) values ($1, 'admin')", [ids.stranger]);
        expect(r.error).toMatch(/permission denied/);
      }
    }));
});

describe("staff-only and admin-only data", () => {
  test("interest rates: a client reads only their OWN rate (for interest accrued); staff read all (control)", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA, "select client_id from public.interest_rates")).rows.map((r) => r.client_id)).toEqual([ids.clientA]);
      expect((await act(db, as.clientA, "select 1 from public.interest_rates where client_id = $1", [ids.clientB])).rows).toHaveLength(0);
      expect((await su(db, "select 1 from public.interest_rates where client_id = $1", [ids.clientB])).length).toBe(1); // control: it exists
      expect((await act(db, as.accountant, "select 1 from public.interest_rates where client_id = any($1)", [seededClients])).rows).toHaveLength(3);
      expect((await act(db, as.admin, "select 1 from public.interest_rates where client_id = any($1)", [seededClients])).rows).toHaveLength(3);
    }));

  test("only the admin sets interest rates (not the client, not the accountant)", () =>
    withRollback(async (db) => {
      await seed(db);
      const sql = "insert into public.interest_rates (client_id, monthly_rate, effective_from) values ($1, 0.012, '2026-12-01')";
      expect((await act(db, as.clientA, sql, [ids.clientA])).error).toMatch(/row-level security/);
      expect((await act(db, as.accountant, sql, [ids.clientA])).error).toMatch(/row-level security/);
      expect((await act(db, as.admin, sql, [ids.clientA])).error).toBeNull();
    }));

  test("a rate may be entered per annum (admin only); exactly one basis per rate", () =>
    withRollback(async (db) => {
      await seed(db);
      const pa = "insert into public.interest_rates (client_id, annual_rate, effective_from) values ($1, 0.12, '2026-12-02')";
      expect((await act(db, as.accountant, pa, [ids.clientA])).error).toMatch(/row-level security/);
      expect((await act(db, as.admin, pa, [ids.clientA])).error).toBeNull();
      const both = "insert into public.interest_rates (client_id, monthly_rate, annual_rate, effective_from) values ($1, 0.01, 0.12, '2026-12-03')";
      expect((await act(db, as.admin, both, [ids.clientA])).error).toMatch(/rate_has_one_basis/);
      const none = "insert into public.interest_rates (client_id, effective_from) values ($1, '2026-12-04')";
      expect((await act(db, as.admin, none, [ids.clientA])).error).toMatch(/rate_has_one_basis/);
      const tooHigh = "insert into public.interest_rates (client_id, annual_rate, effective_from) values ($1, 1.5, '2026-12-05')";
      expect((await act(db, as.admin, tooHigh, [ids.clientA])).error).toMatch(/annual_rate/);
    }));

  test("audit log: admin only", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA, "select 1 from public.audit_log")).rows).toHaveLength(0);
      expect((await act(db, as.accountant, "select 1 from public.audit_log")).rows).toHaveLength(0);
      expect((await act(db, as.admin, "select 1 from public.audit_log")).rows.length).toBeGreaterThan(0);
    }));

  test("profiles: a client sees only their own profile; admin sees all", () =>
    withRollback(async (db) => {
      await seed(db);
      const mine = await act(db, as.clientA, "select user_id from public.profiles");
      expect(mine.rows).toEqual([{ user_id: ids.userA }]);
      expect((await act(db, as.admin, "select 1 from public.profiles where user_id = any($1)", [seededUsers])).rows).toHaveLength(5);
    }));
});

describe("disabling access", () => {
  test("disabled login sees nothing; control: same user before disabling sees own rows", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA, "select 1 from public.ledger_entries")).rows.length).toBeGreaterThan(0);
      await su(db, "update public.profiles set is_active = false where user_id = $1", [ids.userA]);
      expect((await act(db, as.clientA, "select 1 from public.ledger_entries")).rows).toHaveLength(0);
    }));

  test("disabled client account: its login sees nothing; other clients unaffected (control)", () =>
    withRollback(async (db) => {
      await seed(db);
      const r = await act(db, as.admin, "update public.clients set is_active = false where id = $1 returning id", [ids.clientA]);
      expect(r.rows).toHaveLength(1);
      expect((await act(db, as.clientA, "select 1 from public.ledger_entries")).rows).toHaveLength(0);
      expect((await act(db, as.clientB, "select 1 from public.ledger_entries")).rows.length).toBeGreaterThan(0);
      // Staff still see the disabled client's history.
      expect((await act(db, as.admin, "select 1 from public.ledger_entries where client_id = $1", [ids.clientA])).rows.length).toBeGreaterThan(0);
    }));
});

describe("settings (timezone)", () => {
  test("anyone can read the timezone; only the admin can change it", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.anon, "select timezone from public.app_settings")).rows).toEqual([{ timezone: "Asia/Dubai" }]);
      const upd = "update public.app_settings set timezone = 'Asia/Singapore' returning timezone";
      expect((await act(db, as.anon, upd)).error).toMatch(/permission denied/);
      expect((await act(db, as.clientA, upd)).rows).toHaveLength(0);
      expect((await act(db, as.accountant, upd)).rows).toHaveLength(0);
      expect((await act(db, as.admin, upd)).rows).toEqual([{ timezone: "Asia/Singapore" }]);
    }));

  test("rate display basis: anyone can read it (default per annum); only the admin can change it", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA, "select rate_basis from public.app_settings")).rows).toEqual([{ rate_basis: "annual" }]);
      const upd = "update public.app_settings set rate_basis = 'monthly' returning rate_basis";
      expect((await act(db, as.clientA, upd)).rows).toHaveLength(0);
      expect((await act(db, as.accountant, upd)).rows).toHaveLength(0);
      expect((await act(db, as.admin, upd)).rows).toEqual([{ rate_basis: "monthly" }]);
      expect((await act(db, as.admin, "update public.app_settings set rate_basis = 'weekly'")).error).toMatch(/rate_basis/);
    }));

  test("show rate to clients: off by default; only the admin can turn it on", () =>
    withRollback(async (db) => {
      await seed(db);
      const def = await su(db, "select column_default from information_schema.columns where table_name = 'app_settings' and column_name = 'show_rate_to_clients'");
      expect(def[0].column_default).toBe("false");
      await su(db, "update public.app_settings set show_rate_to_clients = false"); // start from off (rolled back)
      expect((await act(db, as.clientA, "select show_rate_to_clients from public.app_settings")).rows).toEqual([{ show_rate_to_clients: false }]);
      const upd = "update public.app_settings set show_rate_to_clients = true returning show_rate_to_clients";
      expect((await act(db, as.clientA, upd)).rows).toHaveLength(0);
      expect((await act(db, as.accountant, upd)).rows).toHaveLength(0);
      expect((await act(db, as.admin, upd)).rows).toEqual([{ show_rate_to_clients: true }]); // control
    }));

  test("per-client show rate: follows the default (null) until the admin sets it; only the admin can change it", () =>
    withRollback(async (db) => {
      await seed(db);
      const read = `select show_rate from public.clients where id = '${ids.clientA}'`;
      expect((await act(db, as.clientA, read)).rows).toEqual([{ show_rate: null }]); // the client reads their own
      expect((await act(db, as.clientB, read)).rows).toHaveLength(0); // not another client's
      const upd = `update public.clients set show_rate = true where id = '${ids.clientA}' returning show_rate`;
      expect((await act(db, as.clientA, upd)).rows ?? []).toHaveLength(0); // not even their own
      expect((await act(db, as.accountant, upd)).rows ?? []).toHaveLength(0);
      expect((await act(db, as.admin, upd)).rows).toEqual([{ show_rate: true }]); // control
      expect((await act(db, as.clientA, read)).rows).toEqual([{ show_rate: true }]);
      // The grant is for this column only: the admin still cannot change e.g. the currency directly.
      expect((await act(db, as.admin, `update public.clients set currency = 'EUR' where id = '${ids.clientA}'`)).error).toMatch(/permission denied/);
    }));

  test("interest day count: anyone can read it (default actual/365); only the admin can change it", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA, "select day_count from public.app_settings")).rows).toEqual([{ day_count: "actual_365" }]);
      const upd = "update public.app_settings set day_count = 'month' returning day_count";
      expect((await act(db, as.clientA, upd)).rows).toHaveLength(0);
      expect((await act(db, as.accountant, upd)).rows).toHaveLength(0);
      expect((await act(db, as.admin, upd)).rows).toEqual([{ day_count: "month" }]);
      expect((await act(db, as.admin, "update public.app_settings set day_count = 'actual_360'")).error).toMatch(/day_count/);
    }));

  test("an unknown timezone is refused; settings cannot be deleted", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.admin, "update public.app_settings set timezone = 'Mars/Olympus'")).error).toMatch(/time zone/);
      expect((await act(db, as.admin, "delete from public.app_settings")).error).toMatch(/permission denied/);
    }));
});
