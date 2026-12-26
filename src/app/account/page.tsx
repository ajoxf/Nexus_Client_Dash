import { Card, PageHeader, Shell, Stat, StatGrid } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import { requireClient } from "@/lib/viewer";
import { getDayCount, getRateBasis, getShowRateToClients, getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger, getRates, getRequests, rateOn } from "@/lib/data";
import { NewRequestForm, RequestList } from "@/components/requests";
import { interestSchedule } from "@/lib/interest";
import { D, formatRate } from "@/lib/money";
import { monthlyReturns, returnToDate } from "@/lib/returns";
import { ReturnPanel, ReturnsTable } from "@/components/return-panel";
import { formatDate, todayIn } from "@/lib/dates";
import { formatAmount } from "@/lib/money";

// The client sees interest accrued (earned day by day at their own rate), what was actually paid, and the return the
// payouts give (owner's decision, 16 Dec 2026). No "outstanding" figure.
export default async function AccountPage() {
  const viewer = await requireClient();
  const [tz, dayCount, showRateDefault, basis] = await Promise.all([getTimezone(), getDayCount(), getShowRateToClients(), getRateBasis()]);
  const sb = await createClient();
  const clientId = viewer.clientId!;
  const [client, balance, ledger, rates, requests] = await Promise.all([
    getClient(sb, clientId), getBalance(sb, clientId), getLedger(sb, clientId), getRates(sb, clientId), getRequests(sb, clientId),
  ]);
  const today = todayIn(tz);
  // The admin's choice for this client; if none, the default in Settings.
  const showRate = client?.show_rate ?? showRateDefault;
  const months = monthlyReturns(ledger, today);
  const toDate = returnToDate(ledger, today);
  const accrued = interestSchedule(ledger, rates, today, dayCount);
  // Total accrued to date; "—" if any month cannot be worked out (no rate for some days), never a partial sum.
  const accruedTotal = accrued.every((a) => a.due) ? accrued.reduce((t, a) => t.plus(a.due!), new D(0)) : null;
  const interestBalance = accruedTotal && balance ? accruedTotal.minus(balance.interest_paid_total) : null;
  // Interest is added to the balance at the end of each month (owner's decision, 16 Dec 2026), as in Transactions:
  // Account balance = capital + interest of finished months − interest paid out. The month in progress is not in it.
  const finished = accrued.filter((a) => !a.partial);
  const credited = finished.every((a) => a.due) ? finished.reduce((t, a) => t.plus(a.due!), new D(0)) : null;
  const accountBalance = credited && balance ? new D(balance.balance).plus(credited).minus(balance.interest_paid_total) : null;
  const cur = balance?.currency ?? "USD";

  return (
    <Shell nav={[{ href: "/account", label: "My account" }]} roleLabel="Client">
      <PageHeader eyebrow="Capital account" title={client?.display_name ?? "Your account"} asOf={formatDate(today)} />

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <Stat
          emphasis
          label={`Account balance (${cur})`}
          value={formatAmount(accountBalance)}
          sub="Capital + interest added at month ends, not yet paid out"
        />
        <Stat
          label={`Capital balance (${cur})`}
          value={formatAmount(balance?.balance)}
          sub={balance?.last_entry_date ? `Last updated ${formatDate(balance.last_entry_date)}` : "Nothing yet"}
        />
        <Stat label={`Total invested (${cur})`} value={formatAmount(balance?.capital_in_total)} />
        <Stat label={`Total withdrawn (${cur})`} value={formatAmount(balance?.capital_out_total)} />
      </StatGrid>
      <StatGrid className={`mt-4 ${showRate ? "sm:grid-cols-2 lg:grid-cols-4" : "sm:grid-cols-3"}`}>
        {showRate && <Stat label="Your interest rate" value={formatRate(rateOn(rates, today), basis)} sub={`As of ${formatDate(today)}`} />}
        <Stat label={`Interest accrued (${cur})`} value={formatAmount(accruedTotal)} sub={`Earned to ${formatDate(today)}, updated daily`} />
        <Stat label={`Interest paid out (${cur})`} value={formatAmount(balance?.interest_paid_total)} sub="Total so far" />
        <Stat label={`Interest balance (${cur})`} value={formatAmount(interestBalance)} sub="Accrued − paid out" />
      </StatGrid>

      <ReturnPanel r={toDate} currency={cur} own />

      <div id="requests">
        <Card title="Make a request" className="mt-8">
          <NewRequestForm currency={cur} />
        </Card>
        {requests.length > 0 && (
          <Card title="Your requests" className="mt-8">
            <RequestList requests={requests} tz={tz} clientView />
          </Card>
        )}
      </div>

      <Card title="Returns by month" className="mt-8">
        <ReturnsTable months={months} accrued={accrued} currency={cur} today={today} rate={showRate ? { dayCount, basis } : undefined} />
      </Card>

      <Card title="Transactions" className="mt-8">
        <p className="mb-3 text-xs text-slate-500">Like a bank statement: Balance = money invested − withdrawals + interest accrued − interest paid out. Interest is added at the end of each month.</p>
        <LedgerTable rows={ledger} accrued={accrued} clientView />
      </Card>
    </Shell>
  );
}
