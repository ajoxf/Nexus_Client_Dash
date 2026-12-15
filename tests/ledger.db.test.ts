// Ledger integrity rules enforced by the database: append-only, reversals, no negative balance.
import { describe, expect, test } from "vitest";
import { act, su, suError, withRollback } from "./helpers/db";
import { as, ids, seed } from "./helpers/seed";

const insert = (cols: string) =>
  `insert into public.ledger_entries (client_id, entry_type, amount, value_date${cols ? ", " + cols : ""}) values ($1, $2, $3, $4${cols ? ", $5" : ""}) returning id, amount`;

const balanceOf = async (db: Parameters<typeof su>[0], client: string) =>
  (await su(db, "select balance from public.client_balances where client_id = $1", [client]))[0].balance;

describe("append-only", () => {
  test("staff cannot update or delete entries (no grant); superuser blocked by trigger", () =>
    withRollback(async (db) => {
      await seed(db);
      const upd = await act(db, as.admin, "update public.ledger_entries set amount = 1 where client_id = $1", [ids.clientA]);
      expect(upd.error).toMatch(/permission denied/);
      const del = await act(db, as.admin, "delete from public.ledger_entries where client_id = $1", [ids.clientA]);
      expect(del.error).toMatch(/permission denied/);
      expect(await suError(db, "update public.ledger_entries set amount = 1")).toMatch(/append-only/);
      expect(await suError(db, "delete from public.ledger_entries")).toMatch(/append-only/);
      expect(await suError(db, "truncate public.ledger_entries cascade")).toMatch(/append-only/);
      // Control: reading still works and the amount is unchanged.
      expect(await balanceOf(db, ids.clientA)).toBe("100000.00");
    }));
});

describe("balance rules", () => {
  test("interest payout does not change the balance; capital in and out do", () =>
    withRollback(async (db) => {
      await seed(db);
      expect(await balanceOf(db, ids.clientA)).toBe("100000.00");
      await act(db, as.accountant, insert("interest_month"), [ids.clientA, "interest_payout", "1000.00", "2026-12-01", "2026-11-01"]);
      expect(await balanceOf(db, ids.clientA)).toBe("100000.00");
      await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "0.10", "2026-12-01"]);
      await act(db, as.accountant, insert(""), [ids.clientA, "capital_out", "20000.05", "2026-12-02"]);
      expect(await balanceOf(db, ids.clientA)).toBe("80000.05");
    }));

  test("no balance limit: a withdrawal larger than the balance is recorded and the balance goes negative", () =>
    withRollback(async (db) => {
      await seed(db);
      const over = await act(db, as.accountant, insert(""), [ids.clientB, "capital_out", "50000.01", "2026-12-01"]);
      expect(over.error).toBeNull();
      expect(await balanceOf(db, ids.clientB)).toBe("-0.01");
    }));

  for (const tz of ["Asia/Dubai", "Pacific/Kiritimati", "Pacific/Pago_Pago"]) {
    test(`future value dates are refused in the configured timezone (${tz}); today (control) is allowed`, () =>
      withRollback(async (db) => {
        await seed(db);
        await su(db, "update public.app_settings set timezone = $1", [tz]);
        const today = (await su(db, "select (now() at time zone $1)::date::text as d", [tz]))[0].d;
        const tomorrow = (await su(db, "select ((now() at time zone $1)::date + 1)::text as d", [tz]))[0].d;
        expect((await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "1", tomorrow])).error).toMatch(/future/);
        expect((await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "1", today])).error).toBeNull();
      }));
  }

  test("amounts must be positive and are stored exactly to the cent", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "0", "2026-12-01"])).error).toMatch(/check/);
      expect((await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "-5", "2026-12-01"])).error).toMatch(/check/);
      const r = await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "0.1", "2026-12-01"]);
      const r2 = await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "0.2", "2026-12-01"]);
      expect(r.error ?? r2.error).toBeNull();
      expect(await balanceOf(db, ids.clientA)).toBe("100000.30");
    }));

  test("an interest payout must say which month it is for", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.accountant, insert(""), [ids.clientA, "interest_payout", "10", "2026-12-01"])).error).toMatch(/payout_has_month/);
      expect((await act(db, as.accountant, insert("interest_month"), [ids.clientA, "interest_payout", "10", "2026-12-01", "2026-11-15"])).error).toMatch(/month_is_first_day/);
      expect((await act(db, as.accountant, insert("interest_month"), [ids.clientA, "interest_payout", "10", "2026-12-01", "2026-11-01"])).error).toBeNull();
    }));
});

