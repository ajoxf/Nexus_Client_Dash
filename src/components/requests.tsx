import { ActionForm, SubmitButton } from "./forms";
import { DateInput } from "./date-input";
import { buttonCls, inputCls, labelCls, secondaryButtonCls } from "./ui";
import { approveRequest, cancelRequest, createRequest, rejectRequest } from "@/app/admin/actions";
import type { RequestRow, RequestStatus } from "@/lib/data";
import { formatDateTime } from "@/lib/dates";
import { formatAmount } from "@/lib/money";

export const REQUEST_LABEL: Record<string, string> = {
  deposit: "Deposit",
  withdrawal: "Withdrawal",
  interest_payout: "Interest payout",
};

const STATUS: Record<RequestStatus, { label: string; cls: string }> = {
  pending: { label: "Awaiting approval", cls: "border-amber-700/40 bg-amber-50 text-amber-800" },
  approved: { label: "Approved", cls: "border-emerald-700/40 bg-emerald-50 text-emerald-800" },
  rejected: { label: "Rejected", cls: "border-red-700/40 bg-red-50 text-red-700" },
  cancelled: { label: "Cancelled", cls: "border-slate-300 bg-slate-50 text-slate-600" },
};

export function StatusBadge({ status }: { status: RequestStatus }) {
  const s = STATUS[status];
  return <span className={`inline-block whitespace-nowrap rounded border px-2 py-0.5 text-xs font-medium ${s.cls}`}>{s.label}</span>;
}

/** What happened to a request, in words: who decided is never named, only when. */
function decisionText(r: RequestRow, tz: string): string {
  if (r.status === "pending") return "";
  const when = formatDateTime(r.decided_at, tz);
  if (r.status === "approved") return `Approved ${when}`;
  if (r.status === "rejected") return `Rejected ${when}${r.decision_note ? `. Reason: ${r.decision_note}` : ""}`;
  return `Cancelled ${when}${r.decision_note ? ` (${r.decision_note})` : ""}`;
}

/** The client's form: ask for a deposit, a withdrawal or an interest payout. */
export function NewRequestForm({ currency }: { currency: string }) {
  return (
    <ActionForm action={createRequest} resetOnSuccess className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label htmlFor="kind" className={labelCls}>I would like</label>
        <select id="kind" name="kind" required defaultValue="" className={inputCls}>
          <option value="" disabled>Choose…</option>
          <option value="deposit">To make a deposit</option>
          <option value="withdrawal">To withdraw capital</option>
          <option value="interest_payout">An interest payout</option>
        </select>
      </div>
      <div>
        <label htmlFor="req-amount" className={labelCls}>Amount ({currency})</label>
        <input id="req-amount" name="amount" inputMode="decimal" placeholder="0.00" required className={inputCls} />
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="req-note" className={labelCls}>Note (optional)</label>
        <input id="req-note" name="note" maxLength={500} placeholder="e.g. date you sent the money, or where to pay" className={inputCls} />
      </div>
      <div className="sm:col-span-2 lg:col-span-4">
        <SubmitButton>Send request</SubmitButton>
        <p className="mt-2 text-xs text-slate-500">
          A request does not move money or change your balance. Once it is approved, the entry appears in your transactions.
        </p>
      </div>
    </ActionForm>
  );
}

