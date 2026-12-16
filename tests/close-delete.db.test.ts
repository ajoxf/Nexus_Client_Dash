// Closing and deleting a client account (admin only, name typed to confirm). Every refusal has a control
// showing the allowed case works, so a function that refuses everything cannot pass.
import { describe, expect, test } from "vitest";
import { act, su, withRollback } from "./helpers/db";
import { as, ids, seed } from "./helpers/seed";

const NEW_CLIENT = "c0000000-0000-4000-8000-0000000000dd";
const close = "select public.close_client($1, $2)";
const del = "select public.delete_client($1, $2)";

/** Client C (25,000 paid in) withdraws everything so its balance is zero. */
async function zeroC(db: Parameters<typeof su>[0]) {
  await su(db, `insert into public.ledger_entries (client_id, entry_type, amount, value_date, created_by)
                values ($1, 'capital_out', 25000, '2026-11-30', $2)`, [ids.clientC, ids.admin]);
}

describe("closing an account", () => {
  test("only the admin can close; the accountant and the client cannot", () =>
    withRollback(async (db) => {
      await seed(db);
      await zeroC(db);
      expect((await act(db, as.accountant, close, [ids.clientC, "FAKE Client C"])).error).toMatch(/only the admin/);
      expect((await act(db, as.clientC, close, [ids.clientC, "FAKE Client C"])).error).toMatch(/only the admin/);
      expect((await act(db, as.admin_noMfa, close, [ids.clientC, "FAKE Client C"])).error).toMatch(/only the admin/);
      expect((await act(db, as.anon, close, [ids.clientC, "FAKE Client C"])).error).toMatch(/permission denied/);
      // Control: the admin can.
      expect((await act(db, as.admin, close, [ids.clientC, "FAKE Client C"])).error).toBeNull();
      const [c] = await su(db, "select is_active, closed_at is not null as closed, closed_by from public.clients where id = $1", [ids.clientC]);
      expect(c).toEqual({ is_active: false, closed: true, closed_by: ids.admin });
    }));

  test("the name must be typed exactly", () =>
    withRollback(async (db) => {
      await seed(db);
      await zeroC(db);
      expect((await act(db, as.admin, close, [ids.clientC, "FAKE Client A"])).error).toMatch(/does not match/);
      expect((await act(db, as.admin, close, [ids.clientC, "fake client c"])).error).toMatch(/does not match/);
      expect((await act(db, as.admin, close, [ids.clientC, null])).error).toMatch(/does not match/);
      expect((await act(db, as.admin, close, [ids.clientC, "FAKE Client C"])).error).toBeNull(); // control
    }));

  test("the capital balance must be zero first", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.admin, close, [ids.clientC, "FAKE Client C"])).error).toMatch(/balance must be zero/);
      await zeroC(db);
      expect((await act(db, as.admin, close, [ids.clientC, "FAKE Client C"])).error).toBeNull(); // control
    }));

  test("a closed account keeps its history, takes no new entries or rates, and its login sees nothing", () =>
    withRollback(async (db) => {
      await seed(db);
      await zeroC(db);
      const before = (await act(db, as.clientC, "select 1 from public.ledger_entries")).rows.length;
      expect(before).toBeGreaterThan(0); // control: the client's login could see its history before closing
      await act(db, as.admin, close, [ids.clientC, "FAKE Client C"]);

      expect((await act(db, as.admin, "select 1 from public.ledger_entries where client_id = $1", [ids.clientC])).rows).toHaveLength(before);
      const ins = "insert into public.ledger_entries (client_id, entry_type, amount, value_date) values ($1, 'capital_in', 10, '2026-12-01')";
      expect((await act(db, as.admin, ins, [ids.clientC])).error).toMatch(/account is closed/);
      expect((await act(db, as.admin, ins, [ids.clientA])).error).toBeNull(); // control: an open account still takes entries
      const rate = "insert into public.interest_rates (client_id, annual_rate, effective_from) values ($1, 0.12, '2026-12-01')";
      expect((await act(db, as.admin, rate, [ids.clientC])).error).toMatch(/account is closed/);
      expect((await act(db, as.admin, rate, [ids.clientA])).error).toBeNull(); // control

      expect((await act(db, as.clientC, "select 1 from public.ledger_entries")).rows).toHaveLength(0);
      expect((await act(db, as.clientA, "select 1 from public.ledger_entries")).rows.length).toBeGreaterThan(0); // control

      // It cannot be re-enabled by switching it back on.
      expect((await act(db, as.admin, "update public.clients set is_active = true where id = $1", [ids.clientC])).error).toMatch(/closed_is_inactive/);
      expect((await act(db, as.admin, close, [ids.clientC, "FAKE Client C"])).error).toMatch(/already closed/);

      const audit = await su(db, "select actor, action from public.audit_log where row_id = $1 and action = 'close_client'", [ids.clientC]);
      expect(audit).toEqual([{ actor: ids.admin, action: "close_client" }]);
    }));
});

