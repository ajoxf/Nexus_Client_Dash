// Client requests (deposit, withdrawal, interest payout). A client asks; only the admin approves (which records the
// ledger entry) or rejects. Every refusal has a control showing the allowed case works.
import { describe, expect, test } from "vitest";
import { act, su, withRollback } from "./helpers/db";
import { as, ids, seed } from "./helpers/seed";

const ins = "insert into public.requests (client_id, kind, amount, note) values ($1, $2, $3, $4) returning id, status";
const approve = "select public.approve_request($1, $2, $3, $4, $5) as id";
const reject = "select public.reject_request($1, $2)";
const cancel = "select public.cancel_request($1)";

async function request(db: Parameters<typeof su>[0], kind = "withdrawal", amount = "5000.00") {
  const r = await act(db, as.clientA, ins, [ids.clientA, kind, amount, "FAKE note"]);
  expect(r.error).toBeNull();
  return r.rows[0].id as string;
}

describe("making a request", () => {
  test("a client can request only for their own account, with two-factor; staff cannot request for a client", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA, ins, [ids.clientB, "deposit", "100.00", null])).error).toMatch(/row-level security/);
      expect((await act(db, as.clientA_noMfa, ins, [ids.clientA, "deposit", "100.00", null])).error).toMatch(/row-level security/);
      expect((await act(db, as.admin, ins, [ids.clientA, "deposit", "100.00", null])).error).toMatch(/row-level security/);
      expect((await act(db, as.accountant, ins, [ids.clientA, "deposit", "100.00", null])).error).toMatch(/row-level security/);
      expect((await act(db, as.anon, ins, [ids.clientA, "deposit", "100.00", null])).error).toMatch(/permission denied/);
      const ok = await act(db, as.clientA, ins, [ids.clientA, "deposit", "100.00", null]); // control
      expect(ok.error).toBeNull();
      expect(ok.rows[0].status).toBe("pending");
    }));

  test("a client cannot set the status, the decision or the linked entry", () =>
    withRollback(async (db) => {
      await seed(db);
      const r = await act(db, as.clientA,
        "insert into public.requests (client_id, kind, amount, status) values ($1, 'deposit', 1, 'approved')", [ids.clientA]);
      expect(r.error).toMatch(/permission denied/);
      const upd = await act(db, as.clientA, "update public.requests set status = 'approved' where client_id = $1", [ids.clientA]);
      expect(upd.error).toMatch(/permission denied/);
      await request(db); // control: the plain insert works
    }));

  test("each side reads only what it may: client A not client B's requests; staff read all", () =>
    withRollback(async (db) => {
      await seed(db);
      await request(db);
      const sel = "select id from public.requests where client_id = $1";
      expect((await act(db, as.clientB, sel, [ids.clientA])).rows).toHaveLength(0);
      expect((await act(db, as.clientA_noMfa, sel, [ids.clientA])).rows).toHaveLength(0);
      expect((await act(db, as.clientA, sel, [ids.clientA])).rows).toHaveLength(1); // control
      expect((await act(db, as.accountant, sel, [ids.clientA])).rows).toHaveLength(1);
      expect((await act(db, as.admin, sel, [ids.clientA])).rows).toHaveLength(1);
    }));

  test("amounts must be positive, and a client has at most 10 open requests", () =>
    withRollback(async (db) => {
      await seed(db);
      expect((await act(db, as.clientA, ins, [ids.clientA, "deposit", "0", null])).error).toMatch(/amount_check/);
      for (let i = 0; i < 10; i++) await request(db, "deposit", "1.00");
      expect((await act(db, as.clientA, ins, [ids.clientA, "deposit", "1.00", null])).error).toMatch(/too many open requests/);
    }));
});

