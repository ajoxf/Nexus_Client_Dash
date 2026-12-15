import { Card, PageHeader, Shell } from "@/components/ui";
import { requireAdmin } from "@/lib/viewer";
import { getTimezone } from "@/lib/settings";
import { createClient } from "@/lib/supabase/server";
import { getLogins } from "@/lib/logins";
import { formatDateTime } from "@/lib/dates";
import { roleLabel, staffNav } from "../nav";

const ACTION: Record<string, string> = {
  login: "Signed in",
  insert: "Created",
  update: "Changed",
  invite_login: "Invited a login",
  disable_login: "Disabled a login",
  enable_login: "Enabled a login",
  reset_two_factor: "Reset an authenticator",
};
const TABLE: Record<string, string> = { ledger_entries: "entry", clients: "client", interest_rates: "rate", profiles: "login", app_settings: "settings" };

export default async function AuditPage() {
  const viewer = await requireAdmin();
  const tz = await getTimezone();
  const sb = await createClient();
  const { data } = await sb.from("audit_log").select("id, at, actor, action, table_name, row_id, details").order("id", { ascending: false }).limit(200);
  const logins = await getLogins({});
  const who = new Map(logins.map((l) => [l.userId, l.email]));
  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader eyebrow="Administration" title="Audit log" asOf={formatDateTime(new Date(), tz)} />
      <Card title="Latest 200 events · records cannot be edited">
        <div className="-mx-4 overflow-x-auto sm:mx-0">
          <table className="w-full min-w-[640px] text-sm">
            <thead>
              <tr className="border-b border-slate-200 text-left text-xs uppercase tracking-wide text-slate-500">
                <th className="px-4 py-2 font-medium sm:pl-0">When</th>
                <th className="px-2 py-2 font-medium">Who</th>
                <th className="px-2 py-2 font-medium">What</th>
                <th className="px-2 py-2 font-medium">Reference</th>
              </tr>
            </thead>
            <tbody>
              {(data ?? []).map((a) => (
                <tr key={a.id} className="border-b border-slate-100 last:border-0">
                  <td className="whitespace-nowrap px-4 py-2 sm:pl-0">{formatDateTime(a.at, tz)}</td>
                  <td className="px-2 py-2">{a.actor ? who.get(a.actor) ?? "Unknown login" : "System"}</td>
                  <td className="px-2 py-2">
                    {ACTION[a.action] ?? a.action} {a.table_name ? TABLE[a.table_name] ?? a.table_name : ""}
                    {a.details?.entry_type && <span className="text-slate-500"> ({String(a.details.entry_type).replace("_", " ")}, {String(a.details.amount)} {String(a.details.currency)})</span>}
                    {Array.isArray(a.details?.changed) && <span className="text-slate-500"> ({(a.details.changed as string[]).join(", ")})</span>}
                  </td>
                  <td className="px-2 py-2 font-mono text-xs text-slate-500">{a.row_id?.slice(0, 8) ?? ""}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </Shell>
  );
}
