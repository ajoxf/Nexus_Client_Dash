import "server-only";
import { createServiceClient } from "./supabase/server";

export type LoginInfo = {
  userId: string;
  email: string;
  role: string;
  isActive: boolean;
  status: "invited" | "no-2fa" | "ready";
  lastSignIn: string | null;
};

/** Login details for the admin pages. Call only after requireAdmin(). */
export async function getLogins(filter: { clientId?: string; staff?: boolean }): Promise<LoginInfo[]> {
  const svc = createServiceClient();
  let q = svc.from("profiles").select("user_id, role, is_active, client_id").order("created_at");
  if (filter.clientId) q = q.eq("client_id", filter.clientId);
  if (filter.staff) q = q.is("client_id", null);
  const { data: profiles } = await q;
  const out: LoginInfo[] = [];
  for (const p of profiles ?? []) {
    const { data } = await svc.auth.admin.getUserById(p.user_id);
    const u = data.user;
    if (!u) continue;
    const has2fa = (u.factors ?? []).some((f) => f.status === "verified");
    out.push({
      userId: p.user_id,
      email: u.email ?? "",
      role: p.role,
      isActive: p.is_active,
      status: !u.last_sign_in_at ? "invited" : has2fa ? "ready" : "no-2fa",
      lastSignIn: u.last_sign_in_at ?? null,
    });
  }
  return out;
}

export const LOGIN_STATUS: Record<LoginInfo["status"], string> = {
  invited: "Invited, not yet signed in",
  "no-2fa": "Password set, authenticator not set up",
  ready: "Active with two-step verification",
};
