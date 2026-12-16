import { Card, PageHeader, Shell, Stat, StatGrid } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import { requireClient } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger } from "@/lib/data";
import { monthlyReturns, returnToDate } from "@/lib/returns";
import { ReturnPanel, ReturnsTable } from "@/components/return-panel";
import { formatDate, todayIn } from "@/lib/dates";
import { formatAmount } from "@/lib/money";

// The client sees what was actually paid and the return it gives. No rate, "due" or "outstanding" (owner's decision).
export default async function AccountPage() {
  const viewer = await requireClient();
  const tz = await getTimezone();
  const sb = await createClient();
  const clientId = viewer.clientId!;
  const [client, balance, ledger] = await Promise.all([getClient(sb, clientId), getBalance(sb, clientId), getLedger(sb, clientId)]);
  const today = todayIn(tz);
  const months = monthlyReturns(ledger, today);
  const toDate = returnToDate(ledger, today);
  const cur = balance?.currency ?? "USD";

  return (
    <Shell nav={[{ href: "/account", label: "My account" }]} roleLabel="Client">
      <PageHeader eyebrow="Capital account" title={client?.display_name ?? "Your account"} asOf={formatDate(today)} />

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          emphasis
          className="sm:col-span-2 lg:col-span-1"
          label={`Your balance (${cur})`}
          value={formatAmount(balance?.balance)}
          sub={balance?.last_entry_date ? `Last updated ${formatDate(balance.last_entry_date)}` : "Nothing yet"}
        />
        <Stat label={`Total invested (${cur})`} value={formatAmount(balance?.capital_in_total)} />
        <Stat label={`Total withdrawn (${cur})`} value={formatAmount(balance?.capital_out_total)} />
        <Stat label={`Interest received (${cur})`} value={formatAmount(balance?.interest_paid_total)} sub="Total so far" />
      </StatGrid>

      <ReturnPanel r={toDate} currency={cur} own />

      <Card title="Returns by month" className="mt-8">
        <ReturnsTable months={months} currency={cur} today={today} />
      </Card>

      <Card title="Transactions" className="mt-8">
        <p className="mb-3 text-xs text-slate-500">Your balance = money invested − withdrawals. Interest you receive is paid out to you and does not change it.</p>
        <LedgerTable rows={ledger} hideCorrections />
      </Card>
    </Shell>
  );
}
