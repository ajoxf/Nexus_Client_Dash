import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge, Card, PageHeader, Shell, Stat, StatGrid, buttonCls, inputCls, labelCls, secondaryButtonCls } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { LedgerTable } from "@/components/ledger-table";
import { RateVisibilitySelect } from "@/components/rate-visibility";
import { InterestTable } from "@/components/interest-table";
import { DateInput } from "@/components/date-input";
import { LoginRow } from "@/components/login-panel";
import { ConfirmByName } from "@/components/confirm-by-name";
import { EntryFields } from "@/components/entry-fields";
import { ReturnPanel, ReturnsTable } from "@/components/return-panel";
import { requireStaff } from "@/lib/viewer";
import { getDayCount, getRateBasis, getShowRateToClients, getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger, getRates, getRequests, rateOn } from "@/lib/data";
import { PendingRequest, RequestList } from "@/components/requests";
import { getLogins } from "@/lib/logins";
import { annualRateOf, interestSchedule, monthlyRateOf } from "@/lib/interest";
import { monthlyReturns, returnToDate } from "@/lib/returns";
import { formatDate, todayIn } from "@/lib/dates";
import { D, RATE_SUFFIX, formatAmount, formatRate, type RateBasis } from "@/lib/money";
import {
  addEntry, closeClient, deleteClient, deleteRate, inviteClientLogin, renameClient, reverseEntry, setClientActive, setClientShowRate, setRate, updateRate,
} from "../../actions";
import { roleLabel, staffNav } from "../../nav";

