import "server-only";
import { cache } from "react";
import { redirect } from "next/navigation";
import { createClient } from "./supabase/server";

export type Role = "admin" | "accountant" | "client";
export type Viewer = { userId: string; role: Role; clientId: string | null };

/**
 * The signed-in person, verified with the auth server and read through row-level security
 * (which only returns a profile for a two-factor session). Redirects if not fully signed in.
 */
// Once per request, however many places ask.
export const getViewer = cache(async (): Promise<Viewer> => {
  const supabase = await createClient();
  const { data: userData } = await supabase.auth.getUser();
  if (!userData.user) redirect("/login");
  const { data: aal } = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
  if (aal?.currentLevel !== "aal2") redirect("/mfa");
  const { data: profile } = await supabase
    .from("profiles")
    .select("role, client_id, is_active")
    .eq("user_id", userData.user.id)
    .maybeSingle();
  if (!profile || !profile.is_active) redirect("/logout?reason=no-access");
  return { userId: userData.user.id, role: profile.role as Role, clientId: profile.client_id };
});

export async function requireStaff(): Promise<Viewer> {
  const v = await getViewer();
  if (v.role !== "admin" && v.role !== "accountant") redirect("/");
  return v;
}

export async function requireAdmin(): Promise<Viewer> {
  const v = await getViewer();
  if (v.role !== "admin") redirect("/");
  return v;
}

export async function requireClient(): Promise<Viewer> {
  const v = await getViewer();
  if (v.role !== "client" || !v.clientId) redirect("/");
  return v;
}
