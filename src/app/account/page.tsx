import { Card, PageHeader, Shell, Stat, StatGrid } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import { requireClient } from "@/lib/viewer";
import { getDayCount, getRateBasis, getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger, getRates, rateOn } from "@/lib/data";
import { interestSchedule, returnToDate } from "@/lib/interest";
import { ReturnPanel } from "@/components/return-panel";
import { InterestTable } from "@/components/interest-table";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { formatAmount, formatRate } from "@/lib/money";

export default async function AccountPage() {
  const viewer = await requireClient();
  const [tz, basis, dayCount] = await Promise.all([getTimezone(), getRateBasis(), getDayCount()]);
  const sb = await createClient();
  const clientId = viewer.clientId!;
  const [client, balance, ledger, rates] = await Promise.all([
    getClient(sb, clientId), getBalance(sb, clientId), getLedger(sb, clientId), getRates(sb, clientId),
  ]);
  const today = todayIn(tz);
  const currentRate = rateOn(rates, today);
  const schedule = interestSchedule(ledger, rates, today, dayCount);
  const earned = returnToDate(ledger, rates, today, dayCount);
  const thisMonth = schedule.find((m) => m.partial);
  const asOf = formatDateTime(new Date(), tz);
  const cur = balance?.currency ?? null;

  return (
    <Shell nav={[{ href: "/account", label: "My account" }]} roleLabel="Client">
      <PageHeader eyebrow="Capital account" title={client?.display_name ?? "Your account"} asOf={asOf} />

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          emphasis
          className="sm:col-span-2 lg:col-span-1"
          label={`Capital balance (${cur ?? "USD"})`}
          value={formatAmount(balance?.balance)}
          sub={balance?.last_entry_date ? `Latest movement ${formatDate(balance.last_entry_date)}` : "No movements yet"}
        />
        <Stat label={`Total paid in (${cur ?? "USD"})`} value={formatAmount(balance?.capital_in_total)} />
        <Stat label={`Total withdrawn (${cur ?? "USD"})`} value={formatAmount(balance?.capital_out_total)} />
        <Stat label={`Interest paid to you (${cur ?? "USD"})`} value={formatAmount(balance?.interest_paid_total)} sub="Total to date" />
      </StatGrid>

      <StatGrid className="mt-4 sm:grid-cols-2">
        <Stat label="Your interest rate" value={formatRate(currentRate, basis)}
          sub={currentRate ? `Since ${formatDate(currentRate.effective_from)}` : undefined} />
        <Stat label={`Interest built up this month (${cur ?? "USD"})`} value={formatAmount(thisMonth?.due ?? null)}
          sub={thisMonth ? `To ${formatDate(today)}; paid after the month ends` : undefined} />
      </StatGrid>

      <ReturnPanel r={earned} currency={cur ?? "USD"} today={today} dayCount={dayCount} own />

      <Card title="Interest by month" className="mt-8">
        <InterestTable dayCount={dayCount} schedule={schedule} currency={cur ?? "USD"} today={today} />
      </Card>

      <Card title="Transactions" className="mt-8">
        <p className="mb-3 text-xs text-slate-500">Capital balance = capital paid in − withdrawals. Interest payouts do not change it.</p>
        <LedgerTable rows={ledger} />
      </Card>
    </Shell>
  );
}
