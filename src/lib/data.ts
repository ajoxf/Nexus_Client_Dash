import "server-only";
import type { createClient } from "./supabase/server";
import type { LedgerRow, RateRow } from "./interest";

type SB = Awaited<ReturnType<typeof createClient>>;

export type Balance = {
  client_id: string;
  currency: string;
  capital_in_total: string;
  capital_out_total: string;
  interest_paid_total: string;
  balance: string;
  last_entry_date: string | null;
  entry_count: number;
};
export type LedgerViewRow = LedgerRow & {
  client_id: string;
  currency: string;
  description: string | null;
  created_at: string;
  effective_type: string;
};
export type ClientRow = {
  id: string; display_name: string; is_active: boolean; currency: string; created_at: string; closed_at: string | null;
  show_rate: boolean | null; // null = follow the default in Settings
};

/** Guard: money must arrive as strings. A number here would mean a float slipped in. */
export function assertMoneyText<T extends Record<string, unknown>>(rows: T[], keys: (keyof T)[]): T[] {
  for (const r of rows) for (const k of keys) {
    if (r[k] !== null && r[k] !== undefined && typeof r[k] !== "string") throw new Error("Money value was not exact text.");
  }
  return rows;
}

// Errors are reported without details: messages could contain data.
function check<T>(res: { data: T | null; error: unknown }): T {
  if (res.error || res.data === null) throw new Error("Could not load data.");
  return res.data;
}

export async function getClient(sb: SB, clientId: string): Promise<ClientRow | null> {
  const r = await sb.from("clients").select("id, display_name, is_active, currency, created_at, closed_at, show_rate").eq("id", clientId).maybeSingle();
  if (r.error) throw new Error("Could not load data.");
  return r.data;
}

export async function listClients(sb: SB): Promise<ClientRow[]> {
  return check(await sb.from("clients").select("id, display_name, is_active, currency, created_at, closed_at, show_rate").order("display_name"));
}

// Money and rates are always fetched as TEXT (::text) so they never pass through a JS float.
const BALANCE_COLS =
  "client_id, currency, capital_in_total::text, capital_out_total::text, interest_paid_total::text, balance::text, last_entry_date, entry_count";

const MONEY_KEYS: (keyof Balance)[] = ["capital_in_total", "capital_out_total", "interest_paid_total", "balance"];

export async function getBalance(sb: SB, clientId: string): Promise<Balance | null> {
  const r = await sb.from("client_balances").select(BALANCE_COLS).eq("client_id", clientId).maybeSingle();
  if (r.error) throw new Error("Could not load data.");
  const b = r.data as unknown as Balance | null;
  if (b) assertMoneyText([b], MONEY_KEYS);
  return b;
}

export async function listBalances(sb: SB): Promise<Balance[]> {
  return assertMoneyText(check(await sb.from("client_balances").select(BALANCE_COLS)) as unknown as Balance[], MONEY_KEYS);
}

const LEDGER_COLS =
  "id, client_id, entry_type, amount::text, currency, value_date, interest_month, description, reverses_id, reversed_by_id, created_at, effective_type";

export async function getLedger(sb: SB, clientId: string): Promise<LedgerViewRow[]> {
  const rows = check(
    await sb.from("ledger_view").select(LEDGER_COLS).eq("client_id", clientId)
      .order("value_date", { ascending: false }).order("created_at", { ascending: false }),
  ) as LedgerViewRow[];
  return assertMoneyText(rows, ["amount"]);
}

export async function listAllLedger(sb: SB): Promise<LedgerViewRow[]> {
  return assertMoneyText(check(await sb.from("ledger_view").select(LEDGER_COLS)) as LedgerViewRow[], ["amount"]);
}

export async function getRates(sb: SB, clientId: string): Promise<(RateRow & { id: string; created_at: string })[]> {
  return check(
    await sb.from("interest_rates").select("id, monthly_rate::text, annual_rate::text, effective_from, created_at").eq("client_id", clientId)
      .order("effective_from", { ascending: false }),
  );
}

export async function listAllRates(sb: SB): Promise<(RateRow & { client_id: string })[]> {
  return check(await sb.from("interest_rates").select("client_id, monthly_rate::text, annual_rate::text, effective_from"));
}

/** Rate in force on a date (latest effective_from on or before it), or null. */
export function rateOn<R extends RateRow>(rates: R[], day: string): R | null {
  const r = rates.filter((x) => x.effective_from <= day).sort((a, b) => (a.effective_from < b.effective_from ? 1 : -1))[0];
  // Before the first rate's date, the first rate applies (as in interest.ts).
  return r ?? [...rates].sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1))[0] ?? null;
}

export type RequestKind = "deposit" | "withdrawal" | "interest_payout";
export type RequestStatus = "pending" | "approved" | "rejected" | "cancelled";
export type RequestRow = {
  id: string; client_id: string; kind: RequestKind; amount: string; currency: string; note: string | null;
  status: RequestStatus; created_at: string; decided_at: string | null; decision_note: string | null; ledger_entry_id: string | null;
};
const REQUEST_COLS = "id, client_id, kind, amount::text, currency, note, status, created_at, decided_at, decision_note, ledger_entry_id";

/** A client's requests, newest first (row-level security limits a client to their own). */
export async function getRequests(sb: SB, clientId: string): Promise<RequestRow[]> {
  const rows = check(await sb.from("requests").select(REQUEST_COLS).eq("client_id", clientId).order("created_at", { ascending: false })) as RequestRow[];
  return assertMoneyText(rows, ["amount"]);
}

/** Every open request, oldest first (staff). */
export async function listPendingRequests(sb: SB): Promise<RequestRow[]> {
  const rows = check(await sb.from("requests").select(REQUEST_COLS).eq("status", "pending").order("created_at", { ascending: true })) as RequestRow[];
  return assertMoneyText(rows, ["amount"]);
}