/** "2026-12-26" -> "2026-11" (the month before). */
function lastMonthOf(day: string): string {
  const y = Number(day.slice(0, 4)), m = Number(day.slice(5, 7));
  return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, "0")}`;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** A stored rate as a percentage on the chosen basis, for pre-filling the edit form (e.g. "12"). */
function ratePercent(r: { monthly_rate: string | null; annual_rate?: string | null }, basis: RateBasis): string {
  const v = basis === "annual" ? annualRateOf(r) : monthlyRateOf(r);
  return v.times(100).toDecimalPlaces(4, D.ROUND_HALF_UP).toString();
}

export default async function ClientDetail({ params, searchParams }: {
  params: Promise<{ id: string }>; searchParams: Promise<{ edited?: string; request?: string }>;
}) {
  const viewer = await requireStaff();
  const [tz, basis, dayCount, showRateDefault] = await Promise.all([getTimezone(), getRateBasis(), getDayCount(), getShowRateToClients()]);
  const { id } = await params;
  const { edited, request } = await searchParams;
  if (!UUID.test(id)) notFound();
  const sb = await createClient();
  const client = await getClient(sb, id);
  if (!client) notFound();
  const [balance, ledger, rates, requests] = await Promise.all([getBalance(sb, id), getLedger(sb, id), getRates(sb, id), getRequests(sb, id)]);
  const pending = requests.filter((r) => r.status === "pending").reverse(); // oldest first
  const decided = requests.filter((r) => r.status !== "pending");
  const isAdmin = viewer.role === "admin";
  const closed = !!client.closed_at;
  const logins = isAdmin && !closed ? await getLogins({ clientId: id }) : [];
  const today = todayIn(tz);
  const schedule = interestSchedule(ledger, rates, today, dayCount);
  const months = monthlyReturns(ledger, today);
  const toDate = returnToDate(ledger, today);
  const cur = balance?.currency ?? "USD";
  const firstDate = ledger.map((r) => r.value_date).sort()[0] ?? today;
  const balanceZero = new D(balance?.balance ?? "0").isZero();

  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader
        eyebrow="Client account"
        title={client.display_name}
        badge={closed ? <Badge tone="muted">Closed</Badge> : !client.is_active ? <Badge tone="muted">Disabled</Badge> : undefined}
        asOf={formatDate(today)}
        actions={isAdmin && !closed && (
          <ActionForm action={setClientActive} confirmText={client.is_active ? "Disable this client? Their login will no longer see any data." : "Re-enable this client?"}>
            <input type="hidden" name="client_id" value={id} />
            <input type="hidden" name="active" value={client.is_active ? "false" : "true"} />
            <SubmitButton className={secondaryButtonCls}>{client.is_active ? "Disable client" : "Re-enable client"}</SubmitButton>
          </ActionForm>
        )}
      />

      {edited && <p role="status" className="mb-6 border-l-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
        Entry changed. The old entry was cancelled with a correction and the new one added; both show below.
      </p>}
      {request === "approved" && <p role="status" className="mb-6 border-l-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
        Request approved. The entry is recorded in Entries below, and the client sees it in their transactions.
      </p>}
      {request === "rejected" && <p role="status" className="mb-6 border-l-2 border-emerald-700 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
        Request rejected. The client sees it in their requests, with your reason.
      </p>}
      {closed && <p className="mb-6 border border-slate-300 bg-slate-50 px-4 py-3 text-sm text-slate-700">
        This account was closed on {formatDate(client.closed_at!.slice(0, 10))}. Its login was removed and its history is kept, read-only.
        It is left out of the client list and the fund totals.
      </p>}

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <Stat emphasis label={`Balance (${cur})`} value={formatAmount(balance?.balance)}
          sub={balance?.last_entry_date ? `Last updated ${formatDate(balance.last_entry_date)}` : "Nothing yet"} />
        <Stat label={`Total invested (${cur})`} value={formatAmount(balance?.capital_in_total)} />
        <Stat label={`Total withdrawn (${cur})`} value={formatAmount(balance?.capital_out_total)} />
        <Stat label={`Interest paid (${cur})`} value={formatAmount(balance?.interest_paid_total)} sub="Total to date" />
      </StatGrid>

      {pending.length > 0 && (
        <section id="requests" aria-label="Requests awaiting approval" className="mt-8 border border-amber-700/40 bg-white">
          <h2 className="label border-b border-amber-700/20 bg-amber-50 px-5 py-3 text-amber-800">
            Requests awaiting approval · {pending.length}
          </h2>
          <ul className="divide-y divide-slate-100 px-5 py-4">
            {pending.map((r) => (
              <PendingRequest key={r.id} r={r} tz={tz} today={today} lastMonth={lastMonthOf(today)} isAdmin={isAdmin} />
            ))}
          </ul>
        </section>
      )}

      {!closed && (
        <div className="mt-8 grid gap-6 lg:grid-cols-5">
          <Card title="Add an entry" className="lg:col-span-3">
            <ActionForm action={addEntry} resetOnSuccess className="grid gap-4 sm:grid-cols-2">
              <input type="hidden" name="client_id" value={id} />
              <EntryFields today={today} />
              <div className="sm:col-span-2">
                <SubmitButton>Save entry</SubmitButton>
                <p className="mt-2 text-xs text-slate-500">To change an entry later, use Edit next to it below: the old one is cancelled and the new one added.</p>
              </div>
            </ActionForm>
          </Card>

          <Card title="Interest rate (staff only)" className="lg:col-span-2">
            <p className="text-sm">
              Now: <span className="num text-2xl font-semibold text-indigo-950">{formatRate(rateOn(rates, today), basis)}</span>
            </p>
            <p className="mt-1 text-xs text-slate-500">
              {(client.show_rate ?? showRateDefault)
                ? "The client sees this rate on their page."
                : "The client does not see the rate; they see interest accrued, paid out and the return."}
            </p>
            <ul className="mt-3 divide-y divide-slate-100 text-sm text-slate-600">
              {rates.map((r) => (
                <li key={r.id} className="py-2">
                  <span className="num">{formatRate(r, basis)} from {formatDate(r.effective_from)}</span>
                  {isAdmin && (
                    <details>
                      <summary className="cursor-pointer text-xs text-indigo-700 underline">Change or remove</summary>
                      <div className="mt-2 space-y-2 border-l-2 border-slate-200 pl-3">
                        <ActionForm action={updateRate} className="grid grid-cols-2 gap-2">
                          <input type="hidden" name="rate_id" value={r.id} />
                          <input type="hidden" name="client_id" value={id} />
                          <div>
                            <label htmlFor={`rate-${r.id}`} className={labelCls}>Rate (% {RATE_SUFFIX[basis]})</label>
                            <input id={`rate-${r.id}`} name="rate" inputMode="decimal" defaultValue={ratePercent(r, basis)} required className={inputCls} />
                          </div>
                          <div>
                            <label htmlFor={`from-${r.id}`} className={labelCls}>From</label>
                            <DateInput id={`from-${r.id}`} name="effective_from" defaultValue={r.effective_from} required />
                          </div>
                          <div className="col-span-2"><SubmitButton className={secondaryButtonCls}>Save change</SubmitButton></div>
                        </ActionForm>
                        <ActionForm action={deleteRate} confirmText="Remove this rate? Interest due for its days will show as not calculated unless another rate covers them.">
                          <input type="hidden" name="rate_id" value={r.id} />
                          <input type="hidden" name="client_id" value={id} />
                          <SubmitButton className="text-xs text-slate-500 underline hover:text-red-700">Remove this rate</SubmitButton>
                        </ActionForm>
                      </div>
                    </details>
                  )}
                </li>
              ))}
              {rates.length === 0 && <li className="py-2">No rate set. Interest due cannot be calculated.</li>}
            </ul>
            {isAdmin && (
              <ActionForm action={setRate} resetOnSuccess className="mt-4 grid grid-cols-2 gap-3 border-t border-slate-100 pt-4">
                <input type="hidden" name="client_id" value={id} />
                <div>
                  <label htmlFor="rate" className={labelCls}>New rate (% {RATE_SUFFIX[basis]})</label>
                  <input id="rate" name="rate" inputMode="decimal" placeholder={basis === "annual" ? "12" : "1"} required className={inputCls} />
                </div>
                <div>
                  <label htmlFor="effective_from" className={labelCls}>From</label>
                  <DateInput id="effective_from" name="effective_from" required />
                </div>
                <div className="col-span-2"><SubmitButton>Add rate</SubmitButton></div>
              </ActionForm>
            )}
            {isAdmin && (
              <ActionForm action={setClientShowRate} className="mt-4 flex flex-col gap-3 border-t border-slate-100 pt-4">
                <input type="hidden" name="client_id" value={id} />
                <RateVisibilitySelect saved={client.show_rate === null ? "default" : client.show_rate ? "show" : "hide"} defaultShow={showRateDefault} />
                <div><SubmitButton className={secondaryButtonCls}>Save</SubmitButton></div>
              </ActionForm>
            )}
          </Card>
        </div>
      )}

      <ReturnPanel r={toDate} currency={cur} own={false} />

      <Card title="Returns by month (as the client sees them)" className="mt-8">
        <ReturnsTable months={months} accrued={schedule} currency={cur} today={today} own={false} rate={{ dayCount, basis }} />
      </Card>

      <Card title="Interest due at the rate (staff only)" className="mt-8">
        <InterestTable dayCount={dayCount} schedule={schedule} currency={cur} today={today} />
        <p className="mt-1 text-xs text-slate-500">A guide for staff: what the rate would give, against what was paid. The client does not see this table.</p>
      </Card>

      <Card title="Entries" className="mt-8">
        <LedgerTable
          rows={ledger}
          accrued={schedule}
          action={closed ? undefined : (r) =>
            r.entry_type !== "reversal" && !r.reversed_by_id ? (
              <span className="flex justify-end gap-3 whitespace-nowrap">
                <Link href={`/admin/clients/${id}/entries/${r.id}`} className="text-xs text-indigo-700 underline">Edit</Link>
                <ActionForm action={reverseEntry} confirmText="Cancel this entry with a correction? This cannot be undone.">
                  <input type="hidden" name="entry_id" value={r.id} />
                  <SubmitButton className="text-xs text-slate-500 underline hover:text-red-700">Cancel</SubmitButton>
                </ActionForm>
              </span>
            ) : null
          }
        />
      </Card>

      {decided.length > 0 && (
        <Card title="Past requests" className="mt-8">
          <RequestList requests={decided} tz={tz} />
        </Card>
      )}

      <Card title="Statement" className="mt-8">
        <form method="get" action="/statement/pdf" className="grid gap-4 sm:grid-cols-[1fr_1fr_auto_auto] sm:items-start">
          <input type="hidden" name="client" value={id} />
          <div>
            <label htmlFor="st_from" className={labelCls}>From</label>
            <DateInput id="st_from" name="from" defaultValue={firstDate} max={today} required />
          </div>
          <div>
            <label htmlFor="st_to" className={labelCls}>To</label>
            <DateInput id="st_to" name="to" defaultValue={today} max={today} required />
          </div>
          <button type="submit" className={`${buttonCls} sm:mt-6`}>Download PDF</button>
          <button type="submit" formAction="/statement" className={`${secondaryButtonCls} sm:mt-6 sm:py-2.5`}>Download CSV</button>
        </form>
        <p className="mt-2 text-xs text-slate-500">For staff only; clients cannot download statements. Shows opening and closing balance, every entry, interest paid and the return for the period.</p>
      </Card>

      {isAdmin && !closed && (
        <Card title="Client details" className="mt-8">
          <ActionForm action={renameClient} className="flex flex-col gap-3 sm:max-w-md">
            <input type="hidden" name="client_id" value={id} />
            <div>
              <label htmlFor="display_name" className={labelCls}>Client name</label>
              <input id="display_name" name="display_name" defaultValue={client.display_name} maxLength={200} required className={inputCls} />
            </div>
            <div><SubmitButton className={secondaryButtonCls}>Save name</SubmitButton></div>
          </ActionForm>
        </Card>
      )}

      {isAdmin && !closed && (
        <Card title="Client login" className="mt-8">
          {logins.map((l) => <LoginRow key={l.userId} l={l} selfId={viewer.userId} tz={tz} />)}
          {logins.length === 0 && (
            <ActionForm action={inviteClientLogin} className="flex flex-col gap-3 sm:max-w-md">
              <input type="hidden" name="client_id" value={id} />
              <p className="text-sm text-slate-600">No login yet. Send an invitation: they choose a password, then set up an authenticator app.</p>
              <div>
                <label htmlFor="email" className={labelCls}>Client&apos;s email</label>
                <input id="email" name="email" type="email" required className={inputCls} />
              </div>
              <div><SubmitButton>Send invitation</SubmitButton></div>
            </ActionForm>
          )}
        </Card>
      )}

      {isAdmin && !closed && (
        <Card title={(balance?.entry_count ?? 0) === 0 ? "Delete client" : "Close account"} className="mt-8 border-red-700/30">
          {(balance?.entry_count ?? 0) === 0 ? (
            <ConfirmByName action={deleteClient} clientId={id} name={client.display_name} button="Delete client permanently"
              explain={<>This client has no entries, so it can be deleted for good, with its rates and login. This cannot be undone.</>} />
          ) : !balanceZero ? (
            <p className="text-sm text-slate-600">
              To close this account, first record the final withdrawal so the balance is zero
              (now {cur} {formatAmount(balance?.balance)}). Download the final statement above before closing.
            </p>
          ) : (
            <ConfirmByName action={closeClient} clientId={id} name={client.display_name} button="Close account"
              explain={<>
                Closing removes the client&apos;s login and takes the account off the client list and the fund totals.
                The history is kept, read-only, and statements can still be downloaded. Entries are never deleted.
                Download the final statement above first. This cannot be undone.
              </>} />
          )}
        </Card>
      )}
    </Shell>
  );
}
