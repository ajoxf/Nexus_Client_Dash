import Link from "next/link";
import { Card, MoneyTh, PageHeader, Shell, Stat, StatGrid, buttonCls } from "@/components/ui";
import { requireStaff } from "@/lib/viewer";
import { getDayCount, getRateBasis, getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { listAllLedger, listAllRates, listBalances, listClients, listPendingRequests, rateOn } from "@/lib/data";
import { interestSchedule } from "@/lib/interest";
import { formatDate, formatMonth, todayIn } from "@/lib/dates";
import { D, formatAmount, formatRate } from "@/lib/money";
import { roleLabel, staffNav } from "./nav";

export default async function AdminHome() {
  const viewer = await requireStaff();
  const [tz, basis, dayCount] = await Promise.all([getTimezone(), getRateBasis(), getDayCount()]);
  const sb = await createClient();
  const [clients, balances, ledger, rates, pending] = await Promise.all([
    listClients(sb), listBalances(sb), listAllLedger(sb), listAllRates(sb), listPendingRequests(sb),
  ]);
  const pendingClients = [...new Set(pending.map((r) => r.client_id))];
  const today = todayIn(tz);
  const thisMonth = today.slice(0, 7);
  const lastMonth = (() => {
    const [y, m] = today.split("-").map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  })();

  // Closed accounts are left out of the list and the totals; they are listed separately at the bottom.
  const closedClients = clients.filter((c) => c.closed_at);
  const rows = clients.filter((c) => !c.closed_at).map((c) => {
    const b = balances.find((x) => x.client_id === c.id);
    const cl = ledger.filter((e) => e.client_id === c.id);
    const cr = rates.filter((r) => r.client_id === c.id);
    const sched = interestSchedule(cl, cr, today, dayCount);
    // Same rule as the dashboard alerts: net unpaid interest for finished months above zero, or unknown.
    const done = sched.filter((s) => !s.partial);
    const unpaid = done.some((s) => s.outstanding === null) || done.reduce((a, s) => a.plus(s.outstanding ?? 0), new D(0)).gt(0);
    return { c, b, unpaid, rate: rateOn(cr, today), last: sched.find((s) => s.month === lastMonth), current: sched.find((s) => s.month === today.slice(0, 7)) };
  });
  const active = rows.filter((r) => r.c.is_active);
  const totalBalance = active.reduce((a, r) => a.plus(r.b?.balance ?? 0), new D(0));
  const lastDue = active.map((r) => r.last?.outstanding);
  const outstandingKnown = lastDue.every((x) => x !== null);
  const totalOutstanding = lastDue.reduce<InstanceType<typeof D>>((a, x) => a.plus(x ?? 0), new D(0));

  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader
        eyebrow="Overview"
        title="Clients"
        asOf={formatDate(todayIn(tz))}
        actions={viewer.role === "admin" ? <Link href="/admin/new" className={buttonCls}>Add client</Link> : undefined}
      />

      {pending.length > 0 && (
        <p className="mb-4 flex flex-wrap items-center justify-between gap-2 border border-indigo-700/40 bg-indigo-50/60 px-4 py-3 text-sm text-indigo-900">
          <span>
            {pending.length} {pending.length === 1 ? "request" : "requests"} from {pendingClients.length} {pendingClients.length === 1 ? "client" : "clients"} awaiting
            {viewer.role === "admin" ? " your approval." : " the admin's approval."}
          </span>
          <Link href={viewer.role === "admin" ? "/admin/dashboard" : `/admin/clients/${pendingClients[0]}#requests`} className="font-medium underline underline-offset-4">
            {viewer.role === "admin" ? "See the dashboard" : "See the first one"}
          </Link>
        </p>
      )}

      {viewer.role === "admin" && rows.some((r) => r.unpaid) && (
        <p className="mb-6 flex flex-wrap items-center justify-between gap-2 border border-amber-700/40 bg-amber-50 px-4 py-3 text-sm text-amber-800">
          <span>
            Interest is payable to {rows.filter((r) => r.unpaid).length} {rows.filter((r) => r.unpaid).length === 1 ? "client" : "clients"} for finished months.
          </span>
          <Link href="/admin/dashboard" className="font-medium underline underline-offset-4">See the dashboard</Link>
        </p>
      )}

      <StatGrid className="mb-8 sm:grid-cols-3">
        <Stat emphasis label="Total capital, active (USD)" value={formatAmount(totalBalance)} />
        <Stat label="Active clients" value={String(active.length)} />
        <Stat
          label={`Interest outstanding, ${formatMonth(lastMonth)} (USD)`}
          value={outstandingKnown ? formatAmount(totalOutstanding) : "—"}
          sub={outstandingKnown ? "Due minus paid, all active clients" : "Some clients have no rate set for that month"}
        />
      </StatGrid>

      <Card title="Client accounts">
        {rows.length === 0 ? (
          <p className="text-sm text-slate-500">No clients yet.</p>
        ) : (
          <div className="-mx-4 overflow-x-auto sm:mx-0">
            <table className="w-full min-w-[760px] text-sm">
              <thead>
                {/* Group headings say which month the interest columns are for. */}
                <tr className="label text-slate-500">
                  <th colSpan={3} />
                  <th colSpan={3} className="px-2 pt-2">
                    <span className="block border-b border-slate-200 pb-1.5 text-center">Interest for {formatMonth(lastMonth)}</span>
                  </th>
                  <th className="px-2 pt-2">
                    <span className="block border-b border-slate-200 pb-1.5 text-right">{formatMonth(thisMonth)}, to date</span>
                  </th>
                  <th />
                </tr>
                <tr className="border-b border-slate-200 text-left align-top label text-slate-500">
                  <th className="px-4 py-2 sm:pl-0">Client</th>
                  <MoneyTh currency="USD">Balance</MoneyTh>
                  <th className="px-2 py-2 text-right">Rate</th>
                  <MoneyTh currency="USD">Due</MoneyTh>
                  <MoneyTh currency="USD">Paid</MoneyTh>
                  <MoneyTh currency="USD">Outstanding</MoneyTh>
                  <MoneyTh currency="USD">Accrued</MoneyTh>
                  <th className="px-2 py-2 text-right">Last entry</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ c, b, rate, last, current }) => (
                  <tr key={c.id} className={`border-b border-slate-100 last:border-0 hover:bg-slate-50 ${c.is_active ? "" : "text-slate-400"}`}>
                    <td className="whitespace-nowrap px-4 py-2 sm:pl-0">
                      <Link href={`/admin/clients/${c.id}`} className="font-medium text-indigo-800 underline-offset-4 hover:underline">{c.display_name}</Link>
                      {!c.is_active && <span className="ml-2 border border-slate-300 px-1.5 py-0.5 label">Disabled</span>}
                    </td>
                    <td className={`num whitespace-nowrap px-2 py-2 text-right ${b && b.balance.startsWith("-") ? "text-red-700" : ""}`}>{formatAmount(b?.balance)}</td>
                    <td className="num whitespace-nowrap px-2 py-2 text-right">{formatRate(rate, basis)}</td>
                    {last ? (
                      <>
                        <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(last.due)}</td>
                        <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(last.paid)}</td>
                        <td className={`num whitespace-nowrap px-2 py-2 text-right ${last.outstanding && last.outstanding.gt(0) ? "font-medium text-amber-700" : ""}`}>
                          {formatAmount(last.outstanding)}
                        </td>
                      </>
                    ) : (
                      // Not an unmeasured figure: the client simply had no money invested that month.
                      <td colSpan={3} className="whitespace-nowrap px-2 py-2 text-center text-slate-400">No balance in {formatMonth(lastMonth)}</td>
                    )}
                    <td className="num whitespace-nowrap px-2 py-2 text-right">{current ? formatAmount(current.due) : <span className="font-sans text-slate-400">No balance</span>}</td>
                    <td className="whitespace-nowrap px-2 py-2 text-right">
                      {b?.last_entry_date ? formatDate(b.last_entry_date) : <span className="text-slate-400">No entries</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Interest is worked out on each day&apos;s capital balance at the client&apos;s rate. Due, Paid and Outstanding are for{" "}
          {formatMonth(lastMonth)}, the last finished month; Accrued is {formatMonth(thisMonth)} up to today. “—” means it cannot
          be calculated (for example, no rate set for days with a balance).
        </p>
      </Card>

      {closedClients.length > 0 && (
        <details className="mt-8 border border-slate-200 bg-white px-4 py-3 sm:px-6">
          <summary className="cursor-pointer label text-slate-700">Closed accounts ({closedClients.length})</summary>
          <ul className="mt-3 divide-y divide-slate-100 text-sm">
            {closedClients.map((c) => (
              <li key={c.id} className="flex justify-between gap-3 py-2">
                <Link href={`/admin/clients/${c.id}`} className="text-indigo-800 underline-offset-4 hover:underline">{c.display_name}</Link>
                <span className="text-slate-500">Closed {formatDate(c.closed_at!.slice(0, 10))}</span>
              </li>
            ))}
          </ul>
        </details>
      )}
    </Shell>
  );
}
