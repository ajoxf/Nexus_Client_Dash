import { notFound } from "next/navigation";
import { Badge, Card, PageHeader, Shell, Stat, StatGrid, inputCls, labelCls, secondaryButtonCls } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { LedgerTable } from "@/components/ledger-table";
import { InterestTable } from "@/components/interest-table";
import { DateInput } from "@/components/date-input";
import { LoginRow } from "@/components/login-panel";
import { requireStaff } from "@/lib/viewer";
import { getDayCount, getRateBasis, getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getBalance, getClient, getLedger, getRates, rateOn } from "@/lib/data";
import { getLogins } from "@/lib/logins";
import { interestSchedule, returnToDate } from "@/lib/interest";
import { ReturnPanel } from "@/components/return-panel";
import { formatDate, formatDateTime, todayIn } from "@/lib/dates";
import { RATE_SUFFIX, formatAmount, formatRate } from "@/lib/money";
import { addEntry, inviteClientLogin, reverseEntry, setClientActive, setRate } from "../../actions";
import { roleLabel, staffNav } from "../../nav";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function ClientDetail({ params }: { params: Promise<{ id: string }> }) {
  const viewer = await requireStaff();
  const [tz, basis, dayCount] = await Promise.all([getTimezone(), getRateBasis(), getDayCount()]);
  const { id } = await params;
  if (!UUID.test(id)) notFound();
  const sb = await createClient();
  const client = await getClient(sb, id);
  if (!client) notFound();
  const [balance, ledger, rates] = await Promise.all([getBalance(sb, id), getLedger(sb, id), getRates(sb, id)]);
  const isAdmin = viewer.role === "admin";
  const logins = isAdmin ? await getLogins({ clientId: id }) : [];
  const today = todayIn(tz);
  const schedule = interestSchedule(ledger, rates, today, dayCount);
  const earned = returnToDate(ledger, rates, today, dayCount);
  const cur = balance?.currency ?? "USD";

  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader
        eyebrow="Client account"
        title={client.display_name}
        badge={!client.is_active ? <Badge tone="muted">Disabled</Badge> : undefined}
        asOf={formatDateTime(new Date(), tz)}
        actions={<>
          <a href={`/statement?client=${id}`} className={secondaryButtonCls}>Download statement (CSV)</a>
          {isAdmin && (
            <ActionForm action={setClientActive} confirmText={client.is_active ? "Disable this client? Their login will no longer see any data." : "Re-enable this client?"}>
              <input type="hidden" name="client_id" value={id} />
              <input type="hidden" name="active" value={client.is_active ? "false" : "true"} />
              <SubmitButton className={secondaryButtonCls}>{client.is_active ? "Disable client" : "Re-enable client"}</SubmitButton>
            </ActionForm>
          )}
        </>}
      />

      <StatGrid className="sm:grid-cols-2 lg:grid-cols-4">
        <Stat emphasis label={`Capital balance (${cur ?? "USD"})`} value={formatAmount(balance?.balance)}
          sub={balance?.last_entry_date ? `Latest movement ${formatDate(balance.last_entry_date)}` : "No movements yet"} />
        <Stat label={`Total paid in (${cur ?? "USD"})`} value={formatAmount(balance?.capital_in_total)} />
        <Stat label={`Total withdrawn (${cur ?? "USD"})`} value={formatAmount(balance?.capital_out_total)} />
        <Stat label={`Interest paid (${cur ?? "USD"})`} value={formatAmount(balance?.interest_paid_total)} sub="Total to date" />
      </StatGrid>

      <div className="mt-8 grid gap-6 lg:grid-cols-5">
        <Card title="Add an entry" className="lg:col-span-3">
          <ActionForm action={addEntry} resetOnSuccess className="grid gap-4 sm:grid-cols-2">
            <input type="hidden" name="client_id" value={id} />
            <div>
              <label htmlFor="entry_type" className={labelCls}>Type</label>
              <select id="entry_type" name="entry_type" required className={inputCls} defaultValue="">
                <option value="" disabled>Choose…</option>
                <option value="capital_in">Capital paid in</option>
                <option value="capital_out">Withdrawal of capital</option>
                <option value="interest_payout">Interest payout</option>
              </select>
            </div>
            <div>
              <label htmlFor="amount" className={labelCls}>Amount (USD)</label>
              <input id="amount" name="amount" inputMode="decimal" placeholder="0.00" required className={inputCls} />
            </div>
            <div>
              <label htmlFor="value_date" className={labelCls}>Value date</label>
              <DateInput id="value_date" name="value_date" max={today} defaultValue={today} required />
            </div>
            <div>
              <label htmlFor="interest_month" className={labelCls}>Interest for month</label>
              <DateInput id="interest_month" name="interest_month" type="month" />
              <p className="text-xs text-slate-500">Interest payouts only.</p>
            </div>
            <div className="sm:col-span-2">
              <label htmlFor="description" className={labelCls}>Note (optional, visible to the client)</label>
              <input id="description" name="description" maxLength={500} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton>Save entry</SubmitButton>
              <p className="mt-2 text-xs text-slate-500">Entries cannot be edited. To fix a mistake, cancel it with a correction below and enter it again.</p>
            </div>
          </ActionForm>
        </Card>

        <Card title="Interest rate" className="lg:col-span-2">
          <p className="text-sm">
            Now: <span className="num text-2xl font-semibold text-indigo-950">{formatRate(rateOn(rates, today), basis)}</span>
          </p>
          <ul className="mt-2 space-y-1 text-sm text-slate-600">
            {rates.map((r) => (
              <li key={r.id} className="num">{formatRate(r, basis)} from {formatDate(r.effective_from)}</li>
            ))}
            {rates.length === 0 && <li>No rate set. Interest due cannot be calculated.</li>}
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
              <div className="col-span-2"><SubmitButton>Set rate</SubmitButton></div>
            </ActionForm>
          )}
        </Card>
      </div>

      <ReturnPanel r={earned} currency={cur} today={today} dayCount={dayCount} own={false} />

      <Card title="Interest due" className="mt-8">
        <InterestTable dayCount={dayCount} schedule={schedule} currency={cur} today={today} />
        <p className="mt-1 text-xs text-slate-500">The client sees this same table on their page.</p>
      </Card>

      <Card title="Entries" className="mt-8">
        <LedgerTable
          rows={ledger}
          action={(r) =>
            r.entry_type !== "reversal" && !r.reversed_by_id ? (
              <ActionForm action={reverseEntry} confirmText="Cancel this entry with a correction? This cannot be undone.">
                <input type="hidden" name="entry_id" value={r.id} />
                <SubmitButton className="text-xs text-slate-500 underline hover:text-red-700">Cancel</SubmitButton>
              </ActionForm>
            ) : null
          }
        />
      </Card>

      {isAdmin && (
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
    </Shell>
  );
}
