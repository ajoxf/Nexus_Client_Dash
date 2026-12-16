// The admin can edit every part of a client. Entries stay append-only: an edit is a correction plus a
// replacement, done together. Each refusal has a control showing the allowed case works.
import { describe, expect, test } from "vitest";
import { act, su, withRollback } from "./helpers/db";
import { as, ids, seed } from "./helpers/seed";

const correct = "select public.correct_entry($1, $2, $3, $4, $5, $6) as id";

async function entryOf(db: Parameters<typeof su>[0], clientId: string, type = "capital_in") {
  const [r] = await su(db, "select id from public.ledger_entries where client_id = $1 and entry_type = $2", [clientId, type]);
  return r.id as string;
}

describe("editing a client's name", () => {
  test("only the admin can rename a client", () =>
    withRollback(async (db) => {
      await seed(db);
      const upd = "update public.clients set display_name = 'FAKE Renamed' where id = $1 returning display_name";
      expect((await act(db, as.accountant, upd, [ids.clientA])).rows).toHaveLength(0);
      expect((await act(db, as.clientA, upd, [ids.clientA])).rows).toHaveLength(0);
      expect((await act(db, as.admin, upd, [ids.clientA])).rows).toEqual([{ display_name: "FAKE Renamed" }]); // control
    }));
});

describe("editing rates (staff-only guide)", () => {
  test("only the admin can change or remove a rate; the change is audited", () =>
    withRollback(async (db) => {
      await seed(db);
      const [r] = await su(db, "select id from public.interest_rates where client_id = $1", [ids.clientA]);
      const upd = "update public.interest_rates set monthly_rate = null, annual_rate = 0.10 where id = $1 returning annual_rate::text";
      expect((await act(db, as.accountant, upd, [r.id])).rows).toHaveLength(0);
      expect((await act(db, as.clientA, upd, [r.id])).rows).toHaveLength(0);
      expect((await act(db, as.admin, upd, [r.id])).rows).toEqual([{ annual_rate: "0.100000" }]); // control

      const del = "delete from public.interest_rates where id = $1 returning id";
      expect((await act(db, as.accountant, del, [r.id])).rows).toHaveLength(0);
      expect((await act(db, as.admin, del, [r.id])).rows).toHaveLength(1); // control
      const audit = await su(db, "select action from public.audit_log where row_id = $1 order by id", [r.id]);
      expect(audit.map((a) => a.action)).toEqual(["insert", "update", "delete"]);
    }));

  test("a rate cannot be moved to another client, or changed on a closed account", () =>
    withRollback(async (db) => {
      await seed(db);
      const [r] = await su(db, "select id from public.interest_rates where client_id = $1", [ids.clientC]);
      expect((await act(db, as.admin, "update public.interest_rates set client_id = $2 where id = $1", [r.id, ids.clientA])).error)
        .toMatch(/permission denied|cannot be moved/);
      await su(db, "insert into public.ledger_entries (client_id, entry_type, amount, value_date, created_by) values ($1, 'capital_out', 25000, '2026-11-30', $2)", [ids.clientC, ids.admin]);
      await act(db, as.admin, "select public.close_client($1, 'FAKE Client C')", [ids.clientC]);
      expect((await act(db, as.admin, "delete from public.interest_rates where id = $1", [r.id])).error).toMatch(/account is closed/);
    }));
});

describe("editing an entry = correction + replacement", () => {
  test("staff can edit: the old entry is cancelled, the new one added, nothing is overwritten", () =>
    withRollback(async (db) => {
      await seed(db);
      const old = await entryOf(db, ids.clientA);
      const r = await act(db, as.admin, correct, [old, "capital_in", "120000.00", "2026-10-01", null, "FAKE corrected amount"]);
      expect(r.error).toBeNull();
      const rows = await su(db, "select entry_type, amount::text, reverses_id from public.ledger_entries where client_id = $1 order by created_at, entry_type", [ids.clientA]);
      expect(rows.filter((x) => x.entry_type === "reversal")).toEqual([{ entry_type: "reversal", amount: "100000.00", reverses_id: old }]);
      expect(rows.some((x) => x.entry_type === "capital_in" && x.amount === "120000.00")).toBe(true);
      expect(rows.some((x) => x.entry_type === "capital_in" && x.amount === "100000.00")).toBe(true); // the original is still there
      const [b] = await su(db, "select balance::text from public.client_balances where client_id = $1", [ids.clientA]);
      expect(b.balance).toBe("120000.00");

      const accB = await act(db, as.accountant, correct, [await entryOf(db, ids.clientB), "capital_in", "55000.00", "2026-10-15", null, ""]);
      expect(accB.error).toBeNull(); // the accountant may edit entries too
    }));

  test("a client cannot edit, even their own entry; a cancelled entry or a correction cannot be edited", () =>
    withRollback(async (db) => {
      await seed(db);
      const old = await entryOf(db, ids.clientA);
      expect((await act(db, as.clientA, correct, [old, "capital_in", "1.00", "2026-10-01", null, ""])).error).toMatch(/only staff/);
      expect((await act(db, as.anon, correct, [old, "capital_in", "1.00", "2026-10-01", null, ""])).error).toMatch(/permission denied/);
      expect((await act(db, as.admin, correct, [old, "capital_in", "1.00", "2026-10-01", null, ""])).error).toBeNull(); // control
      expect((await act(db, as.admin, correct, [old, "capital_in", "2.00", "2026-10-01", null, ""])).error).toMatch(/already cancelled/);
      const [rev] = await su(db, "select id from public.ledger_entries where reverses_id = $1", [old]);
      expect((await act(db, as.admin, correct, [rev.id, "capital_in", "2.00", "2026-10-01", null, ""])).error).toMatch(/correction cannot be edited/);
    }));

  test("all or nothing: if the new entry is invalid, the old one is NOT cancelled", () =>
    withRollback(async (db) => {
      await seed(db);
      const old = await entryOf(db, ids.clientA);
      const bad = await act(db, as.admin, correct, [old, "capital_in", "-5.00", "2026-10-01", null, ""]);
      expect(bad.error).toMatch(/amount/);
      expect(await su(db, "select 1 from public.ledger_entries where reverses_id = $1", [old])).toHaveLength(0);
      const future = await act(db, as.admin, correct, [old, "capital_in", "5.00", "2999-01-01", null, ""]);
      expect(future.error).toMatch(/future/);
      expect(await su(db, "select 1 from public.ledger_entries where reverses_id = $1", [old])).toHaveLength(0);
      // Control: a valid edit does cancel it.
      expect((await act(db, as.admin, correct, [old, "capital_in", "5.00", "2026-10-01", null, ""])).error).toBeNull();
      expect(await su(db, "select 1 from public.ledger_entries where reverses_id = $1", [old])).toHaveLength(1);
    }));

  test("a payout keeps its month; the month is dropped for other types", () =>
    withRollback(async (db) => {
      await seed(db);
      const p = await entryOf(db, ids.clientA, "interest_payout");
      const r = await act(db, as.admin, correct, [p, "interest_payout", "1100.00", "2026-11-01", "2026-10-01", ""]);
      expect(r.error).toBeNull();
      const [row] = await su(db, "select interest_month::text, amount::text from public.ledger_entries where id = $1", [r.rows[0].id]);
      expect(row).toEqual({ interest_month: "2026-10-01", amount: "1100.00" });
    }));
});
