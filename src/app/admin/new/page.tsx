import { Card, PageHeader, Shell, inputCls, labelCls } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { DateInput } from "@/components/date-input";
import { requireAdmin } from "@/lib/viewer";
import { todayIn } from "@/lib/dates";
import { getRateBasis, getTimezone } from "@/lib/settings";
import { RATE_SUFFIX } from "@/lib/money";
import { createClientAccount } from "../actions";
import { roleLabel, staffNav } from "../nav";

export default async function NewClientPage() {
  const viewer = await requireAdmin();
  const [tz, basis] = await Promise.all([getTimezone(), getRateBasis()]);
  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader eyebrow="Clients" title="Add client" />
      <Card title="Client details" className="max-w-xl">
        <ActionForm action={createClientAccount} className="flex flex-col gap-4">
          <div>
            <label htmlFor="display_name" className={labelCls}>Client name</label>
            <input id="display_name" name="display_name" required maxLength={200} className={inputCls} />
            <p className="mt-1 text-xs text-slate-500">Shown to staff and to the client on their own page.</p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label htmlFor="rate" className={labelCls}>Interest rate (% {RATE_SUFFIX[basis]})</label>
              <input id="rate" name="rate" defaultValue={basis === "annual" ? "12" : "1"} inputMode="decimal" required className={inputCls} />
            </div>
            <div>
              <label htmlFor="effective_from" className={labelCls}>Rate applies from</label>
              <DateInput id="effective_from" name="effective_from" defaultValue={todayIn(tz)} required />
            </div>
          </div>
          <p className="text-xs text-slate-500">Set the start date on or before the client&apos;s first deposit, otherwise interest for earlier days shows as “—”.</p>
          <SubmitButton>Create client</SubmitButton>
        </ActionForm>
      </Card>
    </Shell>
  );
}
