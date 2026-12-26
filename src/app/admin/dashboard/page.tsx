import Link from "next/link";
import { Card, MoneyTh, PageHeader, Shell, Stat, StatGrid } from "@/components/ui";
import { MonthChart, type ChartMonth } from "@/components/month-chart";
import { requireAdmin } from "@/lib/viewer";
import { getDayCount, getRateBasis, getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { listAllLedger, listAllRates, listClients, listPendingRequests } from "@/lib/data";
import { REQUEST_LABEL } from "@/components/requests";
import { fundSummary } from "@/lib/portfolio";
import { formatDate, formatDateTime, formatMonth, todayIn } from "@/lib/dates";
import { D, RATE_SUFFIX, formatAmount, formatPercent, sharedCurrency, type Dec } from "@/lib/money";
import { roleLabel, staffNav } from "../nav";

// Navy and gold, stepped from the portal's colours so the pair is told apart by colour-blind readers too
// (checked with the dataviz palette validator: CVD ΔE 25, contrast ≥ 3:1 on white).
const SERIES_1 = "#2f5b9a";
const SERIES_2 = "#b8883a";

const MONTHS_SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const num = (d: Dec | null) => (d === null ? null : Number(d.toFixed(2))); // drawing only
const signed = (d: Dec) => (d.gt(0) ? `+${formatAmount(d)}` : d.lt(0) ? `−${formatAmount(d.abs())}` : formatAmount(d));

function daysBetween(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

export default async function Dashboard() {
  const viewer = await requireAdmin();
  const [tz, basis, dayCount] = await Promise.all([getTimezone(), getRateBasis(), getDayCount()]);
  const sb = await createClient();
  const [clients, ledger, rates, pending] = await Promise.all([listClients(sb), listAllLedger(sb), listAllRates(sb), listPendingRequests(sb)]);
  const clientName = new Map(clients.map((c) => [c.id, c.display_name]));
  const today = todayIn(tz);
  const currency = sharedCurrency(clients.map((c) => c.currency));

  const f = fundSummary(
    clients.map((c) => ({
      id: c.id, name: c.display_name, closed: !!c.closed_at,
      ledger: ledger.filter((e) => e.client_id === c.id),
      rates: rates.filter((r) => r.client_id === c.id),
    })),
    today, dayCount,
  );
  const cur = currency ?? "—";
  const months: ChartMonth[] = f.months.map((m) => {
    const mo = Number(m.month.slice(5, 7));
    return { short: MONTHS_SHORT[mo - 1], long: formatMonth(m.month), partial: m.partial };
  });
  const rate = f.weightedMonthlyRate ? (basis === "annual" ? f.weightedMonthlyRate.times(12) : f.weightedMonthlyRate) : null;
  const largest = f.holdings[0];
  const year = today.slice(0, 4);
  const thisMonth = formatMonth(today.slice(0, 7));
  const maxHolding = largest ? largest.balance : new D(0);

  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader eyebrow="Fund overview" title="Dashboard" asOf={`${formatDate(today)} · ${cur}`} />

      {!currency && clients.length > 0 && (
        <p className="mb-6 border border-red-700/30 bg-red-50 px-4 py-3 text-sm text-red-700">
          Clients hold different currencies. Fund totals are not added across currencies, so they show “—”.
        </p>
      )}

      {/* Requests from clients, waiting for the admin to approve or reject. */}
      {pending.length > 0 && (
        <section aria-label="Requests awaiting approval" className="mb-8 border border-indigo-700/40 bg-indigo-50/60">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-indigo-700/20 px-5 py-3">
            <h2 className="label text-indigo-900">Requests awaiting approval · {pending.length}</h2>
            <span className="text-xs text-indigo-900/80">Oldest first</span>
          </div>
          <ul className="divide-y divide-indigo-700/15">
            {pending.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-2.5 text-sm">
                <Link href={`/admin/clients/${r.client_id}#requests`} className="min-w-40 font-medium text-indigo-800 underline-offset-4 hover:underline">
                  {clientName.get(r.client_id) ?? "Client"}
                </Link>
                <span className="flex-1 text-slate-600">
                  {REQUEST_LABEL[r.kind]} · requested {formatDateTime(r.created_at, tz)}
                </span>
                <span className="num font-semibold text-indigo-900">{r.currency} {formatAmount(r.amount)}</span>
                <Link href={`/admin/clients/${r.client_id}#requests`} className="text-xs text-indigo-700 underline">Review</Link>
              </li>
            ))}
          </ul>
          <p className="px-5 pb-3 pt-1 text-xs text-indigo-900/70">
            Approve once the money has arrived or been sent: approving records the entry in the ledger. Rejecting asks for a reason the client sees.
          </p>
        </section>
      )}

      {/* Alerts: interest payable for finished months. */}
      {f.payables.length > 0 && (
        <section aria-label="Interest payable" className="mb-8 border border-amber-700/40 bg-amber-50">
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-amber-700/20 px-5 py-3">
            <h2 className="label text-amber-800">
              Interest payable · {f.payables.length} {f.payables.length === 1 ? "client" : "clients"}
            </h2>
            <span className="text-sm text-amber-800">
              Total <span className="num font-semibold">{currency ? `${cur} ${formatAmount(f.payable)}` : "—"}</span>
            </span>
          </div>
          <ul className="divide-y divide-amber-700/15">
            {f.payables.map((p) => {
              const waiting = daysBetween(p.payableSince, today) + 1;
              return (
                <li key={p.id} className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 px-5 py-2.5 text-sm">
                  <Link href={`/admin/clients/${p.id}`} className="min-w-40 font-medium text-indigo-800 underline-offset-4 hover:underline">{p.name}</Link>
                  <span className="flex-1 text-slate-600">
                    {p.amount === null
                      ? "Cannot be calculated: a month has no interest rate. Set the rate on the client's page."
                      : `For ${p.months.map((m) => formatMonth(m.month)).join(", ")} · payable since ${formatDate(p.payableSince)} (${waiting} ${waiting === 1 ? "day" : "days"})`}
                  </span>
                  <span className="num font-semibold text-amber-800">{formatAmount(p.amount)}</span>
                </li>
              );
            })}
          </ul>
          <p className="px-5 pb-3 pt-1 text-xs text-amber-800/80">
            Interest for a month becomes payable when the month ends. Record a payout on the client&apos;s page to clear it.
          </p>
        </section>
      )}

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <Stat emphasis label={`Assets under management (${cur})`} value={currency ? formatAmount(f.aum) : "—"}
          sub={`Capital owed to ${f.clientsWithCapital} ${f.clientsWithCapital === 1 ? "client" : "clients"}`} />
        <Stat label={`Net capital flow, ${year} to date (${cur})`} value={currency ? signed(f.ytd.netFlow) : "—"}
          sub={`In ${formatAmount(f.ytd.capitalIn)} · Out ${formatAmount(f.ytd.capitalOut)}`} />
        <Stat label="Weighted average rate" value={formatPercent(rate, RATE_SUFFIX[basis])}
          sub={rate ? "Weighted by each client's capital, today" : f.clientsWithCapital ? "A client with capital has no rate" : "No capital yet"} />
        <Stat label={`Annual interest at current rates (${cur})`} value={currency ? formatAmount(f.annualInterestRunRate) : "—"}
          sub="Today's capital × each client's rate, for a year" />
      </StatGrid>
      <StatGrid className="mt-4 sm:grid-cols-2 lg:grid-cols-4">
        <Stat label={`Interest accrued, ${thisMonth} (${cur})`} value={currency ? formatAmount(f.accruedThisMonth) : "—"}
          sub={`To ${formatDate(today)}; payable after month end`} />
        <Stat label={`Interest payable now (${cur})`} value={currency ? formatAmount(f.payable) : "—"}
          sub="Finished months, not yet paid" />
        <Stat label={`Interest paid, ${year} to date (${cur})`} value={currency ? formatAmount(f.ytd.interestPaid) : "—"}
          sub={`Due ${year} to date: ${formatAmount(f.ytd.interestDue)}`} />
        <Stat label="Clients with capital" value={String(f.clientsWithCapital)}
          sub={largest?.share ? `Largest holds ${formatPercent(largest.share)} of AUM` : "No capital yet"} />
      </StatGrid>

      {f.months.length === 0 ? (
        <p className="mt-8 text-sm text-slate-500">No ledger entries yet.</p>
      ) : (
        <>
          <div className="mt-8 grid gap-6 lg:grid-cols-2">
            <Card title="AUM, month end" fill>
              <MonthChart kind="line" label="Assets under management at each month end" months={months}
                series={[{ name: "AUM at month end", color: SERIES_1, values: f.months.map((m) => num(m.closing)), display: f.months.map((m) => formatAmount(m.closing)) }]} />
              <p className="mt-auto pt-3 text-xs text-slate-500">*Month to date: the current month shows today&apos;s figure.</p>
            </Card>
            <Card title="Capital flows by month" fill>
              <MonthChart kind="columns" label="Deposits and withdrawals each month" months={months}
                series={[
                  { name: "Capital in", color: SERIES_1, values: f.months.map((m) => num(m.capitalIn)), display: f.months.map((m) => formatAmount(m.capitalIn)) },
                  { name: "Withdrawals", color: SERIES_2, values: f.months.map((m) => num(m.capitalOut.negated())), display: f.months.map((m) => formatAmount(m.capitalOut)) },
                ]}
                extra={{ name: "Net", display: f.months.map((m) => signed(m.capitalIn.minus(m.capitalOut))) }} />
              <p className="mt-auto pt-3 text-xs text-slate-500">*Month to date. Money in above the line, withdrawals below.</p>
            </Card>
            <Card title="Interest due and paid, by month" fill>
              <MonthChart kind="columns" label="Interest due and interest paid for each month" months={months}
                series={[
                  { name: "Due", color: SERIES_1, values: f.months.map((m) => num(m.interestDue)), display: f.months.map((m) => formatAmount(m.interestDue)) },
                  { name: "Paid", color: SERIES_2, values: f.months.map((m) => num(m.interestPaid)), display: f.months.map((m) => formatAmount(m.interestPaid)) },
                ]}
                extra={{ name: "Outstanding", display: f.months.map((m) => (m.partial ? "Not due yet" : formatAmount(m.interestOutstanding))) }} />
              <p className="mt-auto pt-3 text-xs text-slate-500">
                *Month to date. Paid is counted against the month the interest is for. A due bar without a paid bar is interest still to pay.
              </p>
            </Card>
            <Card title="Capital by client" fill>
              {f.holdings.length === 0 ? (
                <p className="text-sm text-slate-500">No client has capital today.</p>
              ) : (
                <table className="w-full text-sm">
                  <thead>
                    <tr className="border-b border-slate-200 text-left label text-slate-500">
                      <th className="py-2 pr-2">Client</th>
                      <th className="hidden w-full px-2 py-2 sm:table-cell"><span className="sr-only">Share bar</span></th>
                      <MoneyTh currency={currency}>Capital</MoneyTh>
                      <th className="px-2 py-2 text-right">Share</th>
                    </tr>
                  </thead>
                  <tbody>
                    {f.holdings.map((h) => (
                      <tr key={h.id} className="border-b border-slate-100 last:border-0">
                        <td className="whitespace-nowrap py-2 pr-2">
                          <Link href={`/admin/clients/${h.id}`} className="text-indigo-800 underline-offset-4 hover:underline">{h.name}</Link>
                        </td>
                        <td className="hidden px-2 py-2 sm:table-cell" aria-hidden>
                          <div className="h-3 rounded-r-[4px]" style={{ background: SERIES_1, width: `${maxHolding.gt(0) ? Math.max(2, Number(h.balance.dividedBy(maxHolding).times(100).toFixed(1))) : 0}%` }} />
                        </td>
                        <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(h.balance)}</td>
                        <td className="num whitespace-nowrap px-2 py-2 text-right">{formatPercent(h.share)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              )}
              <p className="mt-auto pt-3 text-xs text-slate-500">Today&apos;s capital, largest first. Each client&apos;s rate is on the Clients page.</p>
            </Card>
          </div>

          <Card title="Fund statement by month" className="mt-8">
            <div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
              <table className="w-full min-w-[860px] text-sm">
                <thead>
                  <tr className="border-b border-slate-200 text-left label text-slate-500">
                    <th className="py-2 pr-2">Month</th>
                    <MoneyTh currency={currency}>Opening AUM</MoneyTh>
                    <MoneyTh currency={currency}>Capital in</MoneyTh>
                    <MoneyTh currency={currency}>Withdrawals</MoneyTh>
                    <MoneyTh currency={currency}>Closing AUM</MoneyTh>
                    <MoneyTh currency={currency}>Interest due</MoneyTh>
                    <MoneyTh currency={currency}>Interest paid</MoneyTh>
                    <MoneyTh currency={currency}>Outstanding</MoneyTh>
                  </tr>
                </thead>
                <tbody>
                  {[...f.months].reverse().map((m) => (
                    <tr key={m.month} className="border-b border-slate-100 last:border-0">
                      <td className="whitespace-nowrap py-2 pr-2">{formatMonth(m.month)}{m.partial ? " (to date)" : ""}</td>
                      <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.opening)}</td>
                      <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.capitalIn)}</td>
                      <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.capitalOut)}</td>
                      <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.closing)}</td>
                      <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.interestDue)}</td>
                      <td className="num whitespace-nowrap px-2 py-2 text-right">{formatAmount(m.interestPaid)}</td>
                      <td className={`num whitespace-nowrap px-2 py-2 text-right ${!m.partial && m.interestOutstanding?.gt(0) ? "font-medium text-amber-700" : ""}`}>
                        {m.partial ? <span className="text-slate-400">Not due yet</span> : formatAmount(m.interestOutstanding)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-xs text-slate-500">
              The same figures as the charts. AUM = capital paid in − withdrawals, all clients. Interest payouts are paid out,
              like a coupon, and do not change AUM. “—” means a figure cannot be calculated (for example, a month without a rate).
              Interest is counted {dayCount === "actual_365" ? "on actual days ÷ 365" : "as the monthly rate ÷ days in the month"} (Settings).
            </p>
          </Card>
        </>
      )}
    </Shell>
  );
}
