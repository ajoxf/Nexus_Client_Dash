import "server-only";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger, getRates } from "@/lib/data";
import { getDayCount } from "@/lib/settings";
import { interestSchedule } from "@/lib/interest";
import { buildStatement } from "@/lib/statement";

/** Everything both statement files need, read with the caller's own session (row-level security applies). */
export async function loadStatement(clientId: string, fromParam: string | null, to: string, today: string) {
  const sb = await createClient();
  const [client, balance, ledger, rates, dayCount] = await Promise.all([
    getClient(sb, clientId), getBalance(sb, clientId), getLedger(sb, clientId), getRates(sb, clientId), getDayCount(),
  ]);
  if (!client || !balance) return null;
  const from = fromParam ?? ledger.map((r) => r.value_date).sort()[0] ?? today;
  // Interest worked out to the period's end, the same calculation as the Transactions table on the pages.
  const accrued = interestSchedule(ledger, rates, to, dayCount);
  const st = buildStatement([...ledger].reverse(), from, to, accrued);
  return { client, balance, ledger, from, st };
}
