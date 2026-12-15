import { Card, PageHeader, Shell, inputCls, labelCls } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { requireAdmin } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { formatDateTime, todayIn, formatDate, tzOffset } from "@/lib/dates";
import { setTimezone } from "../actions";
import { roleLabel, staffNav } from "../nav";

export default async function SettingsPage() {
  const viewer = await requireAdmin();
  const tz = await getTimezone();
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
    </Shell>
  );
}
