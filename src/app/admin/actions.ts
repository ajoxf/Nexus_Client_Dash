"use server";
// Every action re-checks the caller's role. Data writes use the caller's own session, so the
// database's row-level security applies on top. Only login administration uses the service key.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireAdmin, requireStaff } from "@/lib/viewer";
import { friendlyDbError } from "@/lib/errors";
import { D, parseAmount } from "@/lib/money";
import { isValidTimezone, todayIn } from "@/lib/dates";
import { getTimezone } from "@/lib/settings";
import type { FormState } from "@/components/forms";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

function parseRatePercent(input: string): string | null {
  const s = input.replace("%", "").trim();
  if (!/^\d{1,2}(\.\d{1,4})?$/.test(s)) return null;
  const r = new D(s).dividedBy(100);
  return r.gte(0) && r.lte(0.1) ? r.toFixed(6) : null;
}

async function audit(actor: string, action: string, rowId: string | null, details: Record<string, unknown> = {}) {
  await createServiceClient().from("audit_log").insert({ actor, action, row_id: rowId, details });
}

export async function createClientAccount(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const name = str(fd, "display_name");
  const rate = parseRatePercent(str(fd, "rate"));
  const from = str(fd, "effective_from");
  if (!name || name.length > 200) return { error: "Enter the client's name (up to 200 characters)." };
  if (rate === null) return { error: "Enter a monthly rate between 0% and 10%, e.g. 1." };
  if (!ISO_DATE.test(from)) return { error: "Choose the date the rate starts." };
  const sb = await createClient();
  const { data, error } = await sb.from("clients").insert({ display_name: name }).select("id").single();
  if (error || !data) return { error: friendlyDbError(error?.message) };
  const r = await sb.from("interest_rates").insert({ client_id: data.id, monthly_rate: rate, effective_from: from });
  if (r.error) return { error: friendlyDbError(r.error.message) };
  redirect(`/admin/clients/${data.id}`);
}

export async function addEntry(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const clientId = str(fd, "client_id");
  const type = str(fd, "entry_type");
  const amount = parseAmount(str(fd, "amount"));
  const valueDate = str(fd, "value_date");
  const month = str(fd, "interest_month");
  const description = str(fd, "description");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  if (!["capital_in", "capital_out", "interest_payout"].includes(type)) return { error: "Choose the type of entry." };
  if (!amount) return { error: "Enter an amount greater than zero, with at most 2 decimals." };
  if (!ISO_DATE.test(valueDate)) return { error: "Choose the value date." };
  if (valueDate > todayIn(await getTimezone())) return { error: "The value date cannot be in the future." };
  if (type === "interest_payout" && !/^\d{4}-\d{2}$/.test(month)) return { error: "Choose the month this interest payout is for." };
  if (description.length > 500) return { error: "Keep the note under 500 characters." };
  const sb = await createClient();
  const { error } = await sb.from("ledger_entries").insert({
    client_id: clientId,
    entry_type: type,
    amount,
    value_date: valueDate,
    interest_month: type === "interest_payout" ? `${month}-01` : null,
    description: description || null,
  });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: "Entry saved." };
}

export async function reverseEntry(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const entryId = str(fd, "entry_id");
  if (!UUID.test(entryId)) return { error: "Unknown entry." };
  const sb = await createClient();
  const { data: orig } = await sb.from("ledger_entries").select("id, client_id, amount::text").eq("id", entryId).maybeSingle();
  if (!orig) return { error: "Unknown entry." };
  const { error } = await sb.from("ledger_entries").insert({
    client_id: orig.client_id,
    entry_type: "reversal",
    amount: orig.amount,
    value_date: todayIn(await getTimezone()),
    reverses_id: orig.id,
    description: "Correction of an entry made in error",
  });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath(`/admin/clients/${orig.client_id}`);
  return { ok: "Entry cancelled with a correction." };
}

