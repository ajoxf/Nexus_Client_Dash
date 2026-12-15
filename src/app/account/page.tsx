import { Card, Shell, Stat, secondaryButtonCls } from "@/components/ui";
import { LedgerTable } from "@/components/ledger-table";
import { requireClient } from "@/lib/viewer";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger } from "@/lib/data";
import { formatDate, formatDateTime } from "@/lib/dates";
import { formatMoney } from "@/lib/money";

export default async function AccountPage() {
  const viewer = await requireClient();
  const sb = await createClient();
  const clientId = viewer.clientId!;
  const [client, balance, ledger] = await Promise.all([getClient(sb, clientId), getBalance(sb, clientId), getLedger(sb, clientId)]);
  const asOf = formatDateTime(new Date());
  const cur = balance?.currency ?? null;

  return (
    <Shell nav={[{ href: "/account", label: "My account" }]} roleLabel="Client">
      <div className="mb-6">
        <h1 className="text-xl font-semibold">{client?.display_name ?? "Your account"}</h1>
        <p className="text-sm text-slate-500">As of {asOf}</p>
      </div>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div className="sm:col-span-2 lg:col-span-1">
          <Stat
            emphasis
            label="Capital balance"
            value={formatMoney(balance?.balance, cur)}
            sub={balance?.last_entry_date ? `Latest movement ${formatDate(balance.last_entry_date)}` : "No movements yet"}
          />
        </div>
        <Stat label="Total paid in" value={formatMoney(balance?.capital_in_total, cur)} />
        <Stat label="Total withdrawn" value={formatMoney(balance?.capital_out_total, cur)} />
        <Stat label="Interest paid to you" value={formatMoney(balance?.interest_paid_total, cur)} sub="Total to date" />
      </div>

      <Card title="Transactions" className="mt-6">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-slate-500">Capital balance = capital paid in − withdrawals. Interest payouts do not change it.</p>
          <a href="/statement" className={secondaryButtonCls}>Download statement (CSV)</a>
        </div>
        <LedgerTable rows={ledger} />
      </Card>
    </Shell>
  );
}
