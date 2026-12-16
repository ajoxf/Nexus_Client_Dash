import { Card, PageHeader, Shell, inputCls, labelCls } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { requireAdmin } from "@/lib/viewer";
import { getDayCount, getRateBasis, getShowRateToClients, getTimezone } from "@/lib/settings";
import { formatDateTime, todayIn, formatDate, tzOffset } from "@/lib/dates";
import { setDayCount, setRateBasis, setShowRateToClients, setTimezone } from "../actions";
import { roleLabel, staffNav } from "../nav";

export default async function SettingsPage() {
  const viewer = await requireAdmin();
  const [tz, basis, dayCount, showRate] = await Promise.all([getTimezone(), getRateBasis(), getDayCount(), getShowRateToClients()]);
  const zones = Intl.supportedValuesOf("timeZone");
  const now = new Date();
  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader eyebrow="Administration" title="Settings" />
      <Card title="Timezone" className="max-w-xl">
        <p className="mb-4 text-sm text-slate-600">
          Used for every time shown, for &ldquo;today&rdquo;, and for refusing future-dated entries.
          Now: {formatDateTime(now, tz)} (today is {formatDate(todayIn(tz, now))}).
        </p>
        <ActionForm action={setTimezone} confirmText="Change the timezone for everyone?" className="flex flex-col gap-3">
          <div>
            <label htmlFor="timezone" className={labelCls}>Timezone</label>
            <select id="timezone" name="timezone" defaultValue={tz} className={inputCls}>
              {zones.map((z) => (
                <option key={z} value={z}>{z.replace(/_/g, " ")} ({tzOffset(z, now)})</option>
              ))}
            </select>
          </div>
          <div><SubmitButton>Save timezone</SubmitButton></div>
        </ActionForm>
      </Card>

      <Card title="Interest rates" className="mt-8 max-w-xl">
        <p className="mb-4 text-sm text-slate-600">
          How rates are shown to staff and clients, and how new rates are entered. Annual rates are simple, not
          compounded: 12% p.a. is the same as 1% p.m. Interest is still calculated on the daily balance.
        </p>
        <ActionForm action={setRateBasis} confirmText="Change how rates are shown for everyone?" className="flex flex-col gap-3">
          <div>
            <label htmlFor="rate_basis" className={labelCls}>Show rates</label>
            <select id="rate_basis" name="rate_basis" defaultValue={basis} className={inputCls}>
              <option value="annual">Per annum (p.a.), e.g. 12% p.a.</option>
              <option value="monthly">Per month (p.m.), e.g. 1% p.m.</option>
            </select>
          </div>
          <div><SubmitButton>Save</SubmitButton></div>
        </ActionForm>
      </Card>

      <Card title="Interest day count" className="mt-8 max-w-xl">
        <p className="mb-4 text-sm text-slate-600">
          How each day&apos;s interest is worked out. <strong>Actual days ÷ 365</strong>: balance × annual rate ÷ 365 for
          every day, so a 31-day month earns a little more than a 30-day month and February less. <strong>Monthly rate ÷
          days in the month</strong>: every full month earns exactly the monthly rate. Changing this recalculates every
          month, past months included, for staff and clients.
        </p>
        <ActionForm action={setDayCount} confirmText="Recalculate interest for every month and every client?" className="flex flex-col gap-3">
          <div>
            <label htmlFor="day_count" className={labelCls}>Count interest by</label>
            <select id="day_count" name="day_count" defaultValue={dayCount} className={inputCls}>
              <option value="actual_365">Actual days ÷ 365 (12% p.a. on 100,000 for 30 days = 986.30)</option>
              <option value="month">Monthly rate ÷ days in the month (any full month = 1,000.00)</option>
            </select>
          </div>
          <div><SubmitButton>Save day count</SubmitButton></div>
        </ActionForm>
      </Card>

      <Card title="Interest rate on client pages" className="mt-8 max-w-xl">
        <p className="mb-4 text-sm text-slate-600">
          The default for whether clients see their interest rate on their page. Each client&rsquo;s page in Clients can
          override it (Show or Hide for that client). Clients always see interest accrued, which is worked out from
          their rate, so hiding the rate only takes the figure off the page.
        </p>
        <ActionForm action={setShowRateToClients} className="flex flex-col gap-3">
          <div>
            <label htmlFor="show_rate_to_clients" className={labelCls}>Default for all clients</label>
            <select id="show_rate_to_clients" name="show_rate_to_clients" defaultValue={showRate ? "show" : "hide"} className={inputCls}>
              <option value="hide">Hide</option>
              <option value="show">Show</option>
            </select>
          </div>
          <div><SubmitButton>Save</SubmitButton></div>
        </ActionForm>
      </Card>
    </Shell>
  );
}