describe("deleting a client", () => {
  async function addEmpty(db: Parameters<typeof su>[0]) {
    await su(db, "insert into public.clients (id, display_name) values ($1, 'FAKE Mistake')", [NEW_CLIENT]);
    await su(db, "insert into public.interest_rates (client_id, annual_rate, effective_from) values ($1, 0.12, '2026-12-01')", [NEW_CLIENT]);
  }

  test("a client with no entries: only the admin can delete it, with the exact name", () =>
    withRollback(async (db) => {
      await seed(db);
      await addEmpty(db);
      expect((await act(db, as.accountant, del, [NEW_CLIENT, "FAKE Mistake"])).error).toMatch(/only the admin/);
      expect((await act(db, as.clientA, del, [NEW_CLIENT, "FAKE Mistake"])).error).toMatch(/only the admin/);
      expect((await act(db, as.anon, del, [NEW_CLIENT, "FAKE Mistake"])).error).toMatch(/permission denied/);
      expect((await act(db, as.admin, del, [NEW_CLIENT, "FAKE"])).error).toMatch(/does not match/);
      // Control: the admin with the right name.
      expect((await act(db, as.admin, del, [NEW_CLIENT, "FAKE Mistake"])).error).toBeNull();
      expect(await su(db, "select 1 from public.clients where id = $1", [NEW_CLIENT])).toHaveLength(0);
      expect(await su(db, "select 1 from public.interest_rates where client_id = $1", [NEW_CLIENT])).toHaveLength(0);
      expect(await su(db, "select action from public.audit_log where row_id = $1 and action = 'delete_client'", [NEW_CLIENT]))
        .toEqual([{ action: "delete_client" }]);
    }));

  test("a client with entries cannot be deleted (not even when every entry was cancelled); close it instead", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.admin, del, [ids.clientB, "FAKE Client B"])).error).toMatch(/has entries/);
      const [e] = await su(db, "select id from public.ledger_entries where client_id = $1", [ids.clientB]);
      await su(db, `insert into public.ledger_entries (client_id, entry_type, amount, value_date, reverses_id, created_by)
                    values ($1, 'reversal', 1, '2026-12-01', $2, $3)`, [ids.clientB, e.id, ids.admin]);
      expect((await act(db, as.admin, del, [ids.clientB, "FAKE Client B"])).error).toMatch(/has entries/);
      expect(await su(db, "select 1 from public.ledger_entries where client_id = $1", [ids.clientB])).toHaveLength(2);
    }));

  test("its login profile goes with it", () =>
    withRollback(async (db) => {
      await seed(db);
      await addEmpty(db);
      const uid = "a0000000-0000-4000-8000-0000000000d1";
      await su(db, "insert into auth.users (id, email, aud, role) values ($1, 'fake-dbtest-mistake@example.invalid', 'authenticated', 'authenticated')", [uid]);
      await su(db, "insert into public.profiles (user_id, role, client_id) values ($1, 'client', $2)", [uid, NEW_CLIENT]);
      expect((await act(db, as.admin, del, [NEW_CLIENT, "FAKE Mistake"])).error).toBeNull();
      expect(await su(db, "select 1 from public.profiles where user_id = $1", [uid])).toHaveLength(0);
      expect(await su(db, "select 1 from public.profiles where client_id = $1", [ids.clientA])).toHaveLength(1); // control
    }));
});