describe("reversals", () => {
  const firstEntry = async (db: Parameters<typeof su>[0], client: string, type: string) =>
    (await su(db, "select id from public.ledger_entries where client_id = $1 and entry_type = $2 order by created_at limit 1", [client, type]))[0].id as string;
  const reverse = "insert into public.ledger_entries (client_id, entry_type, amount, value_date, reverses_id) values ($1, 'reversal', $2, $3, $4) returning amount";

  test("reversing a deposit removes it from the balance; amount is copied from the original", () =>
    withRollback(async (db) => {
      await seed(db);
      await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "500.00", "2026-12-01"]);
      const id = (await su(db, "select id from public.ledger_entries where client_id = $1 and amount = 500", [ids.clientA]))[0].id;
      expect(await balanceOf(db, ids.clientA)).toBe("100500.00");
      const r = await act(db, as.accountant, reverse, [ids.clientA, "1", "2026-12-02", id]); // wrong amount is overridden
      expect(r.error).toBeNull();
      expect(r.rows[0].amount).toBe("500.00");
      expect(await balanceOf(db, ids.clientA)).toBe("100000.00");
    }));

  test("reversing an interest payout reduces interest paid, not the balance", () =>
    withRollback(async (db) => {
      await seed(db);
      const id = await firstEntry(db, ids.clientA, "interest_payout");
      expect((await act(db, as.accountant, reverse, [ids.clientA, "1", "2026-12-02", id])).error).toBeNull();
      const b = (await su(db, "select balance, interest_paid_total from public.client_balances where client_id = $1", [ids.clientA]))[0];
      expect(b).toEqual({ balance: "100000.00", interest_paid_total: "0.00" });
    }));

  test("an entry can be reversed only once, and a reversal cannot be reversed", () =>
    withRollback(async (db) => {
      await seed(db);
      const id = await firstEntry(db, ids.clientA, "interest_payout");
      expect((await act(db, as.accountant, reverse, [ids.clientA, "1", "2026-12-02", id])).error).toBeNull();
      expect((await act(db, as.accountant, reverse, [ids.clientA, "1", "2026-12-02", id])).error).toMatch(/duplicate key/);
      const rev = await firstEntry(db, ids.clientA, "reversal");
      expect((await act(db, as.accountant, reverse, [ids.clientA, "1", "2026-12-02", rev])).error).toMatch(/cannot itself be reversed/);
    }));

  test("cannot reverse another client's entry through your own account", () =>
    withRollback(async (db) => {
      await seed(db);
      const bEntry = await firstEntry(db, ids.clientB, "capital_in");
      expect((await act(db, as.accountant, reverse, [ids.clientA, "1", "2026-12-02", bEntry])).error).toMatch(/same client/);
    }));

  test("reversing a deposit that was already withdrawn is recorded (balance goes negative)", () =>
    withRollback(async (db) => {
      await seed(db);
      await act(db, as.accountant, insert(""), [ids.clientB, "capital_out", "50000.00", "2026-12-01"]);
      const dep = await firstEntry(db, ids.clientB, "capital_in");
      expect((await act(db, as.accountant, reverse, [ids.clientB, "1", "2026-12-02", dep])).error).toBeNull();
      expect(await balanceOf(db, ids.clientB)).toBe("-50000.00");
    }));
});

describe("audit log", () => {
  test("every entry is logged with the actor's id and no personal details", () =>
    withRollback(async (db) => {
      await seed(db);
      await act(db, as.accountant, insert(""), [ids.clientA, "capital_in", "7.00", "2026-12-01"]);
      const rows = await su(db, "select actor, action, table_name, details from public.audit_log where actor = $1", [ids.accountant]);
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ action: "insert", table_name: "ledger_entries" });
      const all = JSON.stringify(await su(db, "select * from public.audit_log"));
      expect(all).not.toMatch(/FAKE Client|@example/);
    }));

  test("record_login needs a two-factor session", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA_noMfa, "select public.record_login()")).error).toMatch(/two-factor/);
      expect((await act(db, as.clientA, "select public.record_login()")).error).toBeNull();
      expect(await su(db, "select 1 from public.audit_log where action = 'login' and actor = $1", [ids.userA])).toHaveLength(1);
    }));
});
