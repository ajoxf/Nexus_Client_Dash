import Link from "next/link";
import { Card, PageHeader, Shell, Stat, StatGrid, buttonCls } from "@/components/ui";
import { requireStaff } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { listAllLedger, listAllRates, listBalances, listClients, rateOn } from "@/lib/data";
import { interestSchedule } from "@/lib/interest";
import { formatDate, formatDateTime, formatMonth, todayIn } from "@/lib/dates";
import { D, formatMoney, formatRate } from "@/lib/money";
import { roleLabel, staffNav } from "./nav";

export default async function AdminHome() {
  const viewer = await requireStaff();
  const tz = await getTimezone();
  const sb = await createClient();
  const [clients, balances, ledger, rates] = await Promise.all([listClients(sb), listBalances(sb), listAllLedger(sb), listAllRates(sb)]);
  const today = todayIn(tz);
  const lastMonth = (() => {
    const [y, m] = today.split("-").map(Number);
    return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
  })();

  const rows = clients.map((c) => {
    const b = balances.find((x) => x.client_id === c.id);
    const cl = ledger.filter((e) => e.client_id === c.id);
    const cr = rates.filter((r) => r.client_id === c.id);
    const sched = interestSchedule(cl, cr, today);
    return { c, b, rate: rateOn(cr, today), last: sched.find((s) => s.month === lastMonth), current: sched.find((s) => s.month === today.slice(0, 7)) };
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
        asOf={formatDateTime(new Date(), tz)}
        actions={viewer.role === "admin" ? <Link href="/admin/new" className={buttonCls}>Add client</Link> : undefined}
      />

      <StatGrid className="mb-8 sm:grid-cols-3">
        <Stat emphasis label="Total capital (active)" value={formatMoney(totalBalance, "USD")} />
        <Stat label="Active clients" value={String(active.length)} />
        <Stat
          label={`Interest outstanding, ${formatMonth(lastMonth)}`}
          value={outstandingKnown ? formatMoney(totalOutstanding, "USD") : "—"}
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
                <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                  <th className="px-4 py-2 font-medium sm:pl-0">Client</th>
                  <th className="px-2 py-2 text-right font-medium">Capital balance</th>
                  <th className="px-2 py-2 text-right font-medium">Rate / month</th>
                  <th className="px-2 py-2 text-right font-medium">Due {formatMonth(lastMonth)}</th>
                  <th className="px-2 py-2 text-right font-medium">Paid</th>
                  <th className="px-2 py-2 text-right font-medium">Outstanding</th>
                  <th className="px-2 py-2 text-right font-medium">Accrued this month</th>
                  <th className="px-2 py-2 font-medium">Latest movement</th>
                </tr>
              </thead>
              <tbody>
                {rows.map(({ c, b, rate, last, current }) => (
                  <tr key={c.id} className={`border-b border-slate-100 last:border-0 hover:bg-slate-50 ${c.is_active ? "" : "text-slate-400"}`}>
                    <td className="px-4 py-2 sm:pl-0">
                      <Link href={`/admin/clients/${c.id}`} className="font-medium text-indigo-800 underline-offset-4 hover:underline">{c.display_name}</Link>
                      {!c.is_active && <span className="ml-2 border border-slate-300 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider">Disabled</span>}
                    </td>
                    <td className={`num whitespace-nowrap px-2 py-2 text-right ${b && b.balance.startsWith("-") ? "text-red-700" : ""}`}>{formatMoney(b?.balance, b?.currency)}</td>
                    <td className="num whitespace-nowrap px-2 py-2 text-right">{formatRate(rate)}</td>
                    <td className="num whitespace-nowrap px-2 py-2 text-right">{last ? formatMoney(last.due, "USD") : "—"}</td>
                    <td className="num whitespace-nowrap px-2 py-2 text-right">{last ? formatMoney(last.paid, "USD") : "—"}</td>
                    <td className={`num whitespace-nowrap px-2 py-2 text-right ${last?.outstanding && last.outstanding.gt(0) ? "font-medium text-amber-700" : ""}`}>
                      {last ? formatMoney(last.outstanding, "USD") : "—"}
                    </td>
                    <td className="num whitespace-nowrap px-2 py-2 text-right">{current ? formatMoney(current.due, "USD") : "—"}</td>
                    <td className="whitespace-nowrap px-2 py-2">{formatDate(b?.last_entry_date)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <p className="mt-3 text-xs text-slate-500">
          Interest due is calculated on the daily capital balance at the client&apos;s monthly rate. Clients see their own figures.
          “—” means it cannot be calculated (for example, no rate set for days with a balance).
        </p>
      </Card>
    </Shell>
  );
}
