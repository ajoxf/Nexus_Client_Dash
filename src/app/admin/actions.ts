"use server";
// Every action re-checks the caller's role. Data writes use the caller's own session, so the
// database's row-level security applies on top. Only login administration uses the service key.
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { requireAdmin, requireClient, requireStaff } from "@/lib/viewer";
import { friendlyDbError } from "@/lib/errors";
import { parseAmount, parseRatePercent, type RateBasis } from "@/lib/money";
import { isValidTimezone, todayIn } from "@/lib/dates";
import { getRateBasis, getTimezone } from "@/lib/settings";
import type { FormState } from "@/components/forms";

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();

/** The rate column to write for the configured basis, and the message for an out-of-range entry. */
async function rateInput(fd: FormData) {
  const basis = await getRateBasis();
  const rate = parseRatePercent(str(fd, "rate"), basis);
  const column = basis === "annual" ? "annual_rate" : "monthly_rate";
  const help = basis === "annual" ? "Enter an annual rate between 0% and 120%, e.g. 12." : "Enter a monthly rate between 0% and 10%, e.g. 1.";
  return { rate, column, help } as const;
}

async function audit(actor: string, action: string, rowId: string | null, details: Record<string, unknown> = {}) {
  await createServiceClient().from("audit_log").insert({ actor, action, row_id: rowId, details });
}