/** A list of requests. The client may cancel their own pending ones. */
export function RequestList({ requests, tz, clientView = false }: { requests: RequestRow[]; tz: string; clientView?: boolean }) {
  if (requests.length === 0) return <p className="text-sm text-slate-500">No requests yet.</p>;
  return (
    <div className="overflow-x-auto">
      <table className="w-full text-sm">
        <thead>
          <tr className="border-b border-slate-200 text-left">
            <th className="label py-2 pr-4 font-normal text-slate-500">Requested</th>
            <th className="label py-2 pr-4 font-normal text-slate-500">Type</th>
            <th className="label py-2 pr-4 text-right font-normal text-slate-500">Amount</th>
            <th className="label py-2 pr-4 font-normal text-slate-500">Status</th>
            <th className="label w-2/5 py-2 font-normal text-slate-500">Details</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {requests.map((r) => (
            <tr key={r.id} className="align-top">
              <td className="whitespace-nowrap py-2.5 pr-4 text-slate-600">{formatDateTime(r.created_at, tz)}</td>
              <td className="py-2.5 pr-4">{REQUEST_LABEL[r.kind]}</td>
              <td className="num whitespace-nowrap py-2.5 pr-4 text-right">{r.currency} {formatAmount(r.amount)}</td>
              <td className="py-2.5 pr-4"><StatusBadge status={r.status} /></td>
              <td className="py-2.5 text-slate-600">
                {r.note && <p>{clientView ? "Your note" : "Client's note"}: {r.note}</p>}
                {r.status !== "pending" && <p>{decisionText(r, tz)}</p>}
                {clientView && r.status === "pending" && (
                  <ActionForm action={cancelRequest} confirmText="Cancel this request?">
                    <input type="hidden" name="request_id" value={r.id} />
                    <SubmitButton className="text-xs text-slate-500 underline hover:text-red-700">Cancel request</SubmitButton>
                  </ActionForm>
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** One pending request on the client's staff page: the admin approves (recording the entry) or rejects. */
export function PendingRequest({ r, tz, today, lastMonth, isAdmin }: { r: RequestRow; tz: string; today: string; lastMonth: string; isAdmin: boolean }) {
  return (
    <li className="py-4 first:pt-0 last:pb-0">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1">
        <p className="font-medium text-slate-900">
          {REQUEST_LABEL[r.kind]} · <span className="num">{r.currency} {formatAmount(r.amount)}</span>
        </p>
        <p className="text-xs text-slate-500">Requested {formatDateTime(r.created_at, tz)}</p>
      </div>
      {r.note && <p className="mt-1 text-sm text-slate-600">Client&apos;s note: {r.note}</p>}
      {!isAdmin ? (
        <p className="mt-2 text-xs text-slate-500">Only the admin can approve or reject a request.</p>
      ) : (
        <div className="mt-3 grid gap-4 lg:grid-cols-5">
          <ActionForm action={approveRequest} className="grid gap-3 border-l-2 border-emerald-700/50 pl-4 sm:grid-cols-2 lg:col-span-3">
            <input type="hidden" name="request_id" value={r.id} />
            <input type="hidden" name="client_id" value={r.client_id} />
            <input type="hidden" name="kind" value={r.kind} />
            <div>
              <label htmlFor={`amt-${r.id}`} className={labelCls}>Amount ({r.currency})</label>
              <input id={`amt-${r.id}`} name="amount" inputMode="decimal" required defaultValue={r.amount} className={inputCls} />
            </div>
            <div>
              <label htmlFor={`vd-${r.id}`} className={labelCls}>{r.kind === "deposit" ? "Received on" : "Paid on"}</label>
              <DateInput id={`vd-${r.id}`} name="value_date" max={today} defaultValue={today} required />
            </div>
            {r.kind === "interest_payout" && (
              <div>
                <label htmlFor={`im-${r.id}`} className={labelCls}>Interest for month</label>
                <DateInput id={`im-${r.id}`} name="interest_month" type="month" defaultValue={lastMonth} />
              </div>
            )}
            <div className={r.kind === "interest_payout" ? "" : "sm:col-span-2"}>
              <label htmlFor={`ds-${r.id}`} className={labelCls}>Note on the entry (optional, client sees it)</label>
              <input id={`ds-${r.id}`} name="description" maxLength={500} className={inputCls} />
            </div>
            <div className="sm:col-span-2">
              <SubmitButton className={buttonCls}>Approve and record</SubmitButton>
              <p className="mt-1.5 text-xs text-slate-500">
                Records the {REQUEST_LABEL[r.kind].toLowerCase()} in the ledger. Approve once the money has {r.kind === "deposit" ? "arrived" : "been sent"}.
              </p>
            </div>
          </ActionForm>
          <ActionForm action={rejectRequest} className="flex flex-col gap-3 border-l-2 border-red-700/40 pl-4 lg:col-span-2">
            <input type="hidden" name="request_id" value={r.id} />
            <input type="hidden" name="client_id" value={r.client_id} />
            <div>
              <label htmlFor={`rs-${r.id}`} className={labelCls}>Reason (the client sees it)</label>
              <input id={`rs-${r.id}`} name="reason" maxLength={500} required className={inputCls} />
            </div>
            <div><SubmitButton className={secondaryButtonCls}>Reject</SubmitButton></div>
          </ActionForm>
        </div>
      )}
    </li>
  );
}