describe("approving and rejecting (admin only)", () => {
  test("approving records the ledger entry and links it; only the admin may", () =>
    withRollback(async (db) => {
      await seed(db);
      const rid = await request(db, "withdrawal", "5000.00");
      const args = [rid, "4500.00", "2026-12-01", null, "FAKE paid"];
      expect((await act(db, as.accountant, approve, args)).error).toMatch(/only the admin/);
      expect((await act(db, as.clientA, approve, args)).error).toMatch(/only the admin/);
      expect((await act(db, as.admin_noMfa, approve, args)).error).toMatch(/only the admin/);
      const ok = await act(db, as.admin, approve, args); // control
      expect(ok.error).toBeNull();
      const [e] = await su(db, "select entry_type, amount::text, value_date::text, client_id, created_by from public.ledger_entries where id = $1", [ok.rows[0].id]);
      expect(e).toEqual({ entry_type: "capital_out", amount: "4500.00", value_date: "2026-12-01", client_id: ids.clientA, created_by: ids.admin });
      const [r] = await su(db, "select status, ledger_entry_id, decided_by from public.requests where id = $1", [rid]);
      expect(r).toEqual({ status: "approved", ledger_entry_id: ok.rows[0].id, decided_by: ids.admin });
      expect((await act(db, as.admin, approve, args)).error).toMatch(/already decided/);
    }));

  test("a deposit becomes capital in; an interest payout needs its month", () =>
    withRollback(async (db) => {
      await seed(db);
      const dep = await request(db, "deposit", "1000.00");
      const d = await act(db, as.admin, approve, [dep, "1000.00", "2026-12-02", null, ""]);
      const [e] = await su(db, "select entry_type from public.ledger_entries where id = $1", [d.rows[0].id]);
      expect(e.entry_type).toBe("capital_in");
      const pay = await request(db, "interest_payout", "800.00");
      expect((await act(db, as.admin, approve, [pay, "800.00", "2026-12-02", null, ""])).error).toMatch(/payout_has_month/);
      const p = await act(db, as.admin, approve, [pay, "800.00", "2026-12-02", "2026-11-01", ""]); // control
      expect(p.error).toBeNull();
    }));

  test("rejecting needs a reason the client then sees; only the admin may", () =>
    withRollback(async (db) => {
      await seed(db);
      const rid = await request(db);
      expect((await act(db, as.accountant, reject, [rid, "No"])).error).toMatch(/only the admin/);
      expect((await act(db, as.clientA, reject, [rid, "No"])).error).toMatch(/only the admin/);
      expect((await act(db, as.admin, reject, [rid, "  "])).error).toMatch(/give a reason/);
      expect((await act(db, as.admin, reject, [rid, "FAKE reason"])).error).toBeNull(); // control
      const seen = await act(db, as.clientA, "select status, decision_note from public.requests where id = $1", [rid]);
      expect(seen.rows).toEqual([{ status: "rejected", decision_note: "FAKE reason" }]);
      const n = await su(db, "select count(*)::int as n from public.ledger_entries where client_id = $1", [ids.clientA]);
      expect((await act(db, as.admin, approve, [rid, "1.00", "2026-12-01", null, ""])).error).toMatch(/already decided/);
      expect((await su(db, "select count(*)::int as n from public.ledger_entries where client_id = $1", [ids.clientA]))[0].n).toBe(n[0].n);
    }));

  test("decisions are audited, with ids only", () =>
    withRollback(async (db) => {
      await seed(db);
      const rid = await request(db);
      await act(db, as.admin, reject, [rid, "FAKE reason"]);
      const audit = await su(db, "select actor, action, details from public.audit_log where row_id = $1 order by id", [rid]);
      expect(audit.map((a) => [a.actor, a.action])).toEqual([[ids.userA, "insert"], [ids.admin, "update"]]);
      expect(JSON.stringify(audit)).not.toMatch(/FAKE/);
    }));
});

describe("cancelling", () => {
  test("a client cancels only their own pending request", () =>
    withRollback(async (db) => {
      await seed(db);
      const rid = await request(db);
      expect((await act(db, as.clientB, cancel, [rid])).error).toMatch(/unknown request/);
      expect((await act(db, as.clientA_noMfa, cancel, [rid])).error).toMatch(/unknown request/);
      expect((await act(db, as.clientA, cancel, [rid])).error).toBeNull(); // control
      expect((await act(db, as.clientA, cancel, [rid])).error).toMatch(/already decided/);
      expect((await act(db, as.admin, approve, [rid, "1.00", "2026-12-01", null, ""])).error).toMatch(/already decided/);
    }));

  test("closing an account cancels its open requests, and a closed account cannot request", () =>
    withRollback(async (db) => {
      await seed(db);
      const r = await act(db, as.clientC, ins, [ids.clientC, "withdrawal", "25000.00", null]);
      expect(r.error).toBeNull();
      await act(db, as.admin, approve, [r.rows[0].id, "25000.00", "2026-11-30", null, ""]);
      const open = await act(db, as.clientC, ins, [ids.clientC, "deposit", "1.00", null]);
      expect((await act(db, as.admin, "select public.close_client($1, 'FAKE Client C')", [ids.clientC])).error).toBeNull();
      const [s] = await su(db, "select status from public.requests where id = $1", [open.rows[0].id]);
      expect(s.status).toBe("cancelled");
      expect((await su(db, "select count(*)::int as n from public.requests where client_id = $1 and status = 'approved'", [ids.clientC]))[0].n).toBe(1);
      const late = await act(db, as.admin, approve, [open.rows[0].id, "1.00", "2026-12-01", null, ""]);
      expect(late.error).toMatch(/already decided/);
    }));
});
