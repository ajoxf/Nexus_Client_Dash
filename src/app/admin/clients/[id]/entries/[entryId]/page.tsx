import Link from "next/link";
import { notFound } from "next/navigation";
import { Card, ENTRY_LABEL, PageHeader, Shell, secondaryButtonCls } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { EntryFields } from "@/components/entry-fields";
import { requireStaff } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getClient, getLedger } from "@/lib/data";
import { formatDate, formatMonth, todayIn } from "@/lib/dates";
import { formatAmount } from "@/lib/money";
import { correctEntry } from "../../../../actions";
import { roleLabel, staffNav } from "../../../../nav";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// Edit an entry. Entries are never overwritten: saving cancels the old entry with a correction and adds the
// new one, in one step, so the history shows what changed.
export default async function EditEntry({ params }: { params: Promise<{ id: string; entryId: string }> }) {
  const viewer = await requireStaff();
  const { id, entryId } = await params;
  if (!UUID.test(id) || !UUID.test(entryId)) notFound();
  const sb = await createClient();
  const client = await getClient(sb, id);
  if (!client) notFound();
  const entry = (await getLedger(sb, id)).find((r) => r.id === entryId);
  if (!entry) notFound();
  const today = todayIn(await getTimezone());
  const editable = !client.closed_at && entry.entry_type !== "reversal" && !entry.reversed_by_id;

  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader eyebrow={client.display_name} title="Edit entry" asOf={formatDate(today)}
        actions={<Link href={`/admin/clients/${id}`} className={secondaryButtonCls}>Back to client</Link>} />

      <Card title="Current entry">
        <p className="text-sm">
          {ENTRY_LABEL[entry.entry_type]} · {formatDate(entry.value_date)} · <span className="num">{entry.currency} {formatAmount(entry.amount)}</span>
          {entry.interest_month && <> · For {formatMonth(entry.interest_month)}</>}
          {entry.description && <> · {entry.description}</>}
        </p>
      </Card>

      {editable ? (
        <Card title="New values" className="mt-8">
          <ActionForm action={correctEntry} className="grid gap-4 sm:grid-cols-2"
            confirmText="Save the change? The old entry will be cancelled with a correction and the new one added.">
            <input type="hidden" name="entry_id" value={entry.id} />
            <input type="hidden" name="client_id" value={id} />
            <EntryFields today={today} initial={entry} />
            <div className="sm:col-span-2">
              <SubmitButton>Save change</SubmitButton>
              <p className="mt-2 text-xs text-slate-500">
                Entries are never overwritten. Saving cancels the old entry with a correction dated today and adds the new
                entry, both in one step. The client sees both lines.
              </p>
            </div>
          </ActionForm>
        </Card>
      ) : (
        <p className="mt-8 text-sm text-slate-600">
          This entry cannot be edited: {client.closed_at ? "the account is closed." : entry.entry_type === "reversal" ? "it is a correction." : "it was already cancelled."}
        </p>
      )}
    </Shell>
  );
}