export async function setRate(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const clientId = str(fd, "client_id");
  const rate = parseRatePercent(str(fd, "rate"));
  const from = str(fd, "effective_from");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  if (rate === null) return { error: "Enter a monthly rate between 0% and 10%, e.g. 1." };
  if (!ISO_DATE.test(from)) return { error: "Choose the date the rate starts." };
  const sb = await createClient();
  const { error } = await sb.from("interest_rates").insert({ client_id: clientId, monthly_rate: rate, effective_from: from });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: "Rate saved." };
}

export async function setClientActive(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const clientId = str(fd, "client_id");
  const active = str(fd, "active") === "true";
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  const sb = await createClient();
  const { error } = await sb.from("clients").update({ is_active: active }).eq("id", clientId);
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: active ? "Client re-enabled." : "Client disabled. Their login can no longer see any data." };
}

async function inviteLogin(actor: string, email: string, role: "client" | "accountant" | "admin", clientId: string | null): Promise<FormState> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { error: "Enter a valid email address." };
  const svc = createServiceClient();
  const { data, error } = await svc.auth.admin.inviteUserByEmail(email);
  if (error || !data.user) {
    return { error: /already/i.test(error?.message ?? "") ? "That email already has a login." : "The invitation could not be sent." };
  }
  const p = await svc.from("profiles").insert({ user_id: data.user.id, role, client_id: clientId });
  if (p.error) {
    await svc.auth.admin.deleteUser(data.user.id);
    return { error: /one_login_per_client/.test(p.error.message) ? "This client already has a login." : "The login could not be created." };
  }
  await audit(actor, "invite_login", data.user.id, { role, client_id: clientId });
  return { ok: "Invitation sent. The link lets them set a password, then set up their authenticator app." };
}

export async function inviteClientLogin(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const clientId = str(fd, "client_id");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  const res = await inviteLogin(admin.userId, str(fd, "email").toLowerCase(), "client", clientId);
  revalidatePath(`/admin/clients/${clientId}`);
  return res;
}

export async function inviteStaff(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const role = str(fd, "role");
  if (role !== "accountant" && role !== "admin") return { error: "Choose a role." };
  const res = await inviteLogin(admin.userId, str(fd, "email").toLowerCase(), role, null);
  revalidatePath("/admin/staff");
  return res;
}

export async function setLoginActive(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const userId = str(fd, "user_id");
  const active = str(fd, "active") === "true";
  if (!UUID.test(userId)) return { error: "Unknown login." };
  if (userId === admin.userId) return { error: "You cannot disable your own login." };
  const svc = createServiceClient();
  const p = await svc.from("profiles").update({ is_active: active }).eq("user_id", userId);
  if (p.error) return { error: "The login could not be updated." };
  await svc.auth.admin.updateUserById(userId, { ban_duration: active ? "none" : "876000h" });
  await audit(admin.userId, active ? "enable_login" : "disable_login", userId);
  revalidatePath("/admin", "layout");
  return { ok: active ? "Login enabled." : "Login disabled." };
}

export async function resetTwoFactor(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const userId = str(fd, "user_id");
  if (!UUID.test(userId)) return { error: "Unknown login." };
  const svc = createServiceClient();
  const { data } = await svc.auth.admin.mfa.listFactors({ userId });
  for (const f of data?.factors ?? []) await svc.auth.admin.mfa.deleteFactor({ userId, id: f.id });
  await audit(admin.userId, "reset_two_factor", userId);
  revalidatePath("/admin", "layout");
  return { ok: "Authenticator removed. They will be asked to set up a new one at their next sign-in." };
}

export async function setTimezone(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const tz = str(fd, "timezone");
  if (!isValidTimezone(tz)) return { error: "Choose a timezone from the list." };
  const sb = await createClient();
  const { error } = await sb.from("app_settings").update({ timezone: tz }).eq("id", true);
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/", "layout");
  return { ok: "Timezone saved. All pages now show times in this timezone." };
}