export async function createClientAccount(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const name = str(fd, "display_name");
  const { rate, column, help } = await rateInput(fd);
  const from = str(fd, "effective_from");
  if (!name || name.length > 200) return { error: "Enter the client's name (up to 200 characters)." };
  if (rate === null) return { error: help };
  if (!ISO_DATE.test(from)) return { error: "Choose the date the rate starts." };
  const sb = await createClient();
  const { data, error } = await sb.from("clients").insert({ display_name: name }).select("id").single();
  if (error || !data) return { error: friendlyDbError(error?.message) };
  const r = await sb.from("interest_rates").insert({ client_id: data.id, [column]: rate, effective_from: from });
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
  const { rate, column, help } = await rateInput(fd);
  const from = str(fd, "effective_from");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  if (rate === null) return { error: help };
  if (!ISO_DATE.test(from)) return { error: "Choose the date the rate starts." };
  const sb = await createClient();
  const { error } = await sb.from("interest_rates").insert({ client_id: clientId, [column]: rate, effective_from: from });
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

/**
 * Emails a login a link to choose a new password (the same link as "Forgot your password?").
 * Nobody, including the admin, ever sees or sets the password itself. Works for logins that have
 * not accepted their invitation yet, too: the link also lets them set a first password.
 */
export async function sendPasswordReset(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const userId = str(fd, "user_id");
  if (!UUID.test(userId)) return { error: "Unknown login." };
  const svc = createServiceClient();
  const { data: profile } = await svc.from("profiles").select("is_active").eq("user_id", userId).maybeSingle();
  if (!profile) return { error: "Unknown login." };
  if (!profile.is_active) return { error: "Enable this login before sending a reset link." };
  const { data } = await svc.auth.admin.getUserById(userId);
  const email = data.user?.email;
  if (!email) return { error: "Unknown login." };
  const { error } = await svc.auth.resetPasswordForEmail(email);
  if (error) {
    return { error: /rate|seconds|too many/i.test(error.message) ? "A link was sent very recently. Wait a minute and try again." : "The email could not be sent. Check the email settings." };
  }
  await audit(admin.userId, "send_password_reset", userId);
  return { ok: "Reset link sent. It lets them choose a new password; their authenticator stays as it is." };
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

export async function setRateBasis(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const basis = str(fd, "rate_basis") as RateBasis;
  if (basis !== "monthly" && basis !== "annual") return { error: "Choose per month or per annum." };
  const sb = await createClient();
  const { error } = await sb.from("app_settings").update({ rate_basis: basis }).eq("id", true);
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/", "layout");
  return { ok: basis === "annual" ? "Rates are now shown and entered per annum." : "Rates are now shown and entered per month." };
}

export async function setShowRateToClients(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const show = str(fd, "show_rate_to_clients");
  if (show !== "show" && show !== "hide") return { error: "Choose whether clients see their rate." };
  const sb = await createClient();
  const { error } = await sb.from("app_settings").update({ show_rate_to_clients: show === "show" }).eq("id", true);
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/", "layout");
  return { ok: show === "show" ? "Clients now see their interest rate." : "The interest rate is now hidden from clients." };
}

export async function setDayCount(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const dayCount = str(fd, "day_count");
  if (dayCount !== "actual_365" && dayCount !== "month") return { error: "Choose how days are counted." };
  const sb = await createClient();
  const { error } = await sb.from("app_settings").update({ day_count: dayCount }).eq("id", true);
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/", "layout");
  return {
    ok: dayCount === "actual_365"
      ? "Interest is now counted on actual days ÷ 365, for every month."
      : "Interest is now counted as the monthly rate ÷ days in the month, for every month.",
  };
}

// ---------------------------------------------------------------------------------------------
// Editing a client (admin), editing entries (staff), closing and deleting (admin, name typed).
// ---------------------------------------------------------------------------------------------

export async function renameClient(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const clientId = str(fd, "client_id");
  const name = str(fd, "display_name");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  if (!name || name.length > 200) return { error: "Enter the client's name (up to 200 characters)." };
  const sb = await createClient();
  const { data, error } = await sb.from("clients").update({ display_name: name }).eq("id", clientId).select("id");
  if (error || !data?.length) return { error: friendlyDbError(error?.message ?? "permission denied") };
  revalidatePath("/admin", "layout");
  return { ok: "Name saved." };
}

/** Per client: show or hide the interest rate on that client's page, or follow the default in Settings. */
export async function setClientShowRate(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const clientId = str(fd, "client_id");
  const choice = str(fd, "show_rate");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  if (choice !== "default" && choice !== "show" && choice !== "hide") return { error: "Choose whether this client sees their rate." };
  const sb = await createClient();
  const value = choice === "default" ? null : choice === "show";
  const { data, error } = await sb.from("clients").update({ show_rate: value }).eq("id", clientId).select("id");
  if (error || !data?.length) return { error: friendlyDbError(error?.message ?? "permission denied") };
  revalidatePath("/", "layout");
  return {
    ok: choice === "default" ? "This client now follows the default in Settings."
      : choice === "show" ? "This client now sees their interest rate." : "The interest rate is now hidden from this client.",
  };
}

export async function changeLoginEmail(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const userId = str(fd, "user_id");
  const email = str(fd, "email").toLowerCase();
  if (!UUID.test(userId)) return { error: "Unknown login." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return { error: "Enter a valid email address." };
  const svc = createServiceClient();
  const { data: profile } = await svc.from("profiles").select("user_id").eq("user_id", userId).maybeSingle();
  if (!profile) return { error: "Unknown login." };
  // Set directly by the admin (no confirmation email); the user signs in with the new address from now on.
  const { error } = await svc.auth.admin.updateUserById(userId, { email, email_confirm: true });
  if (error) return { error: /already|exists|registered/i.test(error.message) ? "That email already has a login." : "The email could not be changed." };
  await audit(admin.userId, "change_login_email", userId);
  revalidatePath("/admin", "layout");
  return { ok: "Email changed. They sign in with the new address from now on; password and authenticator stay the same." };
}

export async function updateRate(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const rateId = str(fd, "rate_id");
  const clientId = str(fd, "client_id");
  const { rate, column, help } = await rateInput(fd);
  const from = str(fd, "effective_from");
  if (!UUID.test(rateId) || !UUID.test(clientId)) return { error: "Unknown rate." };
  if (rate === null) return { error: help };
  if (!ISO_DATE.test(from)) return { error: "Choose the date the rate starts." };
  const other = column === "annual_rate" ? "monthly_rate" : "annual_rate";
  const sb = await createClient();
  const { data, error } = await sb.from("interest_rates")
    .update({ [column]: rate, [other]: null, effective_from: from }).eq("id", rateId).eq("client_id", clientId).select("id");
  if (error || !data?.length) return { error: friendlyDbError(error?.message ?? "permission denied") };
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: "Rate changed." };
}

export async function deleteRate(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const rateId = str(fd, "rate_id");
  const clientId = str(fd, "client_id");
  if (!UUID.test(rateId) || !UUID.test(clientId)) return { error: "Unknown rate." };
  const sb = await createClient();
  const { data, error } = await sb.from("interest_rates").delete().eq("id", rateId).eq("client_id", clientId).select("id");
  if (error || !data?.length) return { error: friendlyDbError(error?.message ?? "permission denied") };
  revalidatePath(`/admin/clients/${clientId}`);
  return { ok: "Rate removed." };
}

/** Edit an entry: the database cancels the old one with a correction and adds the new one, all or nothing. */
export async function correctEntry(_: FormState, fd: FormData): Promise<FormState> {
  await requireStaff();
  const entryId = str(fd, "entry_id");
  const clientId = str(fd, "client_id");
  const type = str(fd, "entry_type");
  const amount = parseAmount(str(fd, "amount"));
  const valueDate = str(fd, "value_date");
  const month = str(fd, "interest_month");
  const description = str(fd, "description");
  if (!UUID.test(entryId) || !UUID.test(clientId)) return { error: "Unknown entry." };
  if (!["capital_in", "capital_out", "interest_payout"].includes(type)) return { error: "Choose the type of entry." };
  if (!amount) return { error: "Enter an amount greater than zero, with at most 2 decimals." };
  if (!ISO_DATE.test(valueDate)) return { error: "Choose the value date." };
  if (valueDate > todayIn(await getTimezone())) return { error: "The value date cannot be in the future." };
  if (type === "interest_payout" && !/^\d{4}-\d{2}$/.test(month)) return { error: "Choose the month this interest payout is for." };
  if (description.length > 500) return { error: "Keep the note under 500 characters." };
  const sb = await createClient();
  const { error } = await sb.rpc("correct_entry", {
    entry_id: entryId,
    new_type: type,
    new_amount: amount,
    new_value_date: valueDate,
    new_interest_month: type === "interest_payout" ? `${month}-01` : null,
    new_description: description,
  });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath(`/admin/clients/${clientId}`);
  redirect(`/admin/clients/${clientId}?edited=1`);
}

/** User ids of a client's logins (to remove them from the sign-in service after closing or deleting). */
async function clientLoginIds(clientId: string): Promise<string[]> {
  const { data } = await createServiceClient().from("profiles").select("user_id").eq("client_id", clientId);
  return (data ?? []).map((p) => p.user_id as string);
}

export async function closeClient(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const clientId = str(fd, "client_id");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  const logins = await clientLoginIds(clientId);
  const sb = await createClient();
  // The database checks the admin, the typed name and the zero balance.
  const { error } = await sb.rpc("close_client", { cid: clientId, confirm_name: str(fd, "confirm_name") });
  if (error) return { error: friendlyDbError(error.message) };
  const svc = createServiceClient();
  for (const id of logins) {
    await svc.auth.admin.deleteUser(id); // the login profile goes with it
    await audit(admin.userId, "remove_login", id, { client_id: clientId });
  }
  revalidatePath("/admin", "layout");
  redirect(`/admin/clients/${clientId}`);
}

export async function deleteClient(_: FormState, fd: FormData): Promise<FormState> {
  const admin = await requireAdmin();
  const clientId = str(fd, "client_id");
  if (!UUID.test(clientId)) return { error: "Unknown client." };
  const logins = await clientLoginIds(clientId);
  const sb = await createClient();
  // The database checks the admin, the typed name and that there are no entries at all.
  const { error } = await sb.rpc("delete_client", { cid: clientId, confirm_name: str(fd, "confirm_name") });
  if (error) return { error: friendlyDbError(error.message) };
  const svc = createServiceClient();
  for (const id of logins) {
    await svc.auth.admin.deleteUser(id);
    await audit(admin.userId, "remove_login", id, { client_id: clientId });
  }
  revalidatePath("/admin", "layout");
  redirect("/admin?deleted=1");
}

// ---------------------------------------------------------------------------------------------
// Client requests: the client asks (deposit, withdrawal, interest payout) or cancels their own pending request;
// the ADMIN approves (the database records the ledger entry at the same time) or rejects with a reason.
// ---------------------------------------------------------------------------------------------

const REQUEST_KINDS = ["deposit", "withdrawal", "interest_payout"];

export async function createRequest(_: FormState, fd: FormData): Promise<FormState> {
  const viewer = await requireClient();
  const kind = str(fd, "kind");
  const amount = parseAmount(str(fd, "amount"));
  const note = str(fd, "note");
  if (!REQUEST_KINDS.includes(kind)) return { error: "Choose what you are asking for." };
  if (!amount) return { error: "Enter an amount greater than zero, with at most 2 decimals." };
  if (note.length > 500) return { error: "Keep the note under 500 characters." };
  const sb = await createClient();
  const { error } = await sb.from("requests").insert({ client_id: viewer.clientId, kind, amount, note: note || null });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/account");
  return { ok: "Request sent. You will see here when it is approved or rejected." };
}

export async function cancelRequest(_: FormState, fd: FormData): Promise<FormState> {
  await requireClient();
  const requestId = str(fd, "request_id");
  if (!UUID.test(requestId)) return { error: "Unknown request." };
  const sb = await createClient();
  const { error } = await sb.rpc("cancel_request", { request_id: requestId });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/account");
  return { ok: "Request cancelled." };
}

export async function approveRequest(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const requestId = str(fd, "request_id");
  const clientId = str(fd, "client_id");
  const amount = parseAmount(str(fd, "amount"));
  const valueDate = str(fd, "value_date");
  const month = str(fd, "interest_month");
  const description = str(fd, "description");
  const kind = str(fd, "kind");
  if (!UUID.test(requestId) || !UUID.test(clientId)) return { error: "Unknown request." };
  if (!amount) return { error: "Enter an amount greater than zero, with at most 2 decimals." };
  if (!ISO_DATE.test(valueDate)) return { error: "Choose the value date." };
  if (valueDate > todayIn(await getTimezone())) return { error: "The value date cannot be in the future." };
  if (kind === "interest_payout" && !/^\d{4}-\d{2}$/.test(month)) return { error: "Choose the month this interest payout is for." };
  if (description.length > 500) return { error: "Keep the note under 500 characters." };
  const sb = await createClient();
  const { error } = await sb.rpc("approve_request", {
    request_id: requestId,
    entry_amount: amount,
    entry_value_date: valueDate,
    entry_interest_month: kind === "interest_payout" ? `${month}-01` : null,
    entry_description: description,
  });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/admin", "layout");
  redirect(`/admin/clients/${clientId}?request=approved`);
}

export async function rejectRequest(_: FormState, fd: FormData): Promise<FormState> {
  await requireAdmin();
  const requestId = str(fd, "request_id");
  const clientId = str(fd, "client_id");
  const reason = str(fd, "reason");
  if (!UUID.test(requestId) || !UUID.test(clientId)) return { error: "Unknown request." };
  if (!reason || reason.length > 500) return { error: "Give the client a reason (up to 500 characters)." };
  const sb = await createClient();
  const { error } = await sb.rpc("reject_request", { request_id: requestId, reason });
  if (error) return { error: friendlyDbError(error.message) };
  revalidatePath("/admin", "layout");
  redirect(`/admin/clients/${clientId}?request=rejected`);
}
