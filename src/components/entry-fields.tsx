import { DateInput } from "./date-input";
import { inputCls, labelCls } from "./ui";

/** The fields of an entry, shared by "Add an entry" and the edit page. */
export function EntryFields({ today, initial }: {
  today: string; initial?: { entry_type: string; amount: string; value_date: string; interest_month: string | null; description: string | null };
}) {
  return (
    <>
      <div>
        <label htmlFor="entry_type" className={labelCls}>Type</label>
        <select id="entry_type" name="entry_type" required className={inputCls} defaultValue={initial?.entry_type ?? ""}>
          <option value="" disabled>Choose…</option>
          <option value="capital_in">Capital paid in</option>
          <option value="capital_out">Withdrawal of capital</option>
          <option value="interest_payout">Interest payout</option>
        </select>
      </div>
      <div>
        <label htmlFor="amount" className={labelCls}>Amount (USD)</label>
        <input id="amount" name="amount" inputMode="decimal" placeholder="0.00" required defaultValue={initial?.amount} className={inputCls} />
      </div>
      <div>
        <label htmlFor="value_date" className={labelCls}>Value date</label>
        <DateInput id="value_date" name="value_date" max={today} defaultValue={initial?.value_date ?? today} required />
      </div>
      <div>
        <label htmlFor="interest_month" className={labelCls}>Interest for month</label>
        <DateInput id="interest_month" name="interest_month" type="month" defaultValue={initial?.interest_month?.slice(0, 7) ?? ""} />
        <p className="text-xs text-slate-500">Interest payouts only.</p>
      </div>
      <div className="sm:col-span-2">
        <label htmlFor="description" className={labelCls}>Note (optional, visible to the client)</label>
        <input id="description" name="description" maxLength={500} defaultValue={initial?.description ?? ""} className={inputCls} />
      </div>
    </>
  );
}
