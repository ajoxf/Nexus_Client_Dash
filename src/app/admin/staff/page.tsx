import { Card, PageHeader, Shell, inputCls, labelCls } from "@/components/ui";
import { ActionForm, SubmitButton } from "@/components/forms";
import { LoginRow } from "@/components/login-panel";
import { requireAdmin } from "@/lib/viewer";
import { getLogins } from "@/lib/logins";
import { getTimezone } from "@/lib/settings";
import { inviteStaff } from "../actions";
import { roleLabel, staffNav } from "../nav";

export default async function StaffPage() {
  const viewer = await requireAdmin();
  const tz = await getTimezone();
  const logins = await getLogins({ staff: true });
  return (
    <Shell nav={staffNav(viewer)} roleLabel={roleLabel(viewer)}>
      <PageHeader eyebrow="Administration" title="Staff logins" />
      <div className="grid gap-6 lg:grid-cols-5">
        <Card title="Current staff" className="lg:col-span-3">
          {logins.map((l) => (
            <div key={l.userId}>
              <span className="text-xs font-medium uppercase tracking-wide text-slate-500">{l.role === "admin" ? "Admin" : "Accountant"}</span>
              <LoginRow l={l} selfId={viewer.userId} tz={tz} />
            </div>
          ))}
        </Card>
        <Card title="Invite staff" className="lg:col-span-2">
          <ActionForm action={inviteStaff} resetOnSuccess className="flex flex-col gap-3">
            <div>
              <label htmlFor="email" className={labelCls}>Email</label>
              <input id="email" name="email" type="email" required className={inputCls} />
            </div>
            <div>
              <label htmlFor="role" className={labelCls}>Role</label>
              <select id="role" name="role" defaultValue="accountant" className={inputCls}>
                <option value="accountant">Accountant: sees all clients, adds and cancels entries</option>
                <option value="admin">Admin: everything, including logins and rates</option>
              </select>
            </div>
            <div><SubmitButton>Send invitation</SubmitButton></div>
          </ActionForm>
        </Card>
      </div>
    </Shell>
  );
}
